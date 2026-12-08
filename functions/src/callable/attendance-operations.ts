import {
  ReconcileClassroomHeadcountInputSchema,
  RecordClassroomHeadcountInputSchema,
  type Membership
} from "@griggs-kids/domain";
import { FieldValue, getFirestore, type DocumentSnapshot } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";
import { assertIdempotentReplay, requestHash } from "../core/idempotency.js";

const callableOptions = {
  enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
  consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
};

function isAdmin(membership: Membership): boolean {
  return membership.roles.includes("organization_owner") || membership.roles.includes("ministry_admin");
}

function requireRoomScope(membership: Membership, classroomId: string): void {
  if (!isAdmin(membership) && !membership.assignedClassroomIds.includes(classroomId)) {
    throw new HttpsError("permission-denied", "This classroom is not assigned to you.");
  }
}

function rosterVersion(snapshots: DocumentSnapshot[], classroomId: string): string {
  return JSON.stringify(snapshots.filter((item) => item.get("classroomId") === classroomId).map((item) => [item.id, item.get("revision")]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
}

function idsForRoom(snapshots: DocumentSnapshot[], classroomId: string): string[] {
  return snapshots
    .filter((snapshot) => snapshot.get("classroomId") === classroomId)
    .map((snapshot) => snapshot.id)
    .sort();
}

export const recordClassroomHeadcount = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = RecordClassroomHeadcountInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Classroom headcount details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const serviceRef = organizationRef.collection("serviceInstances").doc(input.serviceInstanceId);
  const headcountRef = serviceRef.collection("classroomHeadcounts").doc(input.classroomId);
  const operationRef = serviceRef.collection("attendanceOperations").doc(input.idempotencyKey);
  const command = "record_classroom_headcount";
  const hash = requestHash(uid, command, input);

  return db.runTransaction(async (transaction) => {
    const membership = await requireActiveMembership(
      transaction,
      organizationRef.collection("members").doc(uid),
      "attendance.read"
    );
    await requireFeatureEnabled(transaction, organizationRef, "check_in");
    requireRoomScope(membership, input.classroomId);
    const [operation, service, current, attendance] = await Promise.all([
      transaction.get(operationRef),
      transaction.get(serviceRef),
      transaction.get(headcountRef),
      transaction.get(serviceRef.collection("attendance").where("state", "in", ["present", "pickup_requested"]).limit(501))
    ]);
    if (operation.exists) { assertIdempotentReplay(operation, { actorId: uid, command, requestHash: hash }); return operation.get("result") as Record<string, unknown>; }
    if (!service.exists || ["cancelled", "closed"].includes(service.get("status"))) throw new HttpsError("not-found", "The service is unavailable.");
    if (attendance.size > 500) throw new HttpsError("resource-exhausted", "Roster exceeds the supported headcount size.");
    const expectedChildIds = idsForRoom(attendance.docs, input.classroomId);
    const observed = [...new Set(input.observedChildIds)].sort();
    const unexpected = [...new Set(input.unexpectedChildIds)].sort();
    const missing = expectedChildIds.filter((childId) => !observed.includes(childId));
    const discrepancy = missing.length > 0 || unexpected.length > 0 || observed.some((childId) => !expectedChildIds.includes(childId));
    const currentRevision = current.exists ? Number(current.get("revision")) || 0 : 0;
    if (currentRevision !== input.expectedRevision) throw new HttpsError("aborted", "The headcount changed. Refresh before submitting.");
    const revision = currentRevision + 1;
    const result = {
      serviceInstanceId: input.serviceInstanceId,
      classroomId: input.classroomId,
      expectedChildIds,
      observedChildIds: observed,
      missingChildIds: missing,
      unexpectedChildIds: unexpected,
      discrepancy,
      status: discrepancy || (current.exists && current.get("status") !== "resolved") ? "submitted" : "resolved",
      revision
    };
    const now = FieldValue.serverTimestamp();
    transaction.set(headcountRef, {
      organizationId: input.organizationId,
      ...result,
      rosterVersion: rosterVersion(attendance.docs, input.classroomId),
      note: input.note,
      recordedBy: uid,
      recordedAt: now,
      updatedAt: now
    });
    transaction.create(headcountRef.collection("history").doc(input.idempotencyKey), {
      organizationId: input.organizationId,
      ...result,
      rosterVersion: rosterVersion(attendance.docs, input.classroomId),
      note: input.note,
      recordedBy: uid,
      recordedAt: now
    });
    transaction.create(operationRef, { organizationId: input.organizationId, command, actorId: uid, requestHash: hash, result, createdAt: now });
    transaction.create(organizationRef.collection("auditLogs").doc(`classroom-headcount-${input.idempotencyKey}`), {
      organizationId: input.organizationId,
      category: "attendance",
      action: "classroom_headcount_recorded",
      actorId: uid,
      targetType: "classroom_headcount",
      targetId: `${input.serviceInstanceId}:${input.classroomId}`,
      discrepancy,
      revision,
      createdAt: now
    });
    return { ...result, alreadyCompleted: false };
  });
});

export const reconcileClassroomHeadcount = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = ReconcileClassroomHeadcountInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Headcount reconciliation details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const serviceRef = organizationRef.collection("serviceInstances").doc(input.serviceInstanceId);
  const headcountRef = serviceRef.collection("classroomHeadcounts").doc(input.classroomId);
  const operationRef = serviceRef.collection("attendanceOperations").doc(input.idempotencyKey);
  const command = "reconcile_classroom_headcount";
  const hash = requestHash(uid, command, input);
  return db.runTransaction(async (transaction) => {
    await requireActiveMembership(transaction, organizationRef.collection("members").doc(uid), "attendance.override");
    await requireFeatureEnabled(transaction, organizationRef, "check_in");
    const [operation, headcount] = await Promise.all([transaction.get(operationRef), transaction.get(headcountRef)]);
    if (operation.exists) { assertIdempotentReplay(operation, { actorId: uid, command, requestHash: hash }); return operation.get("result") as Record<string, unknown>; }
    if (!headcount.exists) throw new HttpsError("not-found", "No headcount is awaiting reconciliation.");
    const revision = Number(headcount.get("revision")) || 0;
    if (revision !== input.expectedRevision) throw new HttpsError("aborted", "The headcount changed. Refresh before reviewing.");
    if (headcount.get("recordedBy") === uid) throw new HttpsError("permission-denied", "A different authorized administrator must review this headcount.");
    const attendance = await transaction.get(serviceRef.collection("attendance").where("state", "in", ["present", "pickup_requested"]).limit(501));
    if (attendance.size > 500 || headcount.get("rosterVersion") !== rosterVersion(attendance.docs, input.classroomId)) throw new HttpsError("aborted", "The roster changed. Record a new physical headcount before review.");
    const now = FieldValue.serverTimestamp();
    const result = { serviceInstanceId: input.serviceInstanceId, classroomId: input.classroomId, status: input.resolution, revision: revision + 1 };
    transaction.update(headcountRef, { status: input.resolution, revision: revision + 1, resolutionNote: input.note, resolvedBy: uid, resolvedAt: now, updatedAt: now });
    transaction.create(headcountRef.collection("history").doc(input.idempotencyKey), { organizationId: input.organizationId, ...result, note: input.note, recordedBy: uid, recordedAt: now });
    transaction.create(operationRef, { organizationId: input.organizationId, command, actorId: uid, requestHash: hash, result, createdAt: now });
    transaction.create(organizationRef.collection("auditLogs").doc(`classroom-headcount-review-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "attendance", action: "classroom_headcount_reconciled", actorId: uid, targetType: "classroom_headcount", targetId: `${input.serviceInstanceId}:${input.classroomId}`, resolution: input.resolution, createdAt: now });
    return { ...result, alreadyCompleted: false };
  });
});

export const getOperationalSnapshot = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const organizationId = typeof request.data?.organizationId === "string" ? request.data.organizationId : "";
  const serviceInstanceId = typeof request.data?.serviceInstanceId === "string" ? request.data.serviceInstanceId : "";
  if (!organizationId || !serviceInstanceId) throw new HttpsError("invalid-argument", "Organization and service are required.");
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(organizationId);
  const membership = await db.runTransaction(async (transaction) => {
    const value = await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "attendance.read");
    await requireFeatureEnabled(transaction, organizationRef, "check_in");
    return value;
  });
  const serviceRef = organizationRef.collection("serviceInstances").doc(serviceInstanceId);
  const [service, attendance, classrooms, headcounts, corrections, assistance] = await Promise.all([
    serviceRef.get(),
    serviceRef.collection("attendance").limit(251).get(),
    organizationRef.collection("classrooms").limit(101).get(),
    serviceRef.collection("classroomHeadcounts").limit(101).get(),
    serviceRef.collection("attendanceCorrectionRequests").where("status", "==", "pending").limit(101).get(),
    organizationRef.collection("parentAssistanceRequests").where("serviceInstanceId", "==", serviceInstanceId).where("status", "in", ["open", "acknowledged", "escalated"]).limit(51).get()
  ]);
  if (attendance.size > 250 || classrooms.size > 100 || headcounts.size > 100 || corrections.size > 100 || assistance.size > 50) throw new HttpsError("resource-exhausted", "This service exceeds the supported operations projection size. Use supervised reconciliation.");
  if (!service.exists) throw new HttpsError("not-found", "The service was not found.");
  const allowedRooms = new Set(isAdmin(membership) ? classrooms.docs.map((room) => room.id) : membership.assignedClassroomIds);
  const roster = attendance.docs.filter((child) => allowedRooms.has(String(child.get("classroomId")))).map((child) => ({ childId: child.id, state: String(child.get("state")), classroomId: child.get("classroomId") ?? null, revision: Number(child.get("revision")) || 0 }));
  const rooms = classrooms.docs.filter((room) => allowedRooms.has(room.id)).map((room) => {
    const roomRoster = roster.filter((child) => child.classroomId === room.id);
    const headcount = headcounts.docs.find((item) => item.id === room.id);
    return { id: room.id, name: String(room.get("name") ?? room.id), capacity: Number(room.get("maximumCapacity") ?? 0), preCheckedIn: roomRoster.filter((child) => child.state === "pre_checked_in" || child.state === "checked_in").length, present: roomRoster.filter((child) => child.state === "present" || child.state === "pickup_requested").length, expectedChildIds: roomRoster.filter((child) => child.state === "present" || child.state === "pickup_requested").map((child) => child.childId), revision: Number(headcount?.get("revision") ?? 0), headcountStatus: headcount?.get("status") ?? "missing", discrepancy: headcount?.get("discrepancy") === true };
  });
  return {
    service: { id: service.id, name: String(service.get("name") ?? service.id), status: String(service.get("status") ?? "unknown") },
    counts: {
      expected: roster.length,
      preCheckedIn: roster.filter((child) => child.state === "pre_checked_in" || child.state === "checked_in").length,
      present: roster.filter((child) => child.state === "present").length,
      pickupRequested: roster.filter((child) => child.state === "pickup_requested").length,
      checkedOut: roster.filter((child) => child.state === "checked_out").length,
      unresolvedCorrections: corrections.size,
      assistanceRequests: assistance.size,
      unresolvedHeadcounts: headcounts.docs.filter((item) => item.get("status") !== "resolved").length
    },
    rooms,
    updatedAt: new Date().toISOString()
  };
});

import {
  ActivateEmergencyInputSchema,
  EmergencyRecordSchema,
  MembershipSchema,
  ReconcileEmergencySubjectInputSchema,
  RecordEmergencyHeadcountInputSchema,
  UpdateEmergencyInputSchema,
  type Membership
} from "@griggs-kids/domain";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";

function isOrganizationAdministrator(membership: Membership): boolean {
  return membership.roles.some(
    (role) => role === "organization_owner" || role === "ministry_admin"
  );
}

function requireAssignedClassroom(membership: Membership, classroomId: string): void {
  if (isOrganizationAdministrator(membership)) return;
  if (
    !membership.roles.some((role) => role === "teacher" || role === "volunteer") ||
    !membership.assignedClassroomIds.includes(classroomId)
  ) {
    throw new HttpsError("permission-denied", "This classroom is not assigned to you.");
  }
}

export const activateEmergency = onCall(
  {
    enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
    consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
  },
  async (request) => {
    requireVerifiedRequest(request);
    const parsed = ActivateEmergencyInputSchema.safeParse(request.data);
    if (!parsed.success) {
      throw new HttpsError("invalid-argument", "Emergency activation is invalid.", parsed.error.flatten());
    }
    const input = parsed.data;
    const uid = request.auth!.uid;
    const db = getFirestore();
    const organizationRef = db.collection("organizations").doc(input.organizationId);
    const emergencyRef = organizationRef.collection("emergencies").doc(input.idempotencyKey);
    const serviceRef = organizationRef.collection("serviceInstances").doc(input.serviceInstanceId);

    return db.runTransaction(async (transaction) => {
      const membership = await requireActiveMembership(
        transaction,
        organizationRef.collection("members").doc(uid),
        "emergency.activate"
      );
      await requireFeatureEnabled(transaction, organizationRef, "emergency");
      if (!isOrganizationAdministrator(membership)) {
        throw new HttpsError("permission-denied", "Emergency activation requires an administrator.");
      }
      const existing = await transaction.get(emergencyRef);
      if (existing.exists) {
        if (
          existing.get("activatedBy") !== uid ||
          existing.get("serviceInstanceId") !== input.serviceInstanceId ||
          existing.get("kind") !== input.kind ||
          existing.get("instructions") !== input.instructions
        ) {
          throw new HttpsError(
            "already-exists",
            "This idempotency key was already used for another emergency."
          );
        }
        return {
          emergencyId: existing.id,
          status: existing.get("status"),
          revision: existing.get("revision"),
          childCount: existing.get("childCountSnapshot"),
          staffCount: existing.get("staffCountSnapshot"),
          alreadyActivated: true
        };
      }

      const [service, unresolvedEmergency, attendance, members] = await Promise.all([
        transaction.get(serviceRef),
        transaction.get(
          organizationRef
            .collection("emergencies")
            .where("status", "in", ["active", "reconciliation_pending"])
            .limit(1)
        ),
        transaction.get(
          serviceRef.collection("attendance").where("state", "in", ["present", "pickup_requested"])
        ),
        transaction.get(organizationRef.collection("members").where("status", "==", "active"))
      ]);
      if (!service.exists || service.get("status") !== "open") {
        throw new HttpsError("failed-precondition", "Emergency mode requires an open service.");
      }
      if (!unresolvedEmergency.empty) {
        throw new HttpsError(
          "failed-precondition",
          "Resolve or reconcile the existing emergency before activating another."
        );
      }

      const attendanceWithRooms = attendance.docs.filter(
        (snapshot) => typeof snapshot.get("classroomId") === "string"
      );
      const childSnapshots = await Promise.all(
        attendanceWithRooms.map((snapshot) =>
          transaction.get(organizationRef.collection("children").doc(snapshot.id))
        )
      );
      const classroomIds = new Set(
        attendanceWithRooms.map((snapshot) => String(snapshot.get("classroomId")))
      );
      const expectedStaff = members.docs.flatMap((snapshot) => {
        const membership = MembershipSchema.safeParse(snapshot.data());
        if (
          !membership.success ||
          !membership.data.roles.some((role) => role === "teacher" || role === "volunteer")
        ) {
          return [];
        }
        return Array.from(new Set(membership.data.assignedClassroomIds))
          .filter((classroomId) => classroomIds.has(classroomId))
          .map((classroomId) => ({ userId: snapshot.id, classroomId }));
      });
      if (attendanceWithRooms.length + expectedStaff.length > 440) {
        throw new HttpsError(
          "resource-exhausted",
          "This service is too large for a single emergency snapshot. Use the partitioned activation path."
        );
      }

      const now = FieldValue.serverTimestamp();
      transaction.create(emergencyRef, {
        organizationId: input.organizationId,
        serviceInstanceId: input.serviceInstanceId,
        serviceNameSnapshot: String(service.get("name") ?? input.serviceInstanceId),
        kind: input.kind,
        instructions: input.instructions,
        status: "active",
        revision: 1,
        childCountSnapshot: attendanceWithRooms.length,
        staffCountSnapshot: expectedStaff.length,
        activatedBy: uid,
        activatedAt: now,
        snapshotAt: now,
        offlineRecordsUsed: false,
        offlineReconciliationSubmittedBy: null,
        resolutionSummary: null,
        resolvedBy: null,
        resolvedAt: null,
        reconciliationReviewedBy: null,
        reconciliationReviewedAt: null,
        updatedBy: uid,
        updatedAt: now
      });
      attendanceWithRooms.forEach((attendanceSnapshot, index) => {
        const child = childSnapshots[index];
        const classroomId = String(attendanceSnapshot.get("classroomId"));
        transaction.create(emergencyRef.collection("children").doc(attendanceSnapshot.id), {
          organizationId: input.organizationId,
          emergencyId: input.idempotencyKey,
          childId: attendanceSnapshot.id,
          childDisplayNameSnapshot:
            String(child?.get("preferredName") ?? child?.get("legalName") ?? "Child").trim() ||
            "Child",
          classroomId,
          attendanceStateSnapshot: attendanceSnapshot.get("state"),
          attendanceRevisionSnapshot: Number(attendanceSnapshot.get("revision") ?? 0),
          status: "unreconciled",
          revision: 1,
          reconciledBy: null,
          reconciledAt: null,
          reconciliationNote: null,
          snapshotAt: now,
          updatedAt: now
        });
      });
      expectedStaff.forEach((staff) => {
        transaction.create(
          emergencyRef.collection("staff").doc(`${staff.classroomId}--${staff.userId}`),
          {
            organizationId: input.organizationId,
            emergencyId: input.idempotencyKey,
            userId: staff.userId,
            classroomId: staff.classroomId,
            status: "unconfirmed",
            revision: 1,
            reconciledBy: null,
            reconciledAt: null,
            reconciliationNote: null,
            snapshotAt: now,
            updatedAt: now
          }
        );
      });
      transaction.create(
        organizationRef.collection("auditLogs").doc(`emergency-activate-${input.idempotencyKey}`),
        {
          organizationId: input.organizationId,
          category: "emergency",
          action: "emergency_activated",
          actorId: uid,
          targetType: "emergency",
          targetId: input.idempotencyKey,
          serviceInstanceId: input.serviceInstanceId,
          kind: input.kind,
          childCount: attendanceWithRooms.length,
          staffCount: expectedStaff.length,
          createdAt: now
        }
      );
      return {
        emergencyId: input.idempotencyKey,
        status: "active" as const,
        revision: 1,
        childCount: attendanceWithRooms.length,
        staffCount: expectedStaff.length,
        alreadyActivated: false
      };
    });
  }
);

export const reconcileEmergencySubject = onCall(
  {
    enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
    consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
  },
  async (request) => {
    requireVerifiedRequest(request);
    const parsed = ReconcileEmergencySubjectInputSchema.safeParse(request.data);
    if (!parsed.success) {
      throw new HttpsError("invalid-argument", "Emergency reconciliation is invalid.", parsed.error.flatten());
    }
    const input = parsed.data;
    const uid = request.auth!.uid;
    const db = getFirestore();
    const organizationRef = db.collection("organizations").doc(input.organizationId);
    const emergencyRef = organizationRef.collection("emergencies").doc(input.emergencyId);
    const collectionName = input.subjectType === "child" ? "children" : "staff";
    const subjectDocumentId =
      input.subjectType === "child" ? input.subjectId : `${input.classroomId}--${input.subjectId}`;
    const subjectRef = emergencyRef.collection(collectionName).doc(subjectDocumentId);
    const operationRef = emergencyRef.collection("operations").doc(input.idempotencyKey);

    return db.runTransaction(async (transaction) => {
      const membership = await requireActiveMembership(
        transaction,
        organizationRef.collection("members").doc(uid),
        "emergency.reconcile"
      );
      await requireFeatureEnabled(transaction, organizationRef, "emergency");
      const [operation, emergency, subject] = await Promise.all([
        transaction.get(operationRef),
        transaction.get(emergencyRef),
        transaction.get(subjectRef)
      ]);
      if (operation.exists) {
        if (
          operation.get("command") !== "reconcile_subject" ||
          operation.get("actorId") !== uid ||
          operation.get("subjectType") !== input.subjectType ||
          operation.get("subjectId") !== input.subjectId ||
          operation.get("classroomId") !== input.classroomId ||
          operation.get("status") !== input.status ||
          operation.get("note") !== input.note
        ) {
          throw new HttpsError("already-exists", "This idempotency key was already used.");
        }
        return { ...(operation.get("result") as object), alreadyCompleted: true };
      }
      if (!emergency.exists || emergency.get("status") === "resolved") {
        throw new HttpsError("failed-precondition", "The emergency is not active.");
      }
      if (!subject.exists || subject.get("classroomId") !== input.classroomId) {
        throw new HttpsError("not-found", "The emergency subject was not found in this classroom.");
      }
      requireAssignedClassroom(membership, input.classroomId);
      if (subject.get("revision") !== input.expectedRevision) {
        throw new HttpsError("aborted", "The subject changed. Refresh before reconciling.");
      }

      const now = FieldValue.serverTimestamp();
      const revision = input.expectedRevision + 1;
      const previousStatus = String(subject.get("status"));
      transaction.update(subjectRef, {
        status: input.status,
        revision,
        reconciledBy: uid,
        reconciledAt: now,
        reconciliationNote: input.note,
        updatedAt: now
      });
      transaction.create(subjectRef.collection("history").doc(input.idempotencyKey), {
        organizationId: input.organizationId,
        emergencyId: input.emergencyId,
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        classroomId: input.classroomId,
        fromStatus: previousStatus,
        toStatus: input.status,
        revision,
        note: input.note,
        actorId: uid,
        createdAt: now
      });
      const result = {
        emergencyId: input.emergencyId,
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        status: input.status,
        revision
      };
      transaction.create(operationRef, {
        organizationId: input.organizationId,
        command: "reconcile_subject",
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        classroomId: input.classroomId,
        status: input.status,
        note: input.note,
        actorId: uid,
        result,
        createdAt: now
      });
      transaction.create(
        organizationRef.collection("auditLogs").doc(`emergency-subject-${input.idempotencyKey}`),
        {
          organizationId: input.organizationId,
          category: "emergency",
          action: "subject_reconciled",
          actorId: uid,
          targetType: `emergency_${input.subjectType}`,
          targetId: input.subjectId,
          emergencyId: input.emergencyId,
          classroomId: input.classroomId,
          fromStatus: previousStatus,
          toStatus: input.status,
          revision,
          createdAt: now
        }
      );
      return { ...result, alreadyCompleted: false };
    });
  }
);

export const recordEmergencyHeadcount = onCall(
  {
    enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
    consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
  },
  async (request) => {
    requireVerifiedRequest(request);
    const parsed = RecordEmergencyHeadcountInputSchema.safeParse(request.data);
    if (!parsed.success) {
      throw new HttpsError("invalid-argument", "Emergency headcount is invalid.", parsed.error.flatten());
    }
    const input = parsed.data;
    const uid = request.auth!.uid;
    const db = getFirestore();
    const organizationRef = db.collection("organizations").doc(input.organizationId);
    const emergencyRef = organizationRef.collection("emergencies").doc(input.emergencyId);
    const headcountRef = emergencyRef.collection("headcounts").doc(input.classroomId);
    const operationRef = emergencyRef.collection("operations").doc(input.idempotencyKey);

    return db.runTransaction(async (transaction) => {
      const membership = await requireActiveMembership(
        transaction,
        organizationRef.collection("members").doc(uid),
        "emergency.reconcile"
      );
      await requireFeatureEnabled(transaction, organizationRef, "emergency");
      const [operation, emergency, headcount, children, staff] = await Promise.all([
        transaction.get(operationRef),
        transaction.get(emergencyRef),
        transaction.get(headcountRef),
        transaction.get(emergencyRef.collection("children").where("classroomId", "==", input.classroomId)),
        transaction.get(emergencyRef.collection("staff").where("classroomId", "==", input.classroomId))
      ]);
      if (operation.exists) {
        if (
          operation.get("command") !== "record_headcount" ||
          operation.get("actorId") !== uid ||
          operation.get("classroomId") !== input.classroomId ||
          operation.get("childCount") !== input.childCount ||
          operation.get("staffCount") !== input.staffCount ||
          operation.get("note") !== input.note
        ) {
          throw new HttpsError("already-exists", "This idempotency key was already used.");
        }
        return { ...(operation.get("result") as object), alreadyCompleted: true };
      }
      if (!emergency.exists || emergency.get("status") === "resolved") {
        throw new HttpsError("failed-precondition", "The emergency is not active.");
      }
      requireAssignedClassroom(membership, input.classroomId);
      const currentRevision = headcount.exists ? Number(headcount.get("revision")) : 0;
      if (currentRevision !== input.expectedRevision) {
        throw new HttpsError("aborted", "The headcount changed. Refresh before submitting.");
      }

      const now = FieldValue.serverTimestamp();
      const revision = currentRevision + 1;
      const result = {
        emergencyId: input.emergencyId,
        classroomId: input.classroomId,
        childCount: input.childCount,
        staffCount: input.staffCount,
        expectedChildCount: children.size,
        expectedStaffCount: staff.size,
        revision
      };
      transaction.set(headcountRef, {
        organizationId: input.organizationId,
        ...result,
        note: input.note,
        recordedBy: uid,
        recordedAt: now,
        updatedAt: now
      });
      transaction.create(headcountRef.collection("history").doc(input.idempotencyKey), {
        organizationId: input.organizationId,
        ...result,
        note: input.note,
        recordedBy: uid,
        recordedAt: now
      });
      transaction.create(operationRef, {
        organizationId: input.organizationId,
        command: "record_headcount",
        classroomId: input.classroomId,
        childCount: input.childCount,
        staffCount: input.staffCount,
        note: input.note,
        actorId: uid,
        result,
        createdAt: now
      });
      transaction.create(
        organizationRef.collection("auditLogs").doc(`emergency-headcount-${input.idempotencyKey}`),
        {
          organizationId: input.organizationId,
          category: "emergency",
          action: "headcount_recorded",
          actorId: uid,
          targetType: "emergency_classroom",
          targetId: input.classroomId,
          ...result,
          createdAt: now
        }
      );
      return { ...result, alreadyCompleted: false };
    });
  }
);

function requireSecondAdministrator(
  membership: Membership,
  firstReviewerUid: string | null,
  callerUid: string
): void {
  if (!firstReviewerUid || firstReviewerUid === callerUid) {
    throw new HttpsError("permission-denied", "Offline reconciliation requires another administrator.");
  }
  if (membership.status !== "active" || !isOrganizationAdministrator(membership)) {
    throw new HttpsError("permission-denied", "The second reviewer is not an active administrator.");
  }
}

export const updateEmergency = onCall(
  {
    enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
    consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
  },
  async (request) => {
    requireVerifiedRequest(request);
    const parsed = UpdateEmergencyInputSchema.safeParse(request.data);
    if (!parsed.success) {
      throw new HttpsError("invalid-argument", "Emergency update is invalid.", parsed.error.flatten());
    }
    const input = parsed.data;
    const uid = request.auth!.uid;
    const db = getFirestore();
    const organizationRef = db.collection("organizations").doc(input.organizationId);
    const emergencyRef = organizationRef.collection("emergencies").doc(input.emergencyId);
    const operationRef = emergencyRef.collection("operations").doc(input.idempotencyKey);

    return db.runTransaction(async (transaction) => {
      const actingMembership = await requireActiveMembership(
        transaction,
        organizationRef.collection("members").doc(uid),
        "emergency.manage"
      );
      await requireFeatureEnabled(transaction, organizationRef, "emergency");
      if (!isOrganizationAdministrator(actingMembership)) {
        throw new HttpsError("permission-denied", "Emergency resolution requires an administrator.");
      }
      const [operation, emergencySnapshot, children, staff] = await Promise.all([
        transaction.get(operationRef),
        transaction.get(emergencyRef),
        transaction.get(emergencyRef.collection("children")),
        transaction.get(emergencyRef.collection("staff"))
      ]);
      if (operation.exists) {
        if (
          operation.get("command") !== input.action ||
          operation.get("actorId") !== uid ||
          operation.get("summary") !== input.summary ||
          (input.action === "resolve" &&
            operation.get("offlineRecordsUsed") !== input.offlineRecordsUsed)
        ) {
          throw new HttpsError("already-exists", "This idempotency key was already used.");
        }
        return { ...(operation.get("result") as object), alreadyCompleted: true };
      }
      if (!emergencySnapshot.exists) {
        throw new HttpsError("not-found", "The emergency was not found.");
      }
      const emergencyResult = EmergencyRecordSchema.safeParse(emergencySnapshot.data());
      if (!emergencyResult.success) {
        throw new HttpsError("internal", "Emergency data failed integrity validation.");
      }
      const emergency = emergencyResult.data;
      if (emergency.revision !== input.expectedRevision) {
        throw new HttpsError("aborted", "The emergency changed. Refresh before continuing.");
      }
      const unresolvedChildren = children.docs.filter((snapshot) =>
        ["unreconciled", "unaccounted"].includes(String(snapshot.get("status")))
      );
      const unresolvedStaff = staff.docs.filter((snapshot) =>
        ["unconfirmed", "unaccounted"].includes(String(snapshot.get("status")))
      );
      if (unresolvedChildren.length > 0 || unresolvedStaff.length > 0) {
        throw new HttpsError(
          "failed-precondition",
          "Every child and expected staff member must be reconciled before closing emergency mode."
        );
      }

      if (input.action === "complete_offline_reconciliation") {
        if (emergency.status !== "reconciliation_pending") {
          throw new HttpsError("failed-precondition", "No offline reconciliation is pending.");
        }
        requireSecondAdministrator(
          actingMembership,
          emergency.offlineReconciliationSubmittedBy,
          uid
        );
      } else if (emergency.status !== "active") {
        throw new HttpsError("failed-precondition", "The emergency is not active.");
      }

      const now = FieldValue.serverTimestamp();
      const revision = emergency.revision + 1;
      const status =
        input.action === "resolve" && input.offlineRecordsUsed
          ? "reconciliation_pending"
          : "resolved";
      const update: Record<string, unknown> = {
        status,
        revision,
        offlineRecordsUsed:
          input.action === "resolve" ? input.offlineRecordsUsed : emergency.offlineRecordsUsed,
        offlineReconciliationSubmittedBy:
          input.action === "resolve" && input.offlineRecordsUsed
            ? uid
            : emergency.offlineReconciliationSubmittedBy,
        resolutionSummary: input.summary,
        updatedBy: uid,
        updatedAt: now
      };
      if (status === "resolved") {
        update.resolvedBy = uid;
        update.resolvedAt = now;
      }
      if (input.action === "complete_offline_reconciliation") {
        update.reconciliationReviewedBy = uid;
        update.reconciliationReviewedAt = now;
      }
      transaction.update(emergencyRef, update);
      const result = { emergencyId: input.emergencyId, status, revision };
      transaction.create(operationRef, {
        organizationId: input.organizationId,
        command: input.action,
        actorId: uid,
        summary: input.summary,
        offlineRecordsUsed: input.action === "resolve" ? input.offlineRecordsUsed : null,
        result,
        createdAt: now
      });
      transaction.create(
        organizationRef.collection("auditLogs").doc(`emergency-${input.action}-${input.idempotencyKey}`),
        {
          organizationId: input.organizationId,
          category: "emergency",
          action: `emergency_${input.action}`,
          actorId: uid,
          secondReviewerUserId:
            input.action === "complete_offline_reconciliation"
              ? uid
              : null,
          targetType: "emergency",
          targetId: input.emergencyId,
          fromStatus: emergency.status,
          toStatus: status,
          revision,
          summary: input.summary,
          createdAt: now
        }
      );
      return { ...result, alreadyCompleted: false };
    });
  }
);

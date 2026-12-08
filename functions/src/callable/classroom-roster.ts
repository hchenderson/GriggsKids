import { GetClassroomRosterInputSchema } from "@griggs-kids/domain";
import { getFirestore, type Transaction } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";

const callableOptions = {
  enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
  consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
};

function isAdmin(roles: readonly string[]): boolean {
  return roles.includes("organization_owner") || roles.includes("ministry_admin");
}

export const getClassroomRoster = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = GetClassroomRosterInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Classroom roster details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const serviceRef = organizationRef.collection("serviceInstances").doc(input.serviceInstanceId);
  return db.runTransaction(async (transaction: Transaction) => {
    const membership = await requireActiveMembership(transaction, organizationRef.collection("members").doc(uid), "attendance.read");
    await requireFeatureEnabled(transaction, organizationRef, "check_in");
    if (!isAdmin(membership.roles) && !membership.assignedClassroomIds.includes(input.classroomId)) {
      throw new HttpsError("permission-denied", "This classroom is not assigned to you.");
    }
    const [service, classroom, attendance] = await Promise.all([
      transaction.get(serviceRef),
      transaction.get(organizationRef.collection("classrooms").doc(input.classroomId)),
      transaction.get(serviceRef.collection("attendance").where("classroomId", "==", input.classroomId).where("state", "in", ["pre_checked_in", "checked_in", "present", "pickup_requested"]).limit(501))
    ]);
    if (!service.exists || service.get("status") === "cancelled") throw new HttpsError("not-found", "The service is unavailable.");
    if (!classroom.exists || classroom.get("status") !== "active") throw new HttpsError("failed-precondition", "The classroom is unavailable.");
    const configuredClassrooms = (service.get("configurationSnapshot") as Record<string, unknown> | undefined)?.classroomIds;
    if (!Array.isArray(configuredClassrooms) || !configuredClassrooms.includes(input.classroomId)) {
      throw new HttpsError("permission-denied", "This classroom is not authorized for the selected service.");
    }
    if (attendance.size > 500) throw new HttpsError("resource-exhausted", "The classroom roster exceeds the supported projection size.");
    const childRefs = attendance.docs.map((item) => organizationRef.collection("children").doc(item.id));
    const children = childRefs.length ? await transaction.getAll(...childRefs) : [];
    const childById = new Map(children.map((child) => [child.id, child]));
    return {
      serviceInstanceId: input.serviceInstanceId,
      classroomId: input.classroomId,
      updatedAt: new Date().toISOString(),
      rows: attendance.docs.map((attendanceRecord) => {
        const child = childById.get(attendanceRecord.id);
        const state = String(attendanceRecord.get("state") ?? "checked_in");
        return {
          childId: attendanceRecord.id,
          preferredName: String(child?.get("preferredName") ?? child?.get("legalName") ?? "Child"),
          classroomId: String(attendanceRecord.get("classroomId") ?? input.classroomId),
          state,
          revision: Number(attendanceRecord.get("revision") ?? 0)
        };
      }).filter((row) => childById.get(row.childId)?.get("status") === "active")
    };
  });
});

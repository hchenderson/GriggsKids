import { TransferAttendanceInputSchema } from "@griggs-kids/domain";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";

export const transferAttendance = onCall(
  {
    enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
    consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
  },
  async (request) => {
    requireVerifiedRequest(request);
    const parsed = TransferAttendanceInputSchema.safeParse(request.data);
    if (!parsed.success) {
      throw new HttpsError(
        "invalid-argument",
        "Classroom transfer details are invalid.",
        parsed.error.flatten()
      );
    }

    const input = parsed.data;
    const uid = request.auth!.uid;
    const db = getFirestore();
    const organizationRef = db.collection("organizations").doc(input.organizationId);
    const serviceRef = organizationRef.collection("serviceInstances").doc(input.serviceInstanceId);
    const attendanceRef = serviceRef.collection("attendance").doc(input.childId);
    const operationRef = serviceRef
      .collection("roomTransferOperations")
      .doc(input.idempotencyKey);

    return db.runTransaction(async (transaction) => {
      const membership = await requireActiveMembership(
        transaction,
        organizationRef.collection("members").doc(uid),
        "attendance.transfer"
      );
      await requireFeatureEnabled(transaction, organizationRef, "classrooms");
      const existingOperation = await transaction.get(operationRef);
      if (existingOperation.exists) {
        if (existingOperation.get("childId") !== input.childId) {
          throw new HttpsError(
            "already-exists",
            "This idempotency key was already used for another transfer."
          );
        }
        return existingOperation.get("result") as {
          classroomId: string;
          revision: number;
        };
      }

      const [serviceSnapshot, attendanceSnapshot, classroomSnapshot] = await Promise.all([
        transaction.get(serviceRef),
        transaction.get(attendanceRef),
        transaction.get(organizationRef.collection("classrooms").doc(input.toClassroomId))
      ]);
      if (!serviceSnapshot.exists || ["closed", "cancelled"].includes(serviceSnapshot.get("status"))) {
        throw new HttpsError("failed-precondition", "The service is not open for transfers.");
      }
      if (!attendanceSnapshot.exists) {
        throw new HttpsError("not-found", "The attendance record was not found.");
      }
      if (!classroomSnapshot.exists || classroomSnapshot.get("status") !== "active") {
        throw new HttpsError("failed-precondition", "The destination classroom is unavailable.");
      }
      if (!["present", "pickup_requested"].includes(attendanceSnapshot.get("state"))) {
        throw new HttpsError(
          "failed-precondition",
          "Only a child physically present may be transferred."
        );
      }
      if (
        attendanceSnapshot.get("classroomId") !== input.fromClassroomId ||
        attendanceSnapshot.get("revision") !== input.expectedRevision
      ) {
        throw new HttpsError(
          "aborted",
          "The roster changed before this transfer. Refresh and review it again."
        );
      }

      const isTeacherOnly =
        membership.roles.includes("teacher") &&
        !membership.roles.some(
          (role) => role === "organization_owner" || role === "ministry_admin"
        );
      if (
        isTeacherOnly &&
        (!membership.assignedClassroomIds.includes(input.fromClassroomId) ||
          !membership.assignedClassroomIds.includes(input.toClassroomId))
      ) {
        throw new HttpsError(
          "permission-denied",
          "Both classrooms must be assigned to the classroom leader."
        );
      }

      const occupancyQuery = serviceRef
        .collection("attendance")
        .where("classroomId", "==", input.toClassroomId)
        .where("state", "in", ["present", "pickup_requested"]);
      const occupancySnapshot = await transaction.get(occupancyQuery);
      const maximumCapacity = classroomSnapshot.get("maximumCapacity");
      if (
        typeof maximumCapacity === "number" &&
        maximumCapacity > 0 &&
        occupancySnapshot.size >= maximumCapacity
      ) {
        throw new HttpsError("resource-exhausted", "The destination classroom is at capacity.");
      }

      const revision = input.expectedRevision + 1;
      const now = FieldValue.serverTimestamp();
      const result = { classroomId: input.toClassroomId, revision };
      transaction.update(attendanceRef, {
        classroomId: input.toClassroomId,
        revision,
        updatedAt: now,
        updatedBy: uid
      });
      transaction.create(
        attendanceRef.collection("transfers").doc(input.idempotencyKey),
        {
          organizationId: input.organizationId,
          serviceInstanceId: input.serviceInstanceId,
          childId: input.childId,
          fromClassroomId: input.fromClassroomId,
          toClassroomId: input.toClassroomId,
          actorId: uid,
          reason: input.reason,
          createdAt: now
        }
      );
      transaction.create(operationRef, {
        actorId: uid,
        childId: input.childId,
        result,
        createdAt: now
      });
      transaction.create(
        organizationRef.collection("auditLogs").doc(`transfer-${input.idempotencyKey}`),
        {
          organizationId: input.organizationId,
          category: "attendance",
          action: "classroom_transfer",
          actorId: uid,
          targetType: "attendance",
          targetId: `${input.serviceInstanceId}:${input.childId}`,
          fromClassroomId: input.fromClassroomId,
          toClassroomId: input.toClassroomId,
          reason: input.reason,
          createdAt: now
        }
      );

      return result;
    });
  }
);

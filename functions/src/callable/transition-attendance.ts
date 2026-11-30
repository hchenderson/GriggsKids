import {
  AttendanceRecordSchema,
  getNextAttendanceState,
  hasPermission,
  requiredPermissionByAction,
  TransitionAttendanceInputSchema,
  type AttendanceRecord,
  type AttendanceState
} from "@griggs-kids/domain";
import { FieldValue, getFirestore, Timestamp } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireActiveMembership, requireVerifiedIdentity } from "../core/authz.js";

const stateTimestampField: Partial<Record<AttendanceState, keyof AttendanceRecord>> = {
  pre_checked_in: "preCheckedInAt",
  checked_in: "checkedInAt",
  present: "presentAt",
  pickup_requested: "pickupRequestedAt",
  checked_out: "checkedOutAt"
};

export const transitionAttendance = onCall(
  {
    enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
    consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
  },
  async (request) => {
    requireVerifiedIdentity(request.auth);
    const parsed = TransitionAttendanceInputSchema.safeParse(request.data);
    if (!parsed.success) {
      throw new HttpsError("invalid-argument", "Attendance request is invalid.", parsed.error.flatten());
    }

    const input = parsed.data;
    const uid = request.auth!.uid;
    const db = getFirestore();
    const organizationRef = db.collection("organizations").doc(input.organizationId);
    const membershipRef = organizationRef.collection("members").doc(uid);
    const serviceRef = organizationRef.collection("serviceInstances").doc(input.serviceInstanceId);
    const attendanceRef = serviceRef.collection("attendance").doc(input.childId);
    const operationRef = serviceRef.collection("attendanceOperations").doc(input.idempotencyKey);
    const historyRef = attendanceRef.collection("history").doc(input.idempotencyKey);
    const auditRef = organizationRef.collection("auditLogs").doc(`attendance-${input.idempotencyKey}`);

    return db.runTransaction(async (transaction) => {
      const membership = await requireActiveMembership(
        transaction,
        membershipRef,
        requiredPermissionByAction[input.action]
      );

      const existingOperation = await transaction.get(operationRef);
      if (existingOperation.exists) {
        if (
          existingOperation.get("childId") !== input.childId ||
          existingOperation.get("action") !== input.action
        ) {
          throw new HttpsError(
            "already-exists",
            "This idempotency key was already used for a different attendance operation."
          );
        }
        return existingOperation.get("result") as { state: AttendanceState; revision: number };
      }

      const serviceSnapshot = await transaction.get(serviceRef);
      if (!serviceSnapshot.exists || serviceSnapshot.get("status") === "cancelled") {
        throw new HttpsError("failed-precondition", "The selected service is unavailable.");
      }

      const attendanceSnapshot = await transaction.get(attendanceRef);
      let current: AttendanceRecord | null = null;
      if (attendanceSnapshot.exists) {
        const currentResult = AttendanceRecordSchema.safeParse(attendanceSnapshot.data());
        if (!currentResult.success) {
          throw new HttpsError("internal", "Attendance data failed integrity validation.");
        }
        current = currentResult.data;
      }

      const isParentOnly = membership.roles.includes("parent") &&
        !membership.roles.some((role) => role === "organization_owner" || role === "ministry_admin");
      if (isParentOnly) {
        const accessRef = organizationRef
          .collection("children")
          .doc(input.childId)
          .collection("access")
          .doc(uid);
        const accessSnapshot = await transaction.get(accessRef);
        const accessExpiresAt = accessSnapshot.get("expiresAt") as Timestamp | null | undefined;
        if (
          !accessSnapshot.exists ||
          accessSnapshot.get("status") !== "active" ||
          accessSnapshot.get("checkInAllowed") !== true ||
          (accessExpiresAt instanceof Timestamp && accessExpiresAt.toMillis() <= Date.now())
        ) {
          throw new HttpsError("permission-denied", "You are not authorized to check in this child.");
        }
      }

      const nextState = getNextAttendanceState(current?.state ?? null, input.action);
      if (!nextState) {
        throw new HttpsError(
          "failed-precondition",
          `The ${input.action} action is not allowed from ${current?.state ?? "no attendance record"}.`
        );
      }

      const classroomId = input.classroomId ?? current?.classroomId ?? null;
      const isAssignedClassroomStaff =
        membership.roles.includes("teacher") &&
        !membership.roles.includes("ministry_admin") &&
        !membership.roles.includes("organization_owner");
      if (
        isAssignedClassroomStaff &&
        classroomId !== null &&
        !membership.assignedClassroomIds.includes(classroomId)
      ) {
        throw new HttpsError("permission-denied", "This classroom is not assigned to you.");
      }

      if (input.action === "complete_checkout") {
        const canOverride = hasPermission(
          membership.roles,
          "attendance.override",
          membership.additionalPermissions
        );
        if (!input.pickupVerificationId && (!canOverride || !input.reason)) {
          throw new HttpsError(
            "failed-precondition",
            "A verified pickup credential or documented administrative exception is required."
          );
        }

        if (
          input.pickupRelease?.verificationMethod === "manual_exception" &&
          input.pickupVerificationId
        ) {
          throw new HttpsError(
            "invalid-argument",
            "A verified credential cannot be recorded as a manual exception."
          );
        }
        if (
          input.pickupRelease?.verificationMethod !== "manual_exception" &&
          !input.pickupVerificationId
        ) {
          throw new HttpsError(
            "failed-precondition",
            "The selected verification method requires a verified pickup credential."
          );
        }

        const restrictionSnapshot = await transaction.get(
          organizationRef
            .collection("children")
            .doc(input.childId)
            .collection("private")
            .doc("pickup")
        );
        if (restrictionSnapshot.exists && restrictionSnapshot.get("releaseBlocked") === true) {
          throw new HttpsError(
            "failed-precondition",
            "An active pickup restriction requires safeguarding review before release."
          );
        }

        if (input.pickupVerificationId) {
          const verificationRef = serviceRef
            .collection("pickupVerifications")
            .doc(input.pickupVerificationId);
          const verificationSnapshot = await transaction.get(verificationRef);
          const expiresAt = verificationSnapshot.get("expiresAt") as Timestamp | undefined;
          if (
            !verificationSnapshot.exists ||
            verificationSnapshot.get("childId") !== input.childId ||
            verificationSnapshot.get("consumedAt") !== null ||
            !expiresAt ||
            expiresAt.toMillis() <= Date.now()
          ) {
            throw new HttpsError("failed-precondition", "Pickup verification is invalid or expired.");
          }
          transaction.update(verificationRef, {
            consumedAt: FieldValue.serverTimestamp(),
            consumedBy: uid
          });
        }
      }

      const revision = (current?.revision ?? 0) + 1;
      const now = FieldValue.serverTimestamp();
      const timestampField = stateTimestampField[nextState];
      const baseRecord: Record<string, unknown> = current
        ? {}
        : {
            organizationId: input.organizationId,
            serviceInstanceId: input.serviceInstanceId,
            childId: input.childId,
            preCheckedInAt: null,
            checkedInAt: null,
            presentAt: null,
            pickupRequestedAt: null,
            checkedOutAt: null
          };

      const update: Record<string, unknown> = {
        ...baseRecord,
        state: nextState,
        classroomId,
        revision,
        updatedAt: now,
        updatedBy: uid
      };
      if (timestampField) {
        update[timestampField] = now;
      }

      transaction.set(attendanceRef, update, { merge: true });
      transaction.create(historyRef, {
        fromState: current?.state ?? null,
        toState: nextState,
        action: input.action,
        actorId: uid,
        reason: input.reason ?? null,
        pickupRelease: input.pickupRelease ?? null,
        createdAt: now
      });

      if (input.action === "complete_checkout") {
        transaction.create(
          serviceRef.collection("pickupReleases").doc(input.idempotencyKey),
          {
            organizationId: input.organizationId,
            serviceInstanceId: input.serviceInstanceId,
            childId: input.childId,
            releasedBy: uid,
            verificationId: input.pickupVerificationId ?? null,
            verificationMethod: input.pickupRelease!.verificationMethod,
            receivingAdultName: input.pickupRelease!.receivingAdultName,
            receivingAdultRelationship:
              input.pickupRelease!.receivingAdultRelationship ?? null,
            exceptionReason: input.reason ?? null,
            releasedAt: now
          }
        );
      }

      const result = { state: nextState, revision };
      transaction.create(operationRef, {
        actorId: uid,
        childId: input.childId,
        action: input.action,
        result,
        createdAt: now
      });
      transaction.create(auditRef, {
        category: "attendance",
        action: input.action,
        actorId: uid,
        targetType: "attendance",
        targetId: `${input.serviceInstanceId}:${input.childId}`,
        fromState: current?.state ?? null,
        toState: nextState,
        reason: input.reason ?? null,
        pickupReleaseId:
          input.action === "complete_checkout" ? input.idempotencyKey : null,
        createdAt: now
      });

      return result;
    });
  }
);

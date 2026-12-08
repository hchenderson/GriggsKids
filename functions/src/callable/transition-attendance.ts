import { createHash } from "node:crypto";

import {
  AttendanceRecordSchema,
  getNextAttendanceState,
  requiredPermissionByAction,
  TransitionAttendanceInputSchema,
  type AttendanceRecord,
  type AttendanceState
} from "@griggs-kids/domain";
import { FieldValue, getFirestore, Timestamp, type DocumentSnapshot } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";
import { requireCurrentPickupCredential, requirePickupRoom } from "../core/pickup-authorization.js";
import { requireCaregiverScope } from "../core/current-access.js";
import { ageInMonthsOnServiceDate } from "../core/eligibility.js";
import { requireEmergencyAttendanceCoordination } from "../core/emergency-coordination.js";

const stateTimestampField: Partial<Record<AttendanceState, keyof AttendanceRecord>> = {
  pre_checked_in: "preCheckedInAt",
  checked_in: "checkedInAt",
  present: "presentAt",
  pickup_requested: "pickupRequestedAt",
  checked_out: "checkedOutAt"
};

function timestampMillis(value: unknown): number | null {
  return value instanceof Timestamp ? value.toMillis() : null;
}

function enforceServiceWindow(
  serviceSnapshot: DocumentSnapshot,
  action: string,
  membership: { roles: readonly string[]; additionalPermissions: readonly string[] },
  now = Date.now()
): void {
  const configuration = serviceSnapshot.get("configurationSnapshot") as Record<string, unknown> | undefined;
  const preCheckInOpensAt = timestampMillis(configuration?.preCheckInOpensAt);
  const checkInOpensAt = timestampMillis(serviceSnapshot.get("checkInOpensAt"));
  const checkInClosesAt = timestampMillis(serviceSnapshot.get("checkInClosesAt"));
  const pickupOpensAt = timestampMillis(serviceSnapshot.get("pickupOpensAt"));
  const pickupClosesAt = timestampMillis(serviceSnapshot.get("pickupClosesAt"));
  const within = (open: number | null, close: number | null, message: string) => {
    if ((open !== null && now < open) || (close !== null && now > close)) {
      throw new HttpsError("failed-precondition", message);
    }
  };
  if (action === "precheck") {
    within(preCheckInOpensAt, checkInClosesAt, "Pre-check-in is outside the configured service window.");
  } else if (["arrive_on_site", "confirm_handoff"].includes(action)) {
    if (checkInOpensAt !== null && now < checkInOpensAt) throw new HttpsError("failed-precondition", "On-site check-in is not open yet.");
    if (checkInClosesAt !== null && now > checkInClosesAt) {
      const policy = (configuration?.lateArrivalPolicy ?? "deny") as string;
      if (policy === "deny") throw new HttpsError("failed-precondition", "Late arrival is not permitted for this service.");
      if (policy === "staff_review" && action === "arrive_on_site") throw new HttpsError("failed-precondition", "A staff member must review this late arrival.");
      if (policy === "staff_review" && action === "confirm_handoff" && !membership.roles.some((role) => ["organization_owner", "ministry_admin", "teacher"].includes(role))) {
        throw new HttpsError("permission-denied", "Only assigned ministry staff may review a late arrival.");
      }
      if (pickupClosesAt !== null && now > pickupClosesAt) throw new HttpsError("failed-precondition", "The service has ended and cannot accept a late arrival.");
    }
  } else if (["request_pickup", "cancel_pickup_request", "complete_checkout"].includes(action)) {
    // A scheduled ending must never strand a child still under supervision.
    within(pickupOpensAt, null, "Pickup is outside the configured service window.");
  }
}

export const transitionAttendance = onCall(
  {
    enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
    consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
  },
  async (request) => {
    requireVerifiedRequest(request);
    const parsed = TransitionAttendanceInputSchema.safeParse(request.data);
    if (!parsed.success) {
      throw new HttpsError("invalid-argument", "Attendance request is invalid.", parsed.error.flatten());
    }

    const input = parsed.data;
    const uid = request.auth!.uid;
    const requestHash = createHash("sha256").update(JSON.stringify([uid, input])).digest("hex");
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
      await requireFeatureEnabled(transaction, organizationRef, "check_in");

      const existingOperation = await transaction.get(operationRef);
      if (existingOperation.exists) {
        if (
          existingOperation.get("childId") !== input.childId ||
          existingOperation.get("action") !== input.action ||
          existingOperation.get("actorId") !== uid ||
          existingOperation.get("requestHash") !== requestHash
        ) {
          throw new HttpsError(
            "already-exists",
            "This idempotency key was already used for a different attendance operation."
          );
        }
      }

      const serviceSnapshot = await transaction.get(serviceRef);
      if (!serviceSnapshot.exists || ["cancelled", "closed"].includes(serviceSnapshot.get("status"))) {
        throw new HttpsError("failed-precondition", "The selected service is unavailable.");
      }
      await requireEmergencyAttendanceCoordination(
        transaction,
        organizationRef,
        input.serviceInstanceId,
        input.childId,
        input.action
      );
      enforceServiceWindow(serviceSnapshot, input.action, membership);
      if (input.action === "complete_checkout" && serviceSnapshot.get("status") !== "open") {
        throw new HttpsError("failed-precondition", "The selected service is not open for pickup.");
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

      const isOrganizationAdmin = membership.roles.some((role) => role === "organization_owner" || role === "ministry_admin");
      const isGuardianAction = ["precheck", "arrive_on_site", "cancel"].includes(input.action);
      if (isGuardianAction && !isOrganizationAdmin) {
        const accessRef = organizationRef
          .collection("children")
          .doc(input.childId)
          .collection("access")
          .doc(uid);
        const accessSnapshot = await transaction.get(accessRef);
        const accessExpiresAt = accessSnapshot.get("expiresAt") as Timestamp | null | undefined;
        const accessEffectiveAt = accessSnapshot.get("effectiveAt") as Timestamp | null | undefined;
        if (
          !accessSnapshot.exists ||
          accessSnapshot.get("status") !== "active" ||
          accessSnapshot.get("checkInAllowed") !== true ||
          (accessExpiresAt != null && (!(accessExpiresAt instanceof Timestamp) || accessExpiresAt.toMillis() <= Date.now())) ||
          (accessEffectiveAt != null && (!(accessEffectiveAt instanceof Timestamp) || accessEffectiveAt.toMillis() > Date.now()))
        ) {
          throw new HttpsError("permission-denied", "You are not authorized to check in this child.");
        }
        await requireCaregiverScope(transaction, organizationRef, accessSnapshot, input.childId, uid, input.serviceInstanceId);
      }

      // Never let an attendance transition silently become a room transfer.
      const classroomId = current ? current.classroomId : input.classroomId ?? null;
      if (!isGuardianAction) requirePickupRoom(membership, classroomId);
      if (current && input.classroomId !== undefined && input.classroomId !== current.classroomId) {
        throw new HttpsError("failed-precondition", "Use the authorized classroom transfer workflow to change rooms.");
      }
      if (existingOperation.exists) {
        // A retry acknowledges an already committed result; it never releases again.
        return existingOperation.get("result") as { state: AttendanceState; revision: number };
      }

      const nextState = getNextAttendanceState(current?.state ?? null, input.action);
      if (!nextState) {
        throw new HttpsError("failed-precondition", `The ${input.action} action is not allowed from ${current?.state ?? "no attendance record"}.`);
      }
      if (["present", "pickup_requested", "checked_out"].includes(nextState) && !classroomId) {
        throw new HttpsError("failed-precondition", "A classroom is required for physical attendance.");
      }

      if (nextState === "present" && classroomId) {
        const classroomRef = organizationRef.collection("classrooms").doc(classroomId);
        const childRef = organizationRef.collection("children").doc(input.childId);
        const occupancyQuery = serviceRef
          .collection("attendance")
          .where("classroomId", "==", classroomId)
          .where("state", "in", ["present", "pickup_requested"]);
        const [classroomSnapshot, childSnapshot, occupancySnapshot] = await Promise.all([
          transaction.get(classroomRef),
          transaction.get(childRef),
          transaction.get(occupancyQuery)
        ]);
        if (!classroomSnapshot.exists || classroomSnapshot.get("status") !== "active") {
          throw new HttpsError("failed-precondition", "The selected classroom is unavailable.");
        }
        const maximumCapacity = classroomSnapshot.get("maximumCapacity");
        if (typeof maximumCapacity === "number" && maximumCapacity > 0 && occupancySnapshot.size >= maximumCapacity) {
          throw new HttpsError("resource-exhausted", "The selected classroom is at capacity.");
        }
        const eligibleGrades = classroomSnapshot.get("eligibleGrades");
        const childGrade = childSnapshot.get("grade");
        if (Array.isArray(eligibleGrades) && eligibleGrades.length > 0 && (typeof childGrade !== "string" || !eligibleGrades.includes(childGrade))) {
          throw new HttpsError("failed-precondition", "The child is not eligible for the selected classroom.");
        }
        const availableServiceIds = classroomSnapshot.get("availableServiceIds");
        if (Array.isArray(availableServiceIds) && availableServiceIds.length > 0 && !availableServiceIds.includes(input.serviceInstanceId)) {
          throw new HttpsError("failed-precondition", "The selected classroom is not available for this service.");
        }
        const ageMonths = ageInMonthsOnServiceDate(childSnapshot.get("dateOfBirth"), serviceSnapshot.get("startsAt"), String(serviceSnapshot.get("timeZone") ?? "UTC"));
        const minimumAgeMonths = classroomSnapshot.get("minimumAgeMonths");
        const maximumAgeMonths = classroomSnapshot.get("maximumAgeMonths");
        if (ageMonths === null && (typeof minimumAgeMonths === "number" || typeof maximumAgeMonths === "number")) {
          throw new HttpsError("failed-precondition", "A valid date of birth is required for this classroom's age eligibility.");
        }
        if (ageMonths !== null && ((typeof minimumAgeMonths === "number" && ageMonths < minimumAgeMonths) || (typeof maximumAgeMonths === "number" && ageMonths > maximumAgeMonths))) {
          throw new HttpsError("failed-precondition", "The child is not age-eligible for the selected classroom on this service date.");
        }
      }

      let verifiedGuardianId: string | null = null;
      let verifiedCredentialId: string | null = null;
      if (input.action === "complete_checkout") {
        if (input.pickupRelease?.verificationMethod === "manual_exception") {
          throw new HttpsError("failed-precondition", "Manual exceptions are unavailable until an independently reviewed guardian-identity workflow is implemented. Use a current authorized credential.");
        }
        if (!input.pickupVerificationId) throw new HttpsError("failed-precondition", "A current verified pickup credential is required.");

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
            verificationSnapshot.get("verifiedBy") !== uid ||
            verificationSnapshot.get("staffPermissionVersion") !== membership.permissionVersion ||
            verificationSnapshot.get("attendanceRevision") !== current?.revision ||
            verificationSnapshot.get("consumedAt") !== null ||
            !(expiresAt instanceof Timestamp) ||
            expiresAt.toMillis() <= Date.now()
          ) {
            throw new HttpsError("failed-precondition", "Pickup verification is invalid or expired.");
          }
          const credentialId: unknown = verificationSnapshot.get("credentialId");
          if (typeof credentialId !== "string" || !credentialId || credentialId.includes("/")) {
            throw new HttpsError("failed-precondition", "Pickup verification has no valid credential.");
          }
          const credential = await transaction.get(serviceRef.collection("pickupCredentials").doc(credentialId));
          verifiedGuardianId = await requireCurrentPickupCredential(transaction, organizationRef, credential, input.childId, Date.now());
          verifiedCredentialId = credentialId;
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
            credentialId: verifiedCredentialId,
            authorizedGuardianId: verifiedGuardianId,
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
        requestHash,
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

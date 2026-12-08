import {
  AttendanceCorrectionRequestSchema,
  AttendanceRecordSchema,
  ProposeAttendanceCorrectionInputSchema,
  ReviewAttendanceCorrectionInputSchema,
  type AttendanceCorrectionState,
  type AttendanceRecord
} from "@griggs-kids/domain";
import { FieldValue, getFirestore, Timestamp } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";
import { assertIdempotentReplay, requestHash } from "../core/idempotency.js";

const callableOptions = {
  enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
  consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
};

function lifecycleTimestampCorrection(
  state: AttendanceCorrectionState,
  effectiveAt: Timestamp
): Partial<Record<keyof AttendanceRecord, Timestamp | null>> {
  switch (state) {
    case "pre_checked_in":
      return {
        preCheckedInAt: effectiveAt,
        checkedInAt: null,
        presentAt: null,
        pickupRequestedAt: null,
        checkedOutAt: null
      };
    case "checked_in":
      return {
        checkedInAt: effectiveAt,
        presentAt: null,
        pickupRequestedAt: null,
        checkedOutAt: null
      };
    case "present":
      return {
        presentAt: effectiveAt,
        pickupRequestedAt: null,
        checkedOutAt: null
      };
    case "pickup_requested":
      return { pickupRequestedAt: effectiveAt, checkedOutAt: null };
    case "cancelled":
    case "no_show":
      return { presentAt: null, pickupRequestedAt: null, checkedOutAt: null };
  }
}

export const proposeAttendanceCorrection = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = ProposeAttendanceCorrectionInputSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError(
      "invalid-argument",
      "Attendance correction details are invalid.",
      parsed.error.flatten()
    );
  }

  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const serviceRef = organizationRef.collection("serviceInstances").doc(input.serviceInstanceId);
  const attendanceRef = serviceRef.collection("attendance").doc(input.childId);
  const correctionRef = serviceRef
    .collection("attendanceCorrectionRequests")
    .doc(input.idempotencyKey);
  const operationHash = requestHash(uid, "propose_attendance_correction", input);

  return db.runTransaction(async (transaction) => {
    await requireActiveMembership(
      transaction,
      organizationRef.collection("members").doc(uid),
      "attendance.override"
    );
    await requireFeatureEnabled(transaction, organizationRef, "check_in");

    const existingCorrection = await transaction.get(correctionRef);
    if (existingCorrection.exists) {
      const existingResult = AttendanceCorrectionRequestSchema.safeParse(existingCorrection.data());
      if (!existingResult.success) {
        throw new HttpsError("internal", "Attendance correction data failed integrity validation.");
      }
      const existing = existingResult.data;
      if (
        existing.proposedBy !== uid ||
        existing.childId !== input.childId ||
        existing.expectedRevision !== input.expectedRevision ||
        existing.correctedState !== input.correctedState ||
        existing.correctedClassroomId !== input.correctedClassroomId ||
        existing.effectiveAtInput !== input.effectiveAt ||
        existing.reason !== input.reason
      ) {
        throw new HttpsError(
          "already-exists",
          "This idempotency key was already used for a different correction."
        );
      }
      return {
        correctionId: correctionRef.id,
        status: existing.status,
        alreadySubmitted: true
      };
    }

    const serviceSnapshot = await transaction.get(serviceRef);
    if (!serviceSnapshot.exists) {
      throw new HttpsError("not-found", "The service instance was not found.");
    }
    const attendanceSnapshot = await transaction.get(attendanceRef);
    if (!attendanceSnapshot.exists) {
      throw new HttpsError("not-found", "The attendance record was not found.");
    }
    const currentResult = AttendanceRecordSchema.safeParse(attendanceSnapshot.data());
    if (!currentResult.success) {
      throw new HttpsError("internal", "Attendance data failed integrity validation.");
    }
    const current = currentResult.data;
    if (current.revision !== input.expectedRevision) {
      throw new HttpsError(
        "aborted",
        "The attendance record changed before this correction was proposed. Refresh and review it again."
      );
    }
    if (
      current.state === input.correctedState &&
      current.classroomId === input.correctedClassroomId
    ) {
      throw new HttpsError("failed-precondition", "The proposed correction makes no change.");
    }

    if (input.correctedClassroomId) {
      const classroomSnapshot = await transaction.get(
        organizationRef.collection("classrooms").doc(input.correctedClassroomId)
      );
      if (!classroomSnapshot.exists || classroomSnapshot.get("status") !== "active") {
        throw new HttpsError("failed-precondition", "The corrected classroom is unavailable.");
      }
    }

    const now = FieldValue.serverTimestamp();
    const effectiveAt = Timestamp.fromDate(new Date(input.effectiveAt));
    transaction.create(correctionRef, {
      organizationId: input.organizationId,
      actorId: uid,
      command: "propose_attendance_correction",
      requestHash: operationHash,
      serviceInstanceId: input.serviceInstanceId,
      childId: input.childId,
      expectedRevision: input.expectedRevision,
      before: {
        state: current.state,
        classroomId: current.classroomId,
        revision: current.revision,
        preCheckedInAt: current.preCheckedInAt,
        checkedInAt: current.checkedInAt,
        presentAt: current.presentAt,
        pickupRequestedAt: current.pickupRequestedAt,
        checkedOutAt: current.checkedOutAt
      },
      correctedState: input.correctedState,
      correctedClassroomId: input.correctedClassroomId,
      effectiveAt,
      effectiveAtInput: input.effectiveAt,
      reason: input.reason,
      status: "pending",
      proposedBy: uid,
      proposedAt: now,
      reviewedBy: null,
      reviewedAt: null,
      reviewReason: null
    });
    transaction.create(
      organizationRef.collection("auditLogs").doc(`attendance-correction-proposal-${correctionRef.id}`),
      {
        organizationId: input.organizationId,
        category: "attendance",
        action: "correction_proposed",
        actorId: uid,
        targetType: "attendance",
        targetId: `${input.serviceInstanceId}:${input.childId}`,
        correctionId: correctionRef.id,
        fromState: current.state,
        toState: input.correctedState,
        fromClassroomId: current.classroomId,
        toClassroomId: input.correctedClassroomId,
        reason: input.reason,
        createdAt: now
      }
    );

    return { correctionId: correctionRef.id, status: "pending" as const, alreadySubmitted: false };
  });
});

export const reviewAttendanceCorrection = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = ReviewAttendanceCorrectionInputSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError(
      "invalid-argument",
      "Attendance correction review is invalid.",
      parsed.error.flatten()
    );
  }

  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const serviceRef = organizationRef.collection("serviceInstances").doc(input.serviceInstanceId);
  const correctionRef = serviceRef
    .collection("attendanceCorrectionRequests")
    .doc(input.correctionId);
  const operationRef = serviceRef
    .collection("attendanceCorrectionOperations")
    .doc(input.idempotencyKey);
  const operationHash = requestHash(uid, "review_attendance_correction", input);

  return db.runTransaction(async (transaction) => {
    await requireActiveMembership(
      transaction,
      organizationRef.collection("members").doc(uid),
      "attendance.override"
    );
    await requireFeatureEnabled(transaction, organizationRef, "check_in");
    const [operationSnapshot, correctionSnapshot] = await Promise.all([
      transaction.get(operationRef),
      transaction.get(correctionRef)
    ]);
    if (operationSnapshot.exists) {
      assertIdempotentReplay(operationSnapshot, {
        actorId: uid,
        command: "review_attendance_correction",
        requestHash: operationHash
      });
      return { ...(operationSnapshot.get("result") as object), alreadyReviewed: true };
    }
    if (!correctionSnapshot.exists) {
      throw new HttpsError("not-found", "The attendance correction was not found.");
    }
    const correctionResult = AttendanceCorrectionRequestSchema.safeParse(correctionSnapshot.data());
    if (!correctionResult.success) {
      throw new HttpsError("internal", "Attendance correction data failed integrity validation.");
    }
    const correction = correctionResult.data;
    if (
      correction.organizationId !== input.organizationId ||
      correction.serviceInstanceId !== input.serviceInstanceId
    ) {
      throw new HttpsError("internal", "Attendance correction scope failed integrity validation.");
    }
    const status = correction.status;
    if (status !== "pending") {
      const priorDecision = status === "approved" ? "approve" : "reject";
      if (priorDecision !== input.decision) {
        throw new HttpsError("already-exists", "This correction already has a different decision.");
      }
      return {
        correctionId: input.correctionId,
        status,
        alreadyReviewed: true,
        revision: correction.resultRevision ?? null
      };
    }
    if (correction.proposedBy === uid) {
      throw new HttpsError(
        "permission-denied",
        "A different authorized administrator must review this correction."
      );
    }

    const childId = correction.childId;
    const attendanceRef = serviceRef.collection("attendance").doc(childId);
    let current: AttendanceRecord | null = null;
    if (input.decision === "approve") {
      const service = await transaction.get(serviceRef);
      if (["closed", "cancelled"].includes(service.get("status")) && ["checked_in", "present", "pickup_requested"].includes(correction.correctedState)) throw new HttpsError("failed-precondition", "A historical correction cannot restore active supervision in a closed service.");
      const attendanceSnapshot = await transaction.get(attendanceRef);
      if (!attendanceSnapshot.exists) {
        throw new HttpsError("not-found", "The attendance record was not found.");
      }
      const currentResult = AttendanceRecordSchema.safeParse(attendanceSnapshot.data());
      if (!currentResult.success) {
        throw new HttpsError("internal", "Attendance data failed integrity validation.");
      }
      current = currentResult.data;
      if (
        current.revision !== correction.expectedRevision ||
        current.state !== correction.before.state ||
        current.classroomId !== correction.before.classroomId
      ) {
        throw new HttpsError(
          "aborted",
          "The attendance record changed after this correction was proposed. Reject it and create a new review."
        );
      }

      const correctedClassroomId = correction.correctedClassroomId;
      if (correctedClassroomId) {
        const classroomSnapshot = await transaction.get(
          organizationRef.collection("classrooms").doc(correctedClassroomId)
        );
        if (!classroomSnapshot.exists || classroomSnapshot.get("status") !== "active") {
          throw new HttpsError("failed-precondition", "The corrected classroom is unavailable.");
        }
      }
    }

    const now = FieldValue.serverTimestamp();
    if (input.decision === "reject") {
      transaction.update(correctionRef, {
        status: "rejected",
        reviewedBy: uid,
        reviewedAt: now,
        reviewReason: input.reason,
        resultRevision: null
      });
      transaction.create(
        organizationRef.collection("auditLogs").doc(`attendance-correction-review-${input.correctionId}`),
        {
          organizationId: input.organizationId,
          category: "attendance",
          action: "correction_rejected",
          actorId: uid,
          targetType: "attendance",
          targetId: `${input.serviceInstanceId}:${childId}`,
          correctionId: input.correctionId,
          reason: input.reason,
          createdAt: now
        }
      );
      const result = {
        correctionId: input.correctionId,
        status: "rejected" as const,
        revision: null
      };
      transaction.create(operationRef, {
        organizationId: input.organizationId,
        actorId: uid,
        command: "review_attendance_correction",
        requestHash: operationHash,
        correctionId: input.correctionId,
        decision: input.decision,
        reason: input.reason,
        result,
        createdAt: now
      });
      return { ...result, alreadyReviewed: false };
    }

    const correctedState = correction.correctedState;
    const correctedClassroomId = correction.correctedClassroomId;
    if (!(correction.effectiveAt instanceof Timestamp)) {
      throw new HttpsError("internal", "Attendance correction time failed integrity validation.");
    }
    const effectiveAt = correction.effectiveAt;
    const revision = current!.revision + 1;
    transaction.update(attendanceRef, {
      state: correctedState,
      classroomId: correctedClassroomId,
      revision,
      ...lifecycleTimestampCorrection(correctedState, effectiveAt),
      lastCorrectionId: input.correctionId,
      correctionCount: FieldValue.increment(1),
      correctedAt: now,
      correctedBy: uid,
      updatedAt: now,
      updatedBy: uid
    });
    transaction.create(attendanceRef.collection("history").doc(`correction-${input.correctionId}`), {
      action: "attendance_correction",
      correctionId: input.correctionId,
      actorId: uid,
      proposedBy: correction.proposedBy,
      before: correction.before,
      after: {
        state: correctedState,
        classroomId: correctedClassroomId,
        revision,
        effectiveAt
      },
      proposalReason: correction.reason,
      reviewReason: input.reason,
      createdAt: now
    });
    transaction.update(correctionRef, {
      status: "approved",
      reviewedBy: uid,
      reviewedAt: now,
      reviewReason: input.reason,
      resultRevision: revision
    });
    transaction.create(
      organizationRef.collection("auditLogs").doc(`attendance-correction-review-${input.correctionId}`),
      {
        organizationId: input.organizationId,
        category: "attendance",
        action: "correction_approved",
        actorId: uid,
        targetType: "attendance",
        targetId: `${input.serviceInstanceId}:${childId}`,
        correctionId: input.correctionId,
        fromState: current!.state,
        toState: correctedState,
        fromClassroomId: current!.classroomId,
        toClassroomId: correctedClassroomId,
        reason: input.reason,
        createdAt: now
      }
    );

    const result = {
      correctionId: input.correctionId,
      status: "approved" as const,
      revision
    };
    transaction.create(operationRef, {
      organizationId: input.organizationId,
      actorId: uid,
      command: "review_attendance_correction",
      requestHash: operationHash,
      correctionId: input.correctionId,
      decision: input.decision,
      reason: input.reason,
      result,
      createdAt: now
    });
    return { ...result, alreadyReviewed: false };
  });
});

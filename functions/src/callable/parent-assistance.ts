import {
  CreateParentAssistanceRequestInputSchema,
  MembershipSchema,
  ParentAssistanceRequestSchema,
  UpdateParentAssistanceRequestInputSchema,
  type Membership,
  type ParentAssistanceStatus
} from "@griggs-kids/domain";
import {
  FieldValue,
  getFirestore,
  Timestamp,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type QuerySnapshot,
  type Transaction
} from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireActiveMembership, requireVerifiedRequest } from "../core/authz.js";
import { assertIdempotentReplay, requestHash } from "../core/idempotency.js";

function isActiveAt(data: DocumentData, nowMillis: number): boolean {
  const effectiveAt = data.effectiveAt as Timestamp | null | undefined;
  const expiresAt = data.expiresAt as Timestamp | null | undefined;
  return (
    data.status === "active" &&
    (!(effectiveAt instanceof Timestamp) || effectiveAt.toMillis() <= nowMillis) &&
    (!(expiresAt instanceof Timestamp) || expiresAt.toMillis() > nowMillis)
  );
}

function isAssignedClassroomOperator(membership: Membership, classroomId: string): boolean {
  if (
    membership.roles.includes("organization_owner") ||
    membership.roles.includes("ministry_admin")
  ) {
    return true;
  }
  return (
    membership.roles.some((role) => role === "teacher" || role === "volunteer") &&
    membership.assignedClassroomIds.includes(classroomId)
  );
}

async function activeGuardianRecipients(
  transaction: Transaction,
  organizationRef: DocumentReference,
  accessSnapshots: QuerySnapshot
): Promise<string[]> {
  const nowMillis = Date.now();
  const candidateAccess = accessSnapshots.docs.filter(
    (snapshot) =>
      isActiveAt(snapshot.data(), nowMillis) &&
      (snapshot.get("recordViewAllowed") === true ||
        snapshot.get("emergencyContactAllowed") === true)
  );
  const membershipSnapshots = await Promise.all(
    candidateAccess.map((snapshot) =>
      transaction.get(organizationRef.collection("members").doc(snapshot.id))
    )
  );
  return candidateAccess.flatMap((access, index) => {
    const membershipResult = MembershipSchema.safeParse(membershipSnapshots[index]?.data());
    return membershipResult.success && membershipResult.data.status === "active"
      ? [access.id]
      : [];
  });
}

function existingCreateResult(snapshot: DocumentSnapshot) {
  return {
    requestId: snapshot.id,
    status: snapshot.get("status") as ParentAssistanceStatus,
    revision: snapshot.get("revision") as number,
    recipientCount: Array.isArray(snapshot.get("recipientUserIds"))
      ? (snapshot.get("recipientUserIds") as unknown[]).length
      : 0,
    notificationStatus: snapshot.get("notificationStatus") as
      | "in_app_created"
      | "no_authorized_recipient",
    alreadySubmitted: true
  };
}

export const createParentAssistanceRequest = onCall(
  {
    enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
    consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
  },
  async (request) => {
    requireVerifiedRequest(request);
    const parsed = CreateParentAssistanceRequestInputSchema.safeParse(request.data);
    if (!parsed.success) {
      throw new HttpsError(
        "invalid-argument",
        "Parent assistance details are invalid.",
        parsed.error.flatten()
      );
    }

    const input = parsed.data;
    const uid = request.auth!.uid;
    const db = getFirestore();
    const organizationRef = db.collection("organizations").doc(input.organizationId);
    const serviceRef = organizationRef.collection("serviceInstances").doc(input.serviceInstanceId);
    const attendanceRef = serviceRef.collection("attendance").doc(input.childId);
    const childRef = organizationRef.collection("children").doc(input.childId);
    const classroomRef = organizationRef.collection("classrooms").doc(input.classroomId);
    const assistanceRef = organizationRef
      .collection("parentAssistanceRequests")
      .doc(input.idempotencyKey);
    const command = "create_parent_assistance_request";
    const operationHash = requestHash(uid, command, input);

    return db.runTransaction(async (transaction) => {
      const membership = await requireActiveMembership(
        transaction,
        organizationRef.collection("members").doc(uid),
        "assistance.create"
      );
      const existing = await transaction.get(assistanceRef);
      if (existing.exists) {
        if (existing.get("command") !== command || existing.get("requestHash") !== operationHash || existing.get("actorId") !== uid) {
          throw new HttpsError("already-exists", "This idempotency key was already used for another assistance request.");
        }
        if (
          existing.get("serviceInstanceId") !== input.serviceInstanceId ||
          existing.get("childId") !== input.childId ||
          existing.get("classroomId") !== input.classroomId ||
          existing.get("category") !== input.category ||
          (existing.get("details") ?? null) !== (input.details ?? null)
        ) {
          throw new HttpsError(
            "already-exists",
            "This idempotency key was already used for another assistance request."
          );
        }
        return existingCreateResult(existing);
      }

      const [service, attendance, child, classroom, access] = await Promise.all([
        transaction.get(serviceRef),
        transaction.get(attendanceRef),
        transaction.get(childRef),
        transaction.get(classroomRef),
        transaction.get(childRef.collection("access"))
      ]);
      if (!service.exists || service.get("status") !== "open") {
        throw new HttpsError("failed-precondition", "The selected service is not open.");
      }
      if (
        !attendance.exists ||
        attendance.get("classroomId") !== input.classroomId ||
        !["present", "pickup_requested"].includes(attendance.get("state"))
      ) {
        throw new HttpsError(
          "failed-precondition",
          "Parent assistance is available only for a child physically present in this classroom."
        );
      }
      if (!child.exists || child.get("status") === "archived") {
        throw new HttpsError("not-found", "The selected child is unavailable.");
      }
      if (!classroom.exists || classroom.get("status") !== "active") {
        throw new HttpsError("failed-precondition", "The selected classroom is unavailable.");
      }
      if (!isAssignedClassroomOperator(membership, input.classroomId)) {
        throw new HttpsError("permission-denied", "This classroom is not assigned to you.");
      }

      const recipientUserIds = await activeGuardianRecipients(transaction, organizationRef, access);
      const now = FieldValue.serverTimestamp();
      const notificationStatus =
        recipientUserIds.length > 0 ? "in_app_created" : "no_authorized_recipient";
      const childDisplayNameSnapshot =
        String(child.get("preferredName") ?? child.get("legalName") ?? "Child").trim() || "Child";
      const classroomNameSnapshot =
        String(classroom.get("name") ?? input.classroomId).trim() || input.classroomId;

      transaction.create(assistanceRef, {
        command,
        requestHash: operationHash,
        actorId: uid,
        organizationId: input.organizationId,
        serviceInstanceId: input.serviceInstanceId,
        childId: input.childId,
        classroomId: input.classroomId,
        childDisplayNameSnapshot,
        classroomNameSnapshot,
        category: input.category,
        details: input.details ?? null,
        status: "open",
        revision: 1,
        recipientUserIds,
        notificationStatus,
        requestedBy: uid,
        requestedAt: now,
        acknowledgedBy: null,
        acknowledgedAt: null,
        escalationLevel: 0,
        escalatedBy: null,
        escalatedAt: null,
        escalationReason: null,
        resolvedBy: null,
        resolvedAt: null,
        resolutionNote: null,
        updatedAt: now,
        updatedBy: uid
      });
      for (const recipientUserId of recipientUserIds) {
        transaction.create(
          organizationRef
            .collection("inbox")
            .doc(recipientUserId)
            .collection("items")
            .doc(`assistance-${input.idempotencyKey}`),
          {
            type: "parent_assistance",
            title: "Classroom assistance requested",
            body: "Please open Griggs Kids for details.",
            requestId: input.idempotencyKey,
            serviceInstanceId: input.serviceInstanceId,
            status: "unread",
            createdAt: now,
            updatedAt: now
          }
        );
      }
      transaction.create(
        organizationRef.collection("auditLogs").doc(`assistance-create-${input.idempotencyKey}`),
        {
          organizationId: input.organizationId,
          category: "parent_assistance",
          action: "request_created",
          actorId: uid,
          targetType: "parent_assistance_request",
          targetId: input.idempotencyKey,
          childId: input.childId,
          classroomId: input.classroomId,
          assistanceCategory: input.category,
          recipientCount: recipientUserIds.length,
          notificationStatus,
          createdAt: now
        }
      );

      return {
        requestId: input.idempotencyKey,
        status: "open" as const,
        revision: 1,
        recipientCount: recipientUserIds.length,
        notificationStatus,
        alreadySubmitted: false
      };
    });
  }
);

export const updateParentAssistanceRequest = onCall(
  {
    enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
    consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
  },
  async (request) => {
    requireVerifiedRequest(request);
    const parsed = UpdateParentAssistanceRequestInputSchema.safeParse(request.data);
    if (!parsed.success) {
      throw new HttpsError(
        "invalid-argument",
        "Parent assistance update is invalid.",
        parsed.error.flatten()
      );
    }

    const input = parsed.data;
    const uid = request.auth!.uid;
    const db = getFirestore();
    const organizationRef = db.collection("organizations").doc(input.organizationId);
    const assistanceRef = organizationRef.collection("parentAssistanceRequests").doc(input.requestId);
    const operationRef = organizationRef
      .collection("parentAssistanceOperations")
      .doc(input.idempotencyKey);
    const command = "update_parent_assistance_request";
    const operationHash = requestHash(uid, command, input);

    return db.runTransaction(async (transaction) => {
      const permission = input.action === "acknowledge" ? "assistance.acknowledge" : "assistance.manage";
      const membership = await requireActiveMembership(
        transaction,
        organizationRef.collection("members").doc(uid),
        permission
      );
      const [existingOperation, assistanceSnapshot] = await Promise.all([
        transaction.get(operationRef),
        transaction.get(assistanceRef)
      ]);
      if (existingOperation.exists) {
        assertIdempotentReplay(existingOperation, { actorId: uid, command, requestHash: operationHash });
        if (
          existingOperation.get("requestId") !== input.requestId ||
          existingOperation.get("action") !== input.action
        ) {
          throw new HttpsError(
            "already-exists",
            "This idempotency key was already used for another assistance update."
          );
        }
        return {
          ...(existingOperation.get("result") as {
            requestId: string;
            status: ParentAssistanceStatus;
            revision: number;
          }),
          alreadyCompleted: true
        };
      }
      if (!assistanceSnapshot.exists) {
        throw new HttpsError("not-found", "The parent assistance request was not found.");
      }
      const assistanceResult = ParentAssistanceRequestSchema.safeParse(assistanceSnapshot.data());
      if (!assistanceResult.success) {
        throw new HttpsError("internal", "Parent assistance data failed integrity validation.");
      }
      const assistance = assistanceResult.data;
      if (assistance.organizationId !== input.organizationId) {
        throw new HttpsError("permission-denied", "Organization scope is invalid.");
      }

      if (input.action === "acknowledge") {
        const accessSnapshot = await transaction.get(
          organizationRef
            .collection("children")
            .doc(assistance.childId)
            .collection("access")
            .doc(uid)
        );
        if (
          !assistance.recipientUserIds.includes(uid) ||
          !accessSnapshot.exists ||
          !isActiveAt(accessSnapshot.data()!, Date.now()) ||
          (accessSnapshot.get("recordViewAllowed") !== true &&
            accessSnapshot.get("emergencyContactAllowed") !== true)
        ) {
          throw new HttpsError(
            "permission-denied",
            "You are not an authorized recipient for this request."
          );
        }
      } else if (!isAssignedClassroomOperator(membership, assistance.classroomId)) {
        throw new HttpsError("permission-denied", "This classroom is not assigned to you.");
      }

      if (assistance.status === "resolved") {
        if (input.action === "resolve") {
          return {
            requestId: input.requestId,
            status: assistance.status,
            revision: assistance.revision,
            alreadyCompleted: true
          };
        }
        throw new HttpsError("failed-precondition", "This request is already resolved.");
      }
      if (input.action === "acknowledge" && assistance.acknowledgedAt !== null) {
        return {
          requestId: input.requestId,
          status: assistance.status,
          revision: assistance.revision,
          alreadyCompleted: true
        };
      }
      if (assistance.revision !== input.expectedRevision) {
        throw new HttpsError(
          "aborted",
          "The assistance request changed. Refresh it before continuing."
        );
      }

      const now = FieldValue.serverTimestamp();
      const revision = assistance.revision + 1;
      let status: ParentAssistanceStatus = assistance.status;
      const update: Record<string, unknown> = {
        revision,
        updatedAt: now,
        updatedBy: uid
      };
      if (input.action === "acknowledge") {
        status = assistance.status === "escalated" ? "escalated" : "acknowledged";
        update.status = status;
        update.acknowledgedBy = uid;
        update.acknowledgedAt = now;
      } else if (input.action === "escalate") {
        status = "escalated";
        update.status = status;
        update.escalationLevel = assistance.escalationLevel + 1;
        update.escalatedBy = uid;
        update.escalatedAt = now;
        update.escalationReason = input.reason;
      } else {
        status = "resolved";
        update.status = status;
        update.resolvedBy = uid;
        update.resolvedAt = now;
        update.resolutionNote = input.reason;
      }

      transaction.update(assistanceRef, update);
      for (const recipientUserId of assistance.recipientUserIds) {
        transaction.set(
          organizationRef
            .collection("inbox")
            .doc(recipientUserId)
            .collection("items")
            .doc(`assistance-${input.requestId}`),
          {
            status:
              input.action === "acknowledge"
                ? "acknowledged"
                : input.action === "resolve"
                  ? "resolved"
                  : "escalated",
            updatedAt: now
          },
          { merge: true }
        );
      }
      const result = { requestId: input.requestId, status, revision };
      transaction.create(operationRef, {
        command,
        requestHash: operationHash,
        organizationId: input.organizationId,
        requestId: input.requestId,
        action: input.action,
        actorId: uid,
        result,
        createdAt: now
      });
      transaction.create(
        organizationRef.collection("auditLogs").doc(`assistance-${input.action}-${input.idempotencyKey}`),
        {
          organizationId: input.organizationId,
          category: "parent_assistance",
          action: `request_${input.action}`,
          actorId: uid,
          targetType: "parent_assistance_request",
          targetId: input.requestId,
          fromStatus: assistance.status,
          toStatus: status,
          revision,
          reason: "reason" in input ? input.reason : null,
          createdAt: now
        }
      );

      return { ...result, alreadyCompleted: false };
    });
  }
);

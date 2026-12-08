import {
  CreateIncidentInputSchema,
  IncidentRecordSchema,
  MembershipSchema,
  UpdateIncidentInputSchema,
  type IncidentStatus,
  type Membership,
  type ParentNotificationStatus
} from "@griggs-kids/domain";
import {
  FieldValue,
  getFirestore,
  Timestamp,
  type DocumentData,
  type DocumentReference,
  type QuerySnapshot,
  type Transaction
} from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireActiveMembership, requireVerifiedRequest } from "../core/authz.js";
import { assertIdempotentReplay, requestHash } from "../core/idempotency.js";

const notificationRequiredCategories = new Set([
  "injury",
  "illness",
  "medical",
  "safety",
  "custody_pickup"
]);

function isAssignedClassroomReporter(membership: Membership, classroomId: string): boolean {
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

function isActiveAt(data: DocumentData, nowMillis: number): boolean {
  const effectiveAt = data.effectiveAt as Timestamp | null | undefined;
  const expiresAt = data.expiresAt as Timestamp | null | undefined;
  return (
    data.status === "active" &&
    (!(effectiveAt instanceof Timestamp) || effectiveAt.toMillis() <= nowMillis) &&
    (!(expiresAt instanceof Timestamp) || expiresAt.toMillis() > nowMillis)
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
  const memberships = await Promise.all(
    candidateAccess.map((snapshot) =>
      transaction.get(organizationRef.collection("members").doc(snapshot.id))
    )
  );
  return candidateAccess.flatMap((access, index) => {
    const result = MembershipSchema.safeParse(memberships[index]?.data());
    return result.success && result.data.status === "active" ? [access.id] : [];
  });
}

function existingCreateResult(snapshot: DocumentData, incidentId: string) {
  return {
    incidentId,
    status: snapshot.status as IncidentStatus,
    revision: snapshot.revision as number,
    parentNotificationStatus: snapshot.parentNotificationStatus as ParentNotificationStatus,
    alreadySubmitted: true
  };
}

export const createIncident = onCall(
  {
    enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
    consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
  },
  async (request) => {
    requireVerifiedRequest(request);
    const parsed = CreateIncidentInputSchema.safeParse(request.data);
    if (!parsed.success) {
      throw new HttpsError("invalid-argument", "Incident details are invalid.", parsed.error.flatten());
    }

    const input = parsed.data;
    const uid = request.auth!.uid;
    const occurredAtDate = new Date(input.occurredAt);
    if (occurredAtDate.getTime() > Date.now() + 5 * 60_000) {
      throw new HttpsError("invalid-argument", "Incident time cannot be in the future.");
    }

    const db = getFirestore();
    const organizationRef = db.collection("organizations").doc(input.organizationId);
    const incidentRef = organizationRef.collection("incidents").doc(input.idempotencyKey);
    const serviceRef = organizationRef.collection("serviceInstances").doc(input.serviceInstanceId);
    const classroomRef = organizationRef.collection("classrooms").doc(input.classroomId);
    const command = "create_incident";
    const operationHash = requestHash(uid, command, input);

    return db.runTransaction(async (transaction) => {
      const membership = await requireActiveMembership(
        transaction,
        organizationRef.collection("members").doc(uid),
        "incidents.create"
      );
      const existing = await transaction.get(incidentRef);
      if (existing.exists) {
        if (existing.get("command") !== command || existing.get("requestHash") !== operationHash || existing.get("actorId") !== uid) {
          throw new HttpsError("already-exists", "This idempotency key was already used for another incident.");
        }
        if (
          existing.get("serviceInstanceId") !== input.serviceInstanceId ||
          existing.get("classroomId") !== input.classroomId ||
          (existing.get("childId") ?? null) !== input.childId ||
          existing.get("occurredAtInput") !== input.occurredAt ||
          existing.get("category") !== input.category ||
          existing.get("severity") !== input.severity ||
          existing.get("description") !== input.description ||
          existing.get("actionsTaken") !== input.actionsTaken ||
          (existing.get("followUpRequired") ?? null) !== input.followUpRequired ||
          existing.get("parentNotificationRequired") !==
            (input.childId !== null &&
              (input.parentNotificationRecommended ||
                notificationRequiredCategories.has(input.category)))
        ) {
          throw new HttpsError(
            "already-exists",
            "This idempotency key was already used for another incident."
          );
        }
        return existingCreateResult(existing.data()!, existing.id);
      }

      const [service, classroom] = await Promise.all([
        transaction.get(serviceRef),
        transaction.get(classroomRef)
      ]);
      if (!service.exists || service.get("status") === "cancelled") {
        throw new HttpsError("failed-precondition", "The selected service is unavailable.");
      }
      if (!classroom.exists || classroom.get("status") !== "active") {
        throw new HttpsError("failed-precondition", "The selected classroom is unavailable.");
      }
      if (!isAssignedClassroomReporter(membership, input.classroomId)) {
        throw new HttpsError("permission-denied", "This classroom is not assigned to you.");
      }

      let childDisplayNameSnapshot: string | null = null;
      if (input.childId !== null) {
        const childRef = organizationRef.collection("children").doc(input.childId);
        const attendanceRef = serviceRef.collection("attendance").doc(input.childId);
        const [child, attendance] = await Promise.all([
          transaction.get(childRef),
          transaction.get(attendanceRef)
        ]);
        if (!child.exists || child.get("status") === "archived") {
          throw new HttpsError("not-found", "The selected child is unavailable.");
        }
        if (
          !attendance.exists ||
          attendance.get("classroomId") !== input.classroomId ||
          (!(attendance.get("presentAt") instanceof Timestamp) &&
            !["present", "pickup_requested"].includes(attendance.get("state")))
        ) {
          throw new HttpsError(
            "failed-precondition",
            "A child incident requires authoritative physical attendance in this classroom."
          );
        }
        childDisplayNameSnapshot =
          String(child.get("preferredName") ?? child.get("legalName") ?? "Child").trim() || "Child";
      }

      const now = FieldValue.serverTimestamp();
      const parentNotificationRequired =
        input.childId !== null &&
        (input.parentNotificationRecommended || notificationRequiredCategories.has(input.category));
      const parentNotificationStatus: ParentNotificationStatus =
        input.childId === null
          ? "not_required"
          : parentNotificationRequired
            ? "pending"
            : "pending_decision";
      const classroomNameSnapshot =
        String(classroom.get("name") ?? input.classroomId).trim() || input.classroomId;

      transaction.create(incidentRef, {
        command,
        requestHash: operationHash,
        actorId: uid,
        organizationId: input.organizationId,
        serviceInstanceId: input.serviceInstanceId,
        classroomId: input.classroomId,
        classroomNameSnapshot,
        childId: input.childId,
        childDisplayNameSnapshot,
        occurredAt: Timestamp.fromDate(occurredAtDate),
        occurredAtInput: input.occurredAt,
        category: input.category,
        severity: input.severity,
        description: input.description,
        actionsTaken: input.actionsTaken,
        followUpRequired: input.followUpRequired,
        status: "submitted",
        revision: 1,
        reportedBy: uid,
        reportedAt: now,
        reviewedBy: null,
        reviewedAt: null,
        reviewNote: null,
        parentNotificationRequired,
        parentNotificationStatus,
        parentNotificationMethod: input.childId === null ? "not_required" : null,
        parentNotificationBy: input.childId === null ? uid : null,
        parentNotificationAt: input.childId === null ? now : null,
        parentNotificationNote: input.childId === null ? "Classroom-only incident." : null,
        resolution: null,
        resolvedBy: null,
        resolvedAt: null,
        updatedBy: uid,
        updatedAt: now
      });
      transaction.create(
        organizationRef.collection("auditLogs").doc(`incident-create-${input.idempotencyKey}`),
        {
          organizationId: input.organizationId,
          category: "incident",
          action: "incident_submitted",
          actorId: uid,
          targetType: "incident",
          targetId: input.idempotencyKey,
          childId: input.childId,
          classroomId: input.classroomId,
          incidentCategory: input.category,
          severity: input.severity,
          parentNotificationRequired,
          createdAt: now
        }
      );

      return {
        incidentId: input.idempotencyKey,
        status: "submitted" as const,
        revision: 1,
        parentNotificationStatus,
        alreadySubmitted: false
      };
    });
  }
);

export const updateIncident = onCall(
  {
    enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
    consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
  },
  async (request) => {
    requireVerifiedRequest(request);
    const parsed = UpdateIncidentInputSchema.safeParse(request.data);
    if (!parsed.success) {
      throw new HttpsError("invalid-argument", "Incident update is invalid.", parsed.error.flatten());
    }

    const input = parsed.data;
    const uid = request.auth!.uid;
    const db = getFirestore();
    const organizationRef = db.collection("organizations").doc(input.organizationId);
    const incidentRef = organizationRef.collection("incidents").doc(input.incidentId);
    const operationRef = organizationRef.collection("incidentOperations").doc(input.idempotencyKey);
    const command = "update_incident";
    const operationHash = requestHash(uid, command, input);

    return db.runTransaction(async (transaction) => {
      await requireActiveMembership(
        transaction,
        organizationRef.collection("members").doc(uid),
        "incidents.manage"
      );
      const [operation, incidentSnapshot] = await Promise.all([
        transaction.get(operationRef),
        transaction.get(incidentRef)
      ]);
      if (operation.exists) {
        assertIdempotentReplay(operation, { actorId: uid, command, requestHash: operationHash });
        if (
          operation.get("incidentId") !== input.incidentId ||
          operation.get("action") !== input.action
        ) {
          throw new HttpsError(
            "already-exists",
            "This idempotency key was already used for another incident update."
          );
        }
        return { ...(operation.get("result") as object), alreadyCompleted: true };
      }
      if (!incidentSnapshot.exists) {
        throw new HttpsError("not-found", "The incident was not found.");
      }
      const incidentResult = IncidentRecordSchema.safeParse(incidentSnapshot.data());
      if (!incidentResult.success) {
        throw new HttpsError("internal", "Incident data failed integrity validation.");
      }
      const incident = incidentResult.data;
      if (incident.organizationId !== input.organizationId) {
        throw new HttpsError("permission-denied", "Organization scope is invalid.");
      }
      if (incident.status === "resolved") {
        throw new HttpsError("failed-precondition", "Resolved incidents cannot be changed.");
      }
      if (incident.revision !== input.expectedRevision) {
        throw new HttpsError("aborted", "The incident changed. Refresh it before continuing.");
      }

      let guardianRecipients: string[] = [];
      if (input.action === "record_parent_notification" && input.method === "in_app") {
        if (incident.childId === null) {
          throw new HttpsError(
            "failed-precondition",
            "A classroom-only incident has no child guardians to notify."
          );
        }
        const access = await transaction.get(
          organizationRef.collection("children").doc(incident.childId).collection("access")
        );
        guardianRecipients = await activeGuardianRecipients(transaction, organizationRef, access);
      }

      const now = FieldValue.serverTimestamp();
      const revision = incident.revision + 1;
      let status: IncidentStatus = incident.status;
      let parentNotificationStatus = incident.parentNotificationStatus;
      const update: Record<string, unknown> = { revision, updatedBy: uid, updatedAt: now };

      if (input.action === "start_review") {
        if (incident.reviewedAt !== null) {
          throw new HttpsError("failed-precondition", "Administrative review already started.");
        }
        status = "under_review";
        update.status = status;
        update.reviewedBy = uid;
        update.reviewedAt = now;
        update.reviewNote = input.note;
      } else if (input.action === "amend") {
        if (incident.reviewedAt === null) {
          throw new HttpsError("failed-precondition", "Start administrative review before amending.");
        }
        Object.assign(update, input.changes);
        if (input.changes.followUpRequired !== undefined) {
          status = input.changes.followUpRequired === null ? "under_review" : "follow_up";
          update.status = status;
        }
        const previousValues = Object.fromEntries(
          Object.keys(input.changes).map((field) => [
            field,
            incident[field as keyof typeof incident] ?? null
          ])
        );
        transaction.create(incidentRef.collection("amendments").doc(input.idempotencyKey), {
          organizationId: input.organizationId,
          incidentId: input.incidentId,
          revision,
          reason: input.reason,
          previousValues,
          changes: input.changes,
          amendedBy: uid,
          amendedAt: now
        });
      } else if (input.action === "record_parent_notification") {
        parentNotificationStatus =
          input.method === "not_required"
            ? "not_required"
            : input.method === "in_app" && guardianRecipients.length === 0
              ? "no_authorized_recipient"
              : "notified";
        update.parentNotificationStatus = parentNotificationStatus;
        update.parentNotificationMethod = input.method;
        update.parentNotificationBy = uid;
        update.parentNotificationAt = now;
        update.parentNotificationNote = input.note;
        for (const recipientId of guardianRecipients) {
          transaction.set(
            organizationRef
              .collection("inbox")
              .doc(recipientId)
              .collection("items")
              .doc(`incident-${input.incidentId}`),
            {
              type: "incident_parent_notice",
              title: "Ministry follow-up available",
              body: "Please open Griggs Kids or contact ministry staff.",
              incidentReference: input.incidentId,
              status: "unread",
              createdAt: now,
              updatedAt: now
            },
            { merge: true }
          );
        }
      } else {
        if (incident.reviewedAt === null) {
          throw new HttpsError("failed-precondition", "Administrative review is required first.");
        }
        if (!["notified", "not_required"].includes(incident.parentNotificationStatus)) {
          throw new HttpsError(
            "failed-precondition",
            "Resolve the parent-notification decision before closing the incident."
          );
        }
        status = "resolved";
        update.status = status;
        update.resolution = input.resolution;
        update.resolvedBy = uid;
        update.resolvedAt = now;
      }

      transaction.update(incidentRef, update);
      const result = {
        incidentId: input.incidentId,
        status,
        revision,
        parentNotificationStatus
      };
      transaction.create(operationRef, {
        command,
        requestHash: operationHash,
        organizationId: input.organizationId,
        incidentId: input.incidentId,
        action: input.action,
        actorId: uid,
        result,
        createdAt: now
      });
      transaction.create(
        organizationRef.collection("auditLogs").doc(`incident-${input.action}-${input.idempotencyKey}`),
        {
          organizationId: input.organizationId,
          category: "incident",
          action: `incident_${input.action}`,
          actorId: uid,
          targetType: "incident",
          targetId: input.incidentId,
          fromStatus: incident.status,
          toStatus: status,
          revision,
          parentNotificationStatus,
          notificationMethod:
            input.action === "record_parent_notification" ? input.method : null,
          notificationRecipientCount:
            input.action === "record_parent_notification" ? guardianRecipients.length : null,
          reason:
            input.action === "amend"
              ? input.reason
              : input.action === "start_review"
                ? input.note
                : input.action === "resolve"
                  ? input.resolution
                  : input.action === "record_parent_notification"
                    ? input.note
                    : null,
          createdAt: now
        }
      );

      return { ...result, alreadyCompleted: false };
    });
  }
);

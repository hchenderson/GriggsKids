import { randomUUID } from "node:crypto";

import { ReviewRegistrationInputSchema } from "@griggs-kids/domain";
import {
  FieldValue,
  getFirestore,
  type DocumentReference,
  type DocumentSnapshot
} from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireActiveMembership, requireVerifiedRequest } from "../core/authz.js";
import { assertIdempotentReplay, requestHash } from "../core/idempotency.js";

type ProposedChild = {
  legalName: string;
  preferredName: string;
  dateOfBirth: string;
  grade: string | null;
};

export const reviewParentRegistration = onCall(
  {
    enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
    consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
  },
  async (request) => {
    requireVerifiedRequest(request);
    const parsed = ReviewRegistrationInputSchema.safeParse(request.data);
    if (!parsed.success) {
      throw new HttpsError(
        "invalid-argument",
        "Registration review details are invalid.",
        parsed.error.flatten()
      );
    }

    const input = parsed.data;
    const reviewerId = request.auth!.uid;
    if (reviewerId === input.applicantUserId) {
      throw new HttpsError("permission-denied", "Applicants cannot review their own request.");
    }

    const db = getFirestore();
    const organizationRef = db.collection("organizations").doc(input.organizationId);
    const operationRef = organizationRef.collection("familyOperations").doc(input.idempotencyKey);
    const command = "review_parent_registration";
    const hash = requestHash(reviewerId, command, input);
    const requestRef = organizationRef
      .collection("registrationRequests")
      .doc(input.applicantUserId);
    const membershipRef = organizationRef.collection("members").doc(input.applicantUserId);
    const auditRef = organizationRef.collection("auditLogs").doc(`registration-${randomUUID()}`);
    const inboxRef = organizationRef
      .collection("inbox")
      .doc(input.applicantUserId)
      .collection("items")
      .doc(`registration-${randomUUID()}`);
    const newHouseholdRef =
      input.decision === "approve" && input.household.kind === "create"
        ? organizationRef.collection("households").doc()
        : null;
    const createdChildRefs =
      input.decision === "approve"
        ? new Map(
            input.children
              .filter((child) => child.kind === "create")
              .map((child) => [child.proposedChildIndex, organizationRef.collection("children").doc()])
          )
        : new Map();

    return db.runTransaction(async (transaction) => {
      await requireActiveMembership(
        transaction,
        organizationRef.collection("members").doc(reviewerId),
        "registration.review"
      );

      const existingOperation = await transaction.get(operationRef);
      if (existingOperation.exists) {
        assertIdempotentReplay(existingOperation, { actorId: reviewerId, command, requestHash: hash });
        const priorResult = existingOperation.get("result") as { status: "approved" | "rejected"; alreadyReviewed: boolean; householdId?: string };
        return { ...priorResult, alreadyReviewed: true };
      }

      const [organizationSnapshot, registrationSnapshot, existingMembership] = await Promise.all([
        transaction.get(organizationRef),
        transaction.get(requestRef),
        transaction.get(membershipRef)
      ]);

      if (!organizationSnapshot.exists || organizationSnapshot.get("status") !== "active") {
        throw new HttpsError("failed-precondition", "The organization is not active.");
      }
      if (!registrationSnapshot.exists) {
        throw new HttpsError("not-found", "The registration request was not found.");
      }
      if (!["submitted", "under_review"].includes(registrationSnapshot.get("status"))) {
        const priorDecision = registrationSnapshot.get("status");
        if (
          (priorDecision === "rejected" && input.decision === "reject") ||
          (priorDecision === "approved" && input.decision === "approve")
        ) {
          return { status: priorDecision, alreadyReviewed: true };
        }
        throw new HttpsError("failed-precondition", "The registration request was already decided.");
      }
      if (existingMembership.exists && existingMembership.get("status") === "active") {
        throw new HttpsError("already-exists", "The applicant already has active membership.");
      }

      const now = FieldValue.serverTimestamp();
      if (input.decision === "reject") {
        transaction.update(requestRef, {
          status: "rejected",
          updatedAt: now,
          decision: {
            outcome: "rejected",
            reason: input.reason,
            reviewedBy: reviewerId,
            reviewedAt: now
          }
        });
        transaction.create(inboxRef, {
          organizationId: input.organizationId,
          type: "registration_decision",
          title: "Registration update",
          body: "Your registration request has been reviewed. Open Griggs Kids for details.",
          status: "unread",
          sensitive: false,
          createdAt: now
        });
        const result = { status: "rejected" as const, alreadyReviewed: false };
        transaction.create(operationRef, { organizationId: input.organizationId, command, actorId: reviewerId, requestHash: hash, result, createdAt: now });
        transaction.create(auditRef, {
          organizationId: input.organizationId,
          category: "registration",
          action: "registration_rejected",
          actorId: reviewerId,
          targetType: "registration_request",
          targetId: input.applicantUserId,
          reason: input.reason,
          createdAt: now
        });
        return result;
      }

      const proposedChildren = registrationSnapshot.get("proposedChildren") as
        | ProposedChild[]
        | undefined;
      if (!proposedChildren || proposedChildren.length === 0) {
        throw new HttpsError("failed-precondition", "The registration has no proposed children.");
      }

      const proposedIndexes = input.children.map((child) => child.proposedChildIndex);
      if (
        new Set(proposedIndexes).size !== proposedIndexes.length ||
        proposedIndexes.some((index) => index >= proposedChildren.length) ||
        proposedIndexes.length !== proposedChildren.length
      ) {
        throw new HttpsError(
          "invalid-argument",
          "Every proposed child must be resolved exactly once."
        );
      }

      const householdRef =
        input.household.kind === "create"
          ? newHouseholdRef!
          : organizationRef.collection("households").doc(input.household.householdId);
      const existingChildSnapshots = new Map<string, boolean>();
      if (input.household.kind === "existing") {
        const householdSnapshot = await transaction.get(householdRef);
        if (!householdSnapshot.exists) {
          throw new HttpsError("not-found", "The selected household was not found.");
        }
      }
      for (const resolution of input.children) {
        if (resolution.kind !== "link_existing") {
          continue;
        }
        const childRef = organizationRef.collection("children").doc(resolution.childId);
        const childSnapshot = await transaction.get(childRef);
        existingChildSnapshots.set(resolution.childId, childSnapshot.exists);
      }

      const linkedChildIds = input.children
        .filter((resolution) => resolution.kind === "link_existing")
        .map((resolution) => resolution.childId);
      if (new Set(linkedChildIds).size !== linkedChildIds.length) {
        throw new HttpsError("invalid-argument", "A child cannot be linked more than once.");
      }
      if ([...existingChildSnapshots.values()].some((exists) => !exists)) {
        throw new HttpsError("not-found", "A selected child record was not found.");
      }

      const householdAccessRef = householdRef
        .collection("access")
        .doc(input.applicantUserId);
      const resolvedChildren = input.children.map((resolution) => ({
        resolution,
        childRef: (resolution.kind === "create"
          ? createdChildRefs.get(resolution.proposedChildIndex)!
          : organizationRef.collection("children").doc(resolution.childId)) as DocumentReference
      }));
      const householdAccessSnapshot = await transaction.get(householdAccessRef);
      const childAccessSnapshots: DocumentSnapshot[] = [];
      for (const { childRef } of resolvedChildren) {
        childAccessSnapshots.push(
          await transaction.get(childRef.collection("access").doc(input.applicantUserId))
        );
      }
      const householdPermissionVersion =
        (householdAccessSnapshot.exists
          ? Number(householdAccessSnapshot.get("permissionVersion")) || 0
          : 0) + 1;

      if (input.household.kind === "create") {
        transaction.create(householdRef, {
          organizationId: input.organizationId,
          displayName: input.household.displayName,
          status: "active",
          createdAt: now,
          createdBy: reviewerId,
          updatedAt: now
        });
      }

      transaction.set(
        householdAccessRef,
        {
          organizationId: input.organizationId,
          userId: input.applicantUserId,
          status: "active",
          recordViewAllowed: true,
          manageHouseholdAllowed: true,
          permissionVersion: householdPermissionVersion,
          approvedBy: reviewerId,
          approvedAt: now
        },
        { merge: true }
      );

      for (const [index, { resolution, childRef }] of resolvedChildren.entries()) {
        const proposed = proposedChildren[resolution.proposedChildIndex];
        if (!proposed) {
          throw new HttpsError("invalid-argument", "A proposed child resolution is invalid.");
        }

        if (resolution.kind === "create") {
          transaction.create(childRef, {
            organizationId: input.organizationId,
            legalName: proposed.legalName,
            preferredName: proposed.preferredName,
            dateOfBirth: proposed.dateOfBirth,
            grade: proposed.grade,
            householdIds: [householdRef.id],
            status: "active",
            firstAttendanceAt: null,
            createdAt: now,
            createdBy: reviewerId,
            updatedAt: now
          });
        } else {
          transaction.update(childRef, {
            householdIds: FieldValue.arrayUnion(householdRef.id),
            updatedAt: now,
            updatedBy: reviewerId
          });
        }

        transaction.set(
          childRef.collection("access").doc(input.applicantUserId),
          {
            organizationId: input.organizationId,
            userId: input.applicantUserId,
            childId: childRef.id,
            householdId: householdRef.id,
            ...resolution.access,
            status: "active",
            effectiveAt: now,
            expiresAt: null,
            permissionVersion:
              (childAccessSnapshots[index]?.exists
                ? Number(childAccessSnapshots[index]?.get("permissionVersion")) || 0
                : 0) + 1,
            approvedBy: reviewerId,
            approvedAt: now
          },
          { merge: true }
        );
        transaction.set(
          householdRef.collection("children").doc(childRef.id),
          {
            organizationId: input.organizationId,
            childId: childRef.id,
            status: "active",
            linkedAt: now,
            linkedBy: reviewerId
          },
          { merge: true }
        );
      }

      transaction.set(membershipRef, {
        organizationId: input.organizationId,
        userId: input.applicantUserId,
        roles: ["parent"],
        additionalPermissions: [],
        status: "active",
        permissionVersion:
          (existingMembership.exists
            ? Number(existingMembership.get("permissionVersion")) || 0
            : 0) + 1,
        assignedClassroomIds: [],
        approvedAt: now,
        approvedBy: reviewerId
      });
      transaction.update(requestRef, {
        status: "approved",
        updatedAt: now,
        decision: {
          outcome: "approved",
          reason: input.reason,
          reviewedBy: reviewerId,
          reviewedAt: now,
          householdId: householdRef.id
        }
      });
      transaction.create(inboxRef, {
        organizationId: input.organizationId,
        type: "registration_decision",
        title: "Welcome",
        body: "Your registration has been approved. You can now open your family account.",
        status: "unread",
        sensitive: false,
        createdAt: now
      });
      const result = {
        status: "approved" as const,
        alreadyReviewed: false,
        householdId: householdRef.id
      };
      transaction.create(operationRef, { organizationId: input.organizationId, command, actorId: reviewerId, requestHash: hash, result, createdAt: now });
      transaction.create(auditRef, {
        organizationId: input.organizationId,
        category: "registration",
        action: "registration_approved",
        actorId: reviewerId,
        targetType: "registration_request",
        targetId: input.applicantUserId,
        householdId: householdRef.id,
        childCount: input.children.length,
        reason: input.reason,
        createdAt: now
      });

      return result;
    });
  }
);

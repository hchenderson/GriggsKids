import {
  CreateTemporaryCaregiverInputSchema,
  RevokeTemporaryCaregiverInputSchema,
  SaveChildProfileInputSchema,
  SaveHouseholdInputSchema,
  ReviewFamilyChangeRequestInputSchema,
  SubmitFamilyChangeRequestInputSchema,
  UpdateChildAccessGrantInputSchema
} from "@griggs-kids/domain";
import { FieldValue, getFirestore, Timestamp, type DocumentReference, type Transaction } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { isCurrentAccess } from "../core/current-access.js";

import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";
import { assertIdempotentReplay, requestHash } from "../core/idempotency.js";

const callableOptions = {
  enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
  consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
};

function parseDate(value: string | null): Timestamp | null {
  return value ? Timestamp.fromDate(new Date(value)) : null;
}

function requireRevision(actual: number, expected: number | undefined): void {
  if (expected !== undefined && expected !== actual) {
    throw new HttpsError("aborted", "This record changed. Refresh it before saving again.");
  }
}

async function requireFamilyAdmin(transaction: Transaction, organizationRef: DocumentReference, uid: string, enforceFeature = true) {
  await requireActiveMembership(transaction, organizationRef.collection("members").doc(uid), "families.manage");
  if (enforceFeature) await requireFeatureEnabled(transaction, organizationRef, "families");
  else {
    const organization = await transaction.get(organizationRef);
    if (organization.get("status") !== "active") throw new HttpsError("failed-precondition", "This organization is not active.");
  }
}

export const saveHousehold = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = SaveHouseholdInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Household details are invalid.");
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const householdId = input.householdId ?? `household-${input.idempotencyKey.slice(0, 12)}`;
  const householdRef = organizationRef.collection("households").doc(householdId);
  const operationRef = organizationRef.collection("familyOperations").doc(input.idempotencyKey);
  const command = "save_household";
  const hash = requestHash(request.auth!.uid, command, input);

  return db.runTransaction(async (transaction) => {
    await requireFamilyAdmin(transaction, organizationRef, request.auth!.uid);
    const operation = await transaction.get(operationRef);
    if (operation.exists) { assertIdempotentReplay(operation, { actorId: request.auth!.uid, command, requestHash: hash }); return operation.get("result") as Record<string, unknown>; }
    const existing = await transaction.get(householdRef);
    const revision = existing.exists ? Number(existing.get("revision")) || 0 : 0;
    requireRevision(revision, input.expectedRevision);
    if (input.household.status === "archived" && existing.exists) {
      const childQuery = organizationRef.collection("children").where("householdIds", "array-contains", householdId);
      const children = await transaction.get(childQuery);
      if (!children.empty && children.docs.some((child) => child.get("status") === "active")) {
        throw new HttpsError("failed-precondition", "Archive the household's active child profiles first; historical records remain preserved.");
      }
    }
    const result = { householdId, revision: revision + 1, alreadySaved: false };
    transaction.set(householdRef, {
      organizationId: input.organizationId,
      ...input.household,
      createdAt: existing.get("createdAt") ?? FieldValue.serverTimestamp(),
      createdBy: existing.get("createdBy") ?? request.auth!.uid,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: request.auth!.uid,
      revision: revision + 1
    }, { merge: true });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`household-${input.idempotencyKey}`), {
      organizationId: input.organizationId, category: "families", action: existing.exists ? "household_updated" : "household_created",
      actorId: request.auth!.uid, targetType: "household", targetId: householdId, createdAt: FieldValue.serverTimestamp()
    });
    return result;
  });
});

export const saveChildProfile = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = SaveChildProfileInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Child profile details are invalid.");
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const childId = input.childId ?? `child-${input.idempotencyKey.slice(0, 12)}`;
  const childRef = organizationRef.collection("children").doc(childId);
  const operationRef = organizationRef.collection("familyOperations").doc(input.idempotencyKey);
  const command = "save_child_profile";
  const hash = requestHash(request.auth!.uid, command, input);

  return db.runTransaction(async (transaction) => {
    await requireFamilyAdmin(transaction, organizationRef, request.auth!.uid);
    const operation = await transaction.get(operationRef);
    if (operation.exists) { assertIdempotentReplay(operation, { actorId: request.auth!.uid, command, requestHash: hash }); return operation.get("result") as Record<string, unknown>; }
    const existing = await transaction.get(childRef);
    const revision = existing.exists ? Number(existing.get("revision")) || 0 : 0;
    requireRevision(revision, input.expectedRevision);
    const householdSnapshots = await Promise.all(input.child.householdIds.map((id) => transaction.get(organizationRef.collection("households").doc(id))));
    if (householdSnapshots.some((snapshot) => !snapshot.exists || snapshot.get("status") === "archived")) {
      throw new HttpsError("failed-precondition", "Every child household must be an active organization record.");
    }
    if (input.child.activeClassroomId) {
      const classroom = await transaction.get(organizationRef.collection("classrooms").doc(input.child.activeClassroomId));
      if (!classroom.exists || classroom.get("status") !== "active") throw new HttpsError("failed-precondition", "The active classroom is unavailable.");
    }
    if (input.child.defaultClassroomId) {
      const classroom = await transaction.get(organizationRef.collection("classrooms").doc(input.child.defaultClassroomId));
      if (!classroom.exists || classroom.get("status") !== "active") throw new HttpsError("failed-precondition", "The default classroom is unavailable.");
    }
    if (input.child.status === "archived") {
      const activeAttendance = await transaction.get(
        db.collectionGroup("attendance")
          .where("organizationId", "==", input.organizationId)
          .where("state", "in", ["pre_checked_in", "checked_in", "present", "pickup_requested"])
          .limit(1)
      );
      if (!activeAttendance.empty) throw new HttpsError("failed-precondition", "Resolve every active attendance record before archiving the child profile.");
    }
    const result = { childId, revision: revision + 1, alreadySaved: false };
    transaction.set(childRef, {
      organizationId: input.organizationId,
      legalName: input.child.legalName,
      preferredName: input.child.preferredName,
      dateOfBirth: Timestamp.fromDate(new Date(input.child.dateOfBirth)),
      grade: input.child.grade,
      householdIds: input.child.householdIds,
      activeClassroomId: input.child.activeClassroomId,
      defaultClassroomId: input.child.defaultClassroomId,
      placementException: input.child.placementException,
      status: input.child.status,
      photoConsent: input.child.photoConsent,
      createdAt: existing.get("createdAt") ?? FieldValue.serverTimestamp(),
      createdBy: existing.get("createdBy") ?? request.auth!.uid,
      updatedAt: FieldValue.serverTimestamp(), updatedBy: request.auth!.uid, revision: revision + 1
    }, { merge: true });
    transaction.set(childRef.collection("private").doc("medical"), {
      organizationId: input.organizationId, allergies: input.child.allergies, medicalInformation: input.child.medicalInformation,
      emergencyResponseInformation: input.child.emergencyResponseInformation, emergencyContacts: input.child.emergencyContacts,
      updatedAt: FieldValue.serverTimestamp(), updatedBy: request.auth!.uid
    }, { merge: true });
    transaction.set(childRef.collection("private").doc("accommodations"), {
      organizationId: input.organizationId, accommodationNeeds: input.child.accommodationNeeds, communicationNeeds: input.child.communicationNeeds,
      updatedAt: FieldValue.serverTimestamp(), updatedBy: request.auth!.uid
    }, { merge: true });
    for (const householdId of input.child.householdIds) {
      transaction.set(organizationRef.collection("households").doc(householdId).collection("children").doc(childId), {
        organizationId: input.organizationId, childId, status: input.child.status, linkedAt: FieldValue.serverTimestamp(), linkedBy: request.auth!.uid
      }, { merge: true });
    }
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`child-${input.idempotencyKey}`), {
      organizationId: input.organizationId, category: "children", action: existing.exists ? "child_profile_updated" : "child_profile_created",
      actorId: request.auth!.uid, targetType: "child", targetId: childId, createdAt: FieldValue.serverTimestamp()
    });
    return result;
  });
});

export const updateChildAccessGrant = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = UpdateChildAccessGrantInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Guardian access details are invalid.");
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const childRef = organizationRef.collection("children").doc(input.childId);
  const accessRef = childRef.collection("access").doc(input.targetUserId);
  const householdAccessRef = organizationRef.collection("households").doc(input.householdId).collection("access").doc(input.targetUserId);
  const command = "update_child_access_grant";
  const hash = requestHash(request.auth!.uid, command, input);
  return db.runTransaction(async (transaction) => {
    await requireFamilyAdmin(transaction, organizationRef, request.auth!.uid, input.access.status !== "revoked");
    const operation = await transaction.get(organizationRef.collection("familyOperations").doc(input.idempotencyKey));
    if (operation.exists) { assertIdempotentReplay(operation, { actorId: request.auth!.uid, command, requestHash: hash }); return operation.get("result") as Record<string, unknown>; }
    const [child, membership, existing] = await Promise.all([
      transaction.get(childRef), transaction.get(organizationRef.collection("members").doc(input.targetUserId)), transaction.get(accessRef)
    ]);
    if (!child.exists || !(child.get("householdIds") as string[] | undefined)?.includes(input.householdId)) throw new HttpsError("not-found", "The child-household association was not found.");
    if (!membership.exists || membership.get("status") !== "active") throw new HttpsError("failed-precondition", "The intended account is not an active organization member.");
    const version = Number(existing.get("permissionVersion")) || 0;
    requireRevision(version, input.expectedPermissionVersion);
    const nextVersion = version + 1;
    const result = { childId: input.childId, targetUserId: input.targetUserId, permissionVersion: nextVersion, alreadySaved: false };
    transaction.set(accessRef, {
      organizationId: input.organizationId, userId: input.targetUserId, childId: input.childId, householdId: input.householdId,
      ...input.access, effectiveAt: parseDate(input.access.effectiveAt), expiresAt: parseDate(input.access.expiresAt), permissionVersion: nextVersion,
      updatedAt: FieldValue.serverTimestamp(), updatedBy: request.auth!.uid
    }, { merge: true });
    transaction.set(householdAccessRef, { organizationId: input.organizationId, userId: input.targetUserId, status: input.access.status, recordViewAllowed: input.access.recordViewAllowed, manageHouseholdAllowed: false, effectiveAt: parseDate(input.access.effectiveAt), expiresAt: parseDate(input.access.expiresAt), permissionVersion: nextVersion, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    transaction.create(organizationRef.collection("familyOperations").doc(input.idempotencyKey), { organizationId: input.organizationId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`guardian-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "families", action: input.access.status === "active" ? "guardian_access_granted" : "guardian_access_revoked", actorId: request.auth!.uid, targetType: "child_access", targetId: `${input.childId}/${input.targetUserId}`, createdAt: FieldValue.serverTimestamp() });
    return result;
  });
});

export const createTemporaryCaregiver = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = CreateTemporaryCaregiverInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Temporary caregiver details are invalid.");
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const authorizationRef = organizationRef.collection("temporaryCaregiverAuthorizations").doc(`caregiver-${input.idempotencyKey.slice(0, 12)}`);
  const command = "create_temporary_caregiver";
  const hash = requestHash(request.auth!.uid, command, input);
  return db.runTransaction(async (transaction) => {
    await requireFamilyAdmin(transaction, organizationRef, request.auth!.uid);
    const operationRef = organizationRef.collection("familyOperations").doc(input.idempotencyKey);
    const operation = await transaction.get(operationRef);
    if (operation.exists) { assertIdempotentReplay(operation, { actorId: request.auth!.uid, command, requestHash: hash }); return operation.get("result") as Record<string, unknown>; }
    const caregiverMembership = await transaction.get(organizationRef.collection("members").doc(input.caregiverUserId));
    if (!caregiverMembership.exists || caregiverMembership.get("status") !== "active") throw new HttpsError("failed-precondition", "The caregiver must have an active organization account.");
    const childSnapshots = await Promise.all(input.childIds.map((id) => transaction.get(organizationRef.collection("children").doc(id))));
    if (childSnapshots.some((child) => !child.exists || child.get("status") !== "active")) throw new HttpsError("not-found", "Every caregiver child must be an active profile.");
    const accessSnapshots = await Promise.all(input.childIds.map((childId) => transaction.get(organizationRef.collection("children").doc(childId).collection("access").doc(input.caregiverUserId))));
    const now = FieldValue.serverTimestamp();
    for (const existing of accessSnapshots) {
      const accessRef = existing.ref;
      const childId = accessRef.parent.parent!.id;
      transaction.set(accessRef, { organizationId: input.organizationId, userId: input.caregiverUserId, childId, relationship: "temporary_caregiver", caregiverAuthorizationId: authorizationRef.id, legalGuardian: false, recordViewAllowed: false, sensitiveInfoAllowed: false, updateInfoAllowed: false, checkInAllowed: input.checkInAllowed, pickupAllowed: input.pickupAllowed, consentAllowed: false, emergencyContactAllowed: input.emergencyContactAllowed, status: "active", effectiveAt: parseDate(input.effectiveAt), expiresAt: parseDate(input.expiresAt), permissionVersion: (Number(existing.get("permissionVersion")) || 0) + 1, approvedBy: request.auth!.uid, approvedAt: now }, { merge: true });
    }
    const result = { authorizationId: authorizationRef.id, status: "active", alreadyCreated: false };
    transaction.create(authorizationRef, { organizationId: input.organizationId, caregiverUserId: input.caregiverUserId, childIds: input.childIds, relationship: input.relationship, serviceInstanceIds: input.serviceInstanceIds, effectiveAt: parseDate(input.effectiveAt), expiresAt: parseDate(input.expiresAt), status: "active", createdBy: request.auth!.uid, createdAt: now });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: now });
    transaction.create(organizationRef.collection("auditLogs").doc(`caregiver-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "families", action: "temporary_caregiver_created", actorId: request.auth!.uid, targetType: "temporary_caregiver", targetId: authorizationRef.id, createdAt: now });
    return result;
  });
});

export const revokeTemporaryCaregiver = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = RevokeTemporaryCaregiverInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Caregiver revocation details are invalid.");
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const command = "revoke_temporary_caregiver";
  const hash = requestHash(request.auth!.uid, command, input);
  return db.runTransaction(async (transaction) => {
    await requireFamilyAdmin(transaction, organizationRef, request.auth!.uid, false);
    const operationRef = organizationRef.collection("familyOperations").doc(input.idempotencyKey);
    const operation = await transaction.get(operationRef);
    if (operation.exists) { assertIdempotentReplay(operation, { actorId: request.auth!.uid, command, requestHash: hash }); return operation.get("result") as Record<string, unknown>; }
    const authorizationRef = organizationRef.collection("temporaryCaregiverAuthorizations").doc(input.authorizationId);
    const authorization = await transaction.get(authorizationRef);
    if (!authorization.exists) throw new HttpsError("not-found", "The caregiver authorization was not found.");
    const caregiverUserId = String(authorization.get("caregiverUserId"));
    const childIds = (authorization.get("childIds") as string[] | undefined) ?? [];
    const accesses = await Promise.all(childIds.map((childId) => transaction.get(organizationRef.collection("children").doc(childId).collection("access").doc(caregiverUserId))));
    for (const access of accesses) {
      const accessRef = access.ref;
      if (access.exists && access.get("caregiverAuthorizationId") === input.authorizationId) transaction.update(accessRef, { status: "revoked", permissionVersion: (Number(access.get("permissionVersion")) || 0) + 1, revokedAt: FieldValue.serverTimestamp(), revokedBy: request.auth!.uid });
    }
    const result = { authorizationId: input.authorizationId, status: "revoked", alreadyRevoked: authorization.get("status") === "revoked" };
    transaction.update(authorizationRef, { status: "revoked", revokedAt: FieldValue.serverTimestamp(), revokedBy: request.auth!.uid, revocationReason: input.reason });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`caregiver-revoke-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "families", action: "temporary_caregiver_revoked", actorId: request.auth!.uid, targetType: "temporary_caregiver", targetId: input.authorizationId, reason: input.reason, createdAt: FieldValue.serverTimestamp() });
    return result;
  });
});

export const submitFamilyChangeRequest = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = SubmitFamilyChangeRequestInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Family change details are invalid.");
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const command = "submit_family_change_request";
  const hash = requestHash(request.auth!.uid, command, input);
  return db.runTransaction(async (transaction) => {
    const membership = await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "attendance.read");
    await requireFeatureEnabled(transaction, organizationRef, "families");
    const targetId = input.kind === "contact" ? input.householdId : input.childId;
    if (!targetId) throw new HttpsError("invalid-argument", "A specific authorized target is required.");
    const targetRef = organizationRef.collection(input.kind === "contact" ? "households" : "children").doc(targetId);
    const target = await transaction.get(targetRef);
    const grant = await transaction.get(targetRef.collection("access").doc(request.auth!.uid));
    if (!target.exists || target.get("status") !== "active" || !isCurrentAccess(grant, input.kind === "contact" ? "manageHouseholdAllowed" : "updateInfoAllowed")) {
      throw new HttpsError("permission-denied", "This account may not submit changes for that target.");
    }
    const requestRef = organizationRef.collection("familyChangeRequests").doc(input.idempotencyKey);
    const existing = await transaction.get(requestRef);
    if (existing.exists) {
      if (existing.get("requesterUserId") !== request.auth!.uid || existing.get("command") !== command || existing.get("requestHash") !== hash) {
        throw new HttpsError("already-exists", "This idempotency key was already used for another family change request.");
      }
      return { requestId: requestRef.id, status: existing.get("status") as string, alreadySubmitted: true };
    }
    transaction.create(requestRef, { organizationId: input.organizationId, command, requestHash: hash, requesterUserId: request.auth!.uid, childId: input.childId ?? null, householdId: input.householdId ?? null, kind: input.kind, targetRevision: Number(target.get("revision")) || 0, requesterPermissionVersion: Number(grant.get("permissionVersion")) || 0, reason: input.reason, proposedChanges: input.proposedChanges, status: "submitted", createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`family-change-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "families", action: "family_change_requested", actorId: request.auth!.uid, targetType: "family_change_request", targetId: requestRef.id, createdAt: FieldValue.serverTimestamp() });
    return { requestId: requestRef.id, status: "submitted", alreadySubmitted: false, requesterRoleCount: membership.roles.length };
  });
});

export const reviewFamilyChangeRequest = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = ReviewFamilyChangeRequestInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Family change review details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const requestRef = organizationRef.collection("familyChangeRequests").doc(input.requestId);
  const operationRef = organizationRef.collection("familyOperations").doc(input.idempotencyKey);
  const command = "review_family_change_request";
  const hash = requestHash(uid, command, input);
  return db.runTransaction(async (transaction) => {
    await requireFamilyAdmin(transaction, organizationRef, uid);
    const [operation, requestSnapshot] = await Promise.all([transaction.get(operationRef), transaction.get(requestRef)]);
    if (operation.exists) {
      assertIdempotentReplay(operation, { actorId: uid, command, requestHash: hash });
      return operation.get("result") as Record<string, unknown>;
    }
    if (!requestSnapshot.exists) throw new HttpsError("not-found", "The family change request was not found.");
    const familyRequest = requestSnapshot.data() ?? {};
    const status = String(familyRequest.status ?? "submitted");
    if (!["submitted", "needs_information"].includes(status)) {
      return { requestId: input.requestId, status, alreadyReviewed: true };
    }
    if (input.decision === "approve") {
      const kind = String(familyRequest.kind ?? "");
      const changes = (familyRequest.proposedChanges ?? {}) as Record<string, unknown>;
      const targetId = kind === "contact" ? familyRequest.householdId : familyRequest.childId;
      if (typeof targetId !== "string" || typeof familyRequest.targetRevision !== "number") throw new HttpsError("failed-precondition", "Resubmit this request with a current target revision.");
      const targetRef = organizationRef.collection(kind === "contact" ? "households" : "children").doc(targetId);
      const target = await transaction.get(targetRef);
      if (!target.exists || (Number(target.get("revision")) || 0) !== familyRequest.targetRevision) throw new HttpsError("aborted", "The target changed after submission. Review a new request.");
      await requireActiveMembership(transaction, organizationRef.collection("members").doc(String(familyRequest.requesterUserId)), "attendance.read");
      const grant = await transaction.get(targetRef.collection("access").doc(String(familyRequest.requesterUserId)));
      const requestedPermission = familyRequest.origin === "family_verification" ? "recordViewAllowed" : kind === "contact" ? "manageHouseholdAllowed" : "updateInfoAllowed";
      if (!isCurrentAccess(grant, requestedPermission) || (Number(grant.get("permissionVersion")) || 0) !== familyRequest.requesterPermissionVersion || (familyRequest.origin === "family_verification" && kind === "child_profile" && grant.get("legalGuardian") !== true)) throw new HttpsError("permission-denied", "The requester's target authority changed. Resubmit after review.");
      if (kind === "contact" && typeof familyRequest.householdId === "string") {
        const householdRef = organizationRef.collection("households").doc(familyRequest.householdId);
        const household = await transaction.get(householdRef);
        if (!household.exists) throw new HttpsError("not-found", "The household no longer exists.");
        const update: Record<string, unknown> = {};
        if ("primaryContact" in changes) update.primaryContact = SaveHouseholdInputSchema.shape.household.shape.primaryContact.parse(changes.primaryContact);
        if ("communicationPreferences" in changes) update.communicationPreferences = SaveHouseholdInputSchema.shape.household.shape.communicationPreferences.parse(changes.communicationPreferences);
        if (Object.keys(update).length === 0 || Object.keys(changes).some((key) => !["primaryContact", "communicationPreferences"].includes(key))) {
          throw new HttpsError("failed-precondition", "This request contains unsupported contact fields and requires a specialized administrator workflow.");
        }
        update.updatedAt = FieldValue.serverTimestamp();
        update.updatedBy = uid;
        update.revision = (Number(household.get("revision")) || 0) + 1;
        transaction.update(householdRef, update);
      } else if (kind === "child_profile" && typeof familyRequest.childId === "string") {
        const childRef = organizationRef.collection("children").doc(familyRequest.childId);
        const child = await transaction.get(childRef);
        if (!child.exists || child.get("status") !== "active") throw new HttpsError("not-found", "The child profile is not active.");
        const safeFields = ["preferredName", "grade"];
        if (Object.keys(changes).some((key) => !safeFields.includes(key)) || Object.keys(changes).length === 0) {
          throw new HttpsError("failed-precondition", "Medical, custody, guardian, and pickup changes require their specialized safeguarded workflow.");
        }
        const safeUpdate: Record<string, unknown> = {};
        if ("preferredName" in changes && (typeof changes.preferredName !== "string" || changes.preferredName.trim().length < 1 || changes.preferredName.trim().length > 120)) throw new HttpsError("invalid-argument", "The preferred name is invalid.");
        if ("grade" in changes && changes.grade !== null && (typeof changes.grade !== "string" || changes.grade.trim().length > 40)) throw new HttpsError("invalid-argument", "The grade is invalid.");
        if ("photoConsent" in changes && !["granted", "declined", "unknown"].includes(String(changes.photoConsent))) throw new HttpsError("invalid-argument", "The photography consent value is invalid.");
        for (const key of safeFields) if (key in changes) safeUpdate[key] = key === "preferredName" || key === "grade" ? (changes[key] === null ? null : String(changes[key]).trim()) : changes[key];
        transaction.update(childRef, { ...safeUpdate, updatedAt: FieldValue.serverTimestamp(), updatedBy: uid, revision: (Number(child.get("revision")) || 0) + 1 });
      } else {
        throw new HttpsError("failed-precondition", "This request requires a specialized safeguarded workflow.");
      }
    }
    const nextStatus = input.decision === "approve" ? "approved" : input.decision === "reject" ? "rejected" : "needs_information";
    const now = FieldValue.serverTimestamp();
    const result = { requestId: input.requestId, status: nextStatus, alreadyReviewed: false };
    transaction.update(requestRef, { status: nextStatus, reviewedBy: uid, reviewedAt: now, reviewReason: input.reason, updatedAt: now });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: uid, result, createdAt: now });
    transaction.create(organizationRef.collection("auditLogs").doc(`family-change-review-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "families", action: `family_change_${nextStatus}`, actorId: uid, targetType: "family_change_request", targetId: input.requestId, reason: input.reason, createdAt: now });
    return result;
  });
});

export const getFamilyContext = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const organizationId = typeof request.data?.organizationId === "string" ? request.data.organizationId : "";
  if (!organizationId) throw new HttpsError("invalid-argument", "An organization is required.");
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(organizationId);
  return db.runTransaction(async (transaction) => {
  const membership = await transaction.get(organizationRef.collection("members").doc(request.auth!.uid));
  if (!membership.exists || membership.get("status") !== "active") throw new HttpsError("permission-denied", "Active organization membership is required.");
  // Reuse the deployed organization/user/status/pickup index. Incomplete legacy
  // grants without an explicit pickup boolean fail closed until reviewed.
  const accessSnapshots = await transaction.get(db.collectionGroup("access").where("organizationId", "==", organizationId).where("userId", "==", request.auth!.uid).where("status", "==", "active").where("pickupAllowed", "in", [true, false]));
  const childAccess = accessSnapshots.docs.filter((snapshot) => snapshot.ref.parent.parent?.parent.path === `${organizationRef.path}/children` && isCurrentAccess(snapshot, "recordViewAllowed"));
  const childHouseholdIds = new Map<string, string[]>();
  const children = await Promise.all(childAccess.map(async (access) => {
    const child = await transaction.get(access.ref.parent.parent!);
    if (!child.exists || child.get("status") !== "active" || access.get("status") !== "active") return null;
    const data = child.data() ?? {};
    childHouseholdIds.set(child.id, Array.isArray(data.householdIds) ? data.householdIds.filter((id): id is string => typeof id === "string") : []);
    const privateRecords: Record<string, unknown> = {};
    if (access.get("sensitiveInfoAllowed") === true) {
      const medical = await transaction.get(child.ref.collection("private").doc("medical"));
      const accommodations = await transaction.get(child.ref.collection("private").doc("accommodations"));
      if (medical.exists) {
        const medicalData = medical.data() ?? {};
        privateRecords.medical = {
          allergies: medicalData.allergies ?? [],
          medicalInformation: medicalData.medicalInformation ?? "",
          emergencyResponseInformation: medicalData.emergencyResponseInformation ?? "",
          ...(access.get("emergencyContactAllowed") === true
            ? { emergencyContacts: medicalData.emergencyContacts ?? [] }
            : {})
        };
      }
      if (accommodations.exists) {
        const accommodationsData = accommodations.data() ?? {};
        privateRecords.accommodations = {
          accommodationNeeds: accommodationsData.accommodationNeeds ?? "",
          communicationNeeds: accommodationsData.communicationNeeds ?? ""
        };
      }
    }
    return { id: child.id, preferredName: data.preferredName, legalName: data.legalName, dateOfBirth: data.dateOfBirth instanceof Timestamp ? data.dateOfBirth.toDate().toISOString().slice(0, 10) : null, grade: data.grade ?? null, photoConsent: data.photoConsent ?? "unknown", access: { relationship: access.get("relationship"), recordViewAllowed: access.get("recordViewAllowed") === true, updateInfoAllowed: access.get("updateInfoAllowed") === true, checkInAllowed: access.get("checkInAllowed") === true, pickupAllowed: access.get("pickupAllowed") === true, sensitiveInfoAllowed: access.get("sensitiveInfoAllowed") === true, expiresAt: access.get("expiresAt") instanceof Timestamp ? access.get("expiresAt").toDate().toISOString() : null }, privateRecords };
  }));
  const householdIds = [...new Set([...childHouseholdIds.values()].flat())];
  const households = await Promise.all(householdIds.map(async (id) => {
    const householdRef = organizationRef.collection("households").doc(id);
    const grant = await transaction.get(householdRef.collection("access").doc(request.auth!.uid));
    if (!isCurrentAccess(grant, "recordViewAllowed")) return null;
    const household = await transaction.get(householdRef);
    if (!household.exists || household.get("status") !== "active") return null;
    const data = household.data() ?? {};
    return { id, displayName: data.displayName, primaryContact: data.primaryContact ?? null, emergencyContacts: data.emergencyContacts ?? [], communicationPreferences: data.communicationPreferences ?? null };
  }));
  const changeRequests = (await transaction.get(organizationRef.collection("familyChangeRequests").where("requesterUserId", "==", request.auth!.uid).limit(50))).docs.map((item) => ({ id: item.id, kind: item.get("kind"), status: item.get("status"), reason: item.get("reason"), reviewReason: item.get("reviewReason") ?? null }));
  return { children: children.filter((child): child is NonNullable<typeof child> => child !== null), households: households.filter((household): household is NonNullable<typeof household> => household !== null), changeRequests };
  });
});

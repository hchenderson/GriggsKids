import {
  CompleteFamilyVerificationInputSchema,
  GetFamilyVerificationContextInputSchema,
  SaveFamilyVerificationPolicyInputSchema,
  type FamilyVerificationSection
} from "@griggs-kids/domain";
import { FieldValue, getFirestore, Timestamp, type DocumentReference, type DocumentSnapshot, type QueryDocumentSnapshot, type Transaction } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { isCurrentAccess } from "../core/current-access.js";
import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";
import { assertIdempotentReplay, requestHash } from "../core/idempotency.js";

const callableOptions = {
  enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
  consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
};

const defaultPolicy = { enabled: true, verificationIntervalDays: 365, reminderLeadDays: 30, revision: 0 };

function asIso(value: unknown): string | null {
  return value instanceof Timestamp ? value.toDate().toISOString() : typeof value === "string" ? value : null;
}

function policyFrom(organization: DocumentSnapshot): typeof defaultPolicy {
  const value = organization.get("familyVerificationPolicy") as Record<string, unknown> | undefined;
  return {
    enabled: value?.enabled !== false,
    verificationIntervalDays: Number.isInteger(value?.verificationIntervalDays) ? Number(value?.verificationIntervalDays) : defaultPolicy.verificationIntervalDays,
    reminderLeadDays: Number.isInteger(value?.reminderLeadDays) ? Number(value?.reminderLeadDays) : defaultPolicy.reminderLeadDays,
    revision: Number.isInteger(value?.revision) ? Number(value?.revision) : defaultPolicy.revision
  };
}

function dueAt(value: unknown, intervalDays: number): Timestamp {
  if (!(value instanceof Timestamp)) return Timestamp.now();
  const base = value.toMillis();
  return Timestamp.fromMillis(base + intervalDays * 86_400_000);
}

async function requireGuardianTargets(
  transaction: Transaction,
  organizationRef: DocumentReference,
  uid: string,
  householdId: string,
  childIds: string[]
): Promise<{ household: FirebaseFirestore.DocumentSnapshot; children: FirebaseFirestore.DocumentSnapshot[]; householdPermissionVersion: number; childPermissionVersions: Map<string, number> }> {
  const membership = await requireActiveMembership(transaction, organizationRef.collection("members").doc(uid), "attendance.read");
  await requireFeatureEnabled(transaction, organizationRef, "families");
  const householdRef = organizationRef.collection("households").doc(householdId);
  const householdAccessRef = householdRef.collection("access").doc(uid);
  const [household, householdAccess] = await Promise.all([transaction.get(householdRef), transaction.get(householdAccessRef)]);
  if (!household.exists || household.get("status") !== "active" || !isCurrentAccess(householdAccess, "recordViewAllowed")) {
    throw new HttpsError("permission-denied", "This account is not authorized to verify that household.");
  }

  const children = await Promise.all(childIds.map((childId) => transaction.get(organizationRef.collection("children").doc(childId))));
  const accesses = await Promise.all(childIds.map((childId) => transaction.get(organizationRef.collection("children").doc(childId).collection("access").doc(uid))));
  const childPermissionVersions = new Map<string, number>();
  for (let index = 0; index < children.length; index += 1) {
    const child = children[index];
    const access = accesses[index];
    if (!child || !access) throw new HttpsError("failed-precondition", "The verified family targets could not be loaded.");
    const householdIds = (child.get("householdIds") as unknown[] | undefined) ?? [];
    if (!child.exists || child.get("status") !== "active" || !householdIds.includes(householdId) || !isCurrentAccess(access, "recordViewAllowed") || access.get("legalGuardian") !== true) {
      throw new HttpsError("permission-denied", "Every verified child requires a current legal-guardian record-view grant.");
    }
    childPermissionVersions.set(child.id, Number(access.get("permissionVersion")) || 0);
  }
  if (membership.status !== "active") throw new HttpsError("permission-denied", "Active organization membership is required.");
  return { household, children, householdPermissionVersion: Number(householdAccess.get("permissionVersion")) || 0, childPermissionVersions };
}

function targetStatus(lastVerifiedAt: Timestamp | null, policy: typeof defaultPolicy): "due" | "current" | "disabled" {
  if (!policy.enabled) return "disabled";
  if (!lastVerifiedAt || dueAt(lastVerifiedAt, policy.verificationIntervalDays).toMillis() <= Date.now()) return "due";
  return "current";
}

export const saveFamilyVerificationPolicy = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = SaveFamilyVerificationPolicyInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Family verification policy details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const operationRef = organizationRef.collection("familyVerificationOperations").doc(input.idempotencyKey);
  const command = "save_family_verification_policy";
  const hash = requestHash(uid, command, input);
  return db.runTransaction(async (transaction) => {
    await requireActiveMembership(transaction, organizationRef.collection("members").doc(uid), "families.manage");
    await requireFeatureEnabled(transaction, organizationRef, "families");
    const [operation, organization] = await Promise.all([transaction.get(operationRef), transaction.get(organizationRef)]);
    if (operation.exists) {
      assertIdempotentReplay(operation, { actorId: uid, command, requestHash: hash });
      return operation.get("result") as Record<string, unknown>;
    }
    const current = policyFrom(organization);
    if (input.expectedRevision !== undefined && input.expectedRevision !== current.revision) throw new HttpsError("aborted", "The family verification policy changed. Reload before saving again.");
    const revision = current.revision + 1;
    const result = { revision, verificationIntervalDays: input.verificationIntervalDays, reminderLeadDays: input.reminderLeadDays, enabled: input.enabled, alreadySaved: false };
    const now = FieldValue.serverTimestamp();
    transaction.set(organizationRef, { familyVerificationPolicy: { enabled: input.enabled, verificationIntervalDays: input.verificationIntervalDays, reminderLeadDays: input.reminderLeadDays, revision }, updatedAt: now, updatedBy: uid }, { merge: true });
    transaction.create(operationRef, { organizationId: input.organizationId, actorId: uid, command, requestHash: hash, result, createdAt: now });
    transaction.create(organizationRef.collection("auditLogs").doc(`family-verification-policy-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "families", action: "family_verification_policy_saved", actorId: uid, revision, createdAt: now });
    return result;
  });
});

export const getFamilyVerificationContext = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = GetFamilyVerificationContextInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Family verification context details are invalid.");
  const { organizationId } = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(organizationId);
  return db.runTransaction(async (transaction) => {
    const membership = await transaction.get(organizationRef.collection("members").doc(uid));
    if (!membership.exists || membership.get("status") !== "active") throw new HttpsError("permission-denied", "Active organization membership is required.");
    await requireFeatureEnabled(transaction, organizationRef, "families");
    const organization = await transaction.get(organizationRef);
    const policy = policyFrom(organization);
    const administrator = ["organization_owner", "ministry_admin"].some((role) => ((membership.get("roles") as unknown[]) ?? []).includes(role));
    const verificationSnapshots = await transaction.get(organizationRef.collection("familyVerifications").where("reviewerUserId", "==", uid).limit(100));
    const latestByTarget = new Map<string, QueryDocumentSnapshot>();
    for (const verification of verificationSnapshots.docs) {
      const verifiedAt = verification.get("verifiedAt");
      const keys = [String(verification.get("householdId") ?? ""), ...(((verification.get("childIds") as unknown[]) ?? []).map(String))].filter(Boolean);
      for (const key of keys) {
        const previous = latestByTarget.get(key);
        const previousVerifiedAt = previous?.get("verifiedAt");
        if (!previous || (verifiedAt instanceof Timestamp && (!(previousVerifiedAt instanceof Timestamp) || previousVerifiedAt.toMillis() < verifiedAt.toMillis()))) latestByTarget.set(key, verification);
      }
    }
    const childrenSnapshot = await transaction.get(organizationRef.collection("children").where("status", "==", "active").limit(200));
    const targets: Array<{ id: string; kind: "household" | "child"; label: string; dueAt: string | null; lastVerifiedAt: string | null; status: "due" | "current" | "disabled" }> = [];
    const householdIds = new Set<string>();
    for (const child of childrenSnapshot.docs) {
      const access = await transaction.get(child.ref.collection("access").doc(uid));
      if (!isCurrentAccess(access, "recordViewAllowed") || access.get("legalGuardian") !== true) continue;
      const data = child.data() ?? {};
      const last = latestByTarget.get(child.id);
      const verifiedAt = last?.get("verifiedAt") instanceof Timestamp ? last.get("verifiedAt") as Timestamp : null;
      const childHouseholds = ((data.householdIds as unknown[]) ?? []).filter((id): id is string => typeof id === "string");
      childHouseholds.forEach((id) => householdIds.add(id));
      targets.push({ id: child.id, kind: "child", label: String(data.preferredName ?? data.legalName ?? child.id), dueAt: policy.enabled ? dueAt(verifiedAt, policy.verificationIntervalDays).toDate().toISOString() : null, lastVerifiedAt: asIso(verifiedAt), status: targetStatus(verifiedAt, policy) });
    }
    for (const householdId of householdIds) {
      const household = await transaction.get(organizationRef.collection("households").doc(householdId));
      const access = await transaction.get(household.ref.collection("access").doc(uid));
      if (!household.exists || household.get("status") !== "active" || !isCurrentAccess(access, "recordViewAllowed")) continue;
      const last = latestByTarget.get(householdId);
      const verifiedAt = last?.get("verifiedAt") instanceof Timestamp ? last.get("verifiedAt") as Timestamp : null;
      targets.push({ id: householdId, kind: "household", label: String(household.get("displayName") ?? householdId), dueAt: policy.enabled ? dueAt(verifiedAt, policy.verificationIntervalDays).toDate().toISOString() : null, lastVerifiedAt: asIso(verifiedAt), status: targetStatus(verifiedAt, policy) });
    }
    const recent = administrator
      ? (await transaction.get(organizationRef.collection("familyVerifications").orderBy("verifiedAt", "desc").limit(50))).docs.map((item) => ({ id: item.id, reviewerUserId: String(item.get("reviewerUserId") ?? ""), householdId: String(item.get("householdId") ?? ""), childIds: ((item.get("childIds") as unknown[]) ?? []).map(String), reviewedSections: ((item.get("reviewedSections") as unknown[]) ?? []).map(String), verifiedAt: asIso(item.get("verifiedAt")) }))
      : [];
    return { policy, targets, recent, viewer: { administrator, userId: uid } };
  });
});

export const completeFamilyVerification = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = CompleteFamilyVerificationInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Family verification details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const operationRef = organizationRef.collection("familyVerificationOperations").doc(input.idempotencyKey);
  const command = "complete_family_verification";
  const hash = requestHash(uid, command, input);
  return db.runTransaction(async (transaction) => {
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) {
      assertIdempotentReplay(existingOperation, { actorId: uid, command, requestHash: hash });
      return existingOperation.get("result") as Record<string, unknown>;
    }
    const [organization] = await Promise.all([transaction.get(organizationRef)]);
    const authorization = await requireGuardianTargets(transaction, organizationRef, uid, input.householdId, input.childIds);
    const policy = policyFrom(organization);
    if (!policy.enabled) throw new HttpsError("failed-precondition", "Family verification is currently disabled by the organization.");
    const verificationRef = organizationRef.collection("familyVerifications").doc(`verification-${input.idempotencyKey}`);
    const now = FieldValue.serverTimestamp();
    const verificationDueAt = Timestamp.fromMillis(Date.now() + policy.verificationIntervalDays * 86_400_000);
    const requestIds: string[] = [];
    const requestedContact = input.contactChange;
    if (requestedContact) {
      if (!input.reviewedSections.includes("contact")) throw new HttpsError("invalid-argument", "Contact changes require contact review acknowledgment.");
      const householdRef = organizationRef.collection("households").doc(input.householdId);
      const household = await transaction.get(householdRef);
      const requestId = `verification-change-${input.idempotencyKey}-contact`;
      requestIds.push(requestId);
      transaction.create(organizationRef.collection("familyChangeRequests").doc(requestId), {
        organizationId: input.organizationId,
        command: "submit_family_change_request",
        origin: "family_verification",
        requestHash: hash,
        requesterUserId: uid,
        householdId: input.householdId,
        childId: null,
        kind: "contact",
        targetRevision: Number(household.get("revision")) || 0,
        requesterPermissionVersion: authorization.householdPermissionVersion,
        reason: "Annual family verification identified a contact change requiring administrative review.",
        proposedChanges: requestedContact.proposedChanges,
        status: "submitted",
        createdAt: now,
        updatedAt: now
      });
    }
    for (const change of input.childChanges) {
      if (!input.reviewedSections.includes("child_information")) throw new HttpsError("invalid-argument", "Child changes require child-information review acknowledgment.");
      const child = await transaction.get(organizationRef.collection("children").doc(change.childId));
      const requestId = `verification-change-${input.idempotencyKey}-child-${change.childId}`;
      requestIds.push(requestId);
      transaction.create(organizationRef.collection("familyChangeRequests").doc(requestId), {
        organizationId: input.organizationId,
        command: "submit_family_change_request",
        origin: "family_verification",
        requestHash: hash,
        requesterUserId: uid,
        householdId: input.householdId,
        childId: change.childId,
        kind: "child_profile",
        targetRevision: Number(child.get("revision")) || 0,
        requesterPermissionVersion: authorization.childPermissionVersions.get(change.childId) ?? 0,
        reason: "Annual family verification identified child information requiring administrative review.",
        proposedChanges: change.proposedChanges,
        status: "submitted",
        createdAt: now,
        updatedAt: now
      });
    }
    const result = { verificationId: verificationRef.id, status: "completed", dueAt: verificationDueAt.toDate().toISOString(), requestIds, alreadyCompleted: false };
    transaction.create(verificationRef, {
      organizationId: input.organizationId,
      reviewerUserId: uid,
      householdId: input.householdId,
      childIds: input.childIds,
      reviewedSections: input.reviewedSections as FamilyVerificationSection[],
      verifiedAt: now,
      dueAt: verificationDueAt,
      policyRevision: policy.revision,
      requestIds,
      status: "completed"
    });
    transaction.create(operationRef, { organizationId: input.organizationId, actorId: uid, command, requestHash: hash, result, createdAt: now });
    transaction.create(organizationRef.collection("auditLogs").doc(`family-verification-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "families", action: "family_verification_completed", actorId: uid, targetType: "family_verification", targetId: verificationRef.id, householdId: input.householdId, childIds: input.childIds, reviewedSections: input.reviewedSections, requestIds, createdAt: now });
    return result;
  });
});

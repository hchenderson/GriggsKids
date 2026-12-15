import {
  CreateStaffInvitationInputSchema,
  BrandingSchema,
  AcceptStaffInvitationInputSchema,
  OrganizationSettingsSchema,
  SaveOrganizationSettingsInputSchema,
  UpdateStaffMembershipInputSchema,
  type Membership,
  type Permission,
  type Role
} from "@griggs-kids/domain";
import { createHash, randomBytes } from "node:crypto";
import { FieldValue, Timestamp, getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireActiveMembership, requireVerifiedRequest } from "../core/authz.js";
import { assertIdempotentReplay, requestHash } from "../core/idempotency.js";

const callableOptions = {
  enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
  consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
};

const protectedAdditionalPermissions = new Set<Permission>([
  "organization.settings.manage",
  "organization.members.manage",
  "organization.audit.read",
  "organization.export.manage",
  "platform.organizations.provision",
  "platform.health.read"
]);

function validateManagedRoles(roles: readonly Role[], additionalPermissions: readonly Permission[]): void {
  if (roles.some((role) => role === "platform_admin" || role === "kiosk" || role === "printing_agent")) {
    throw new HttpsError("permission-denied", "This account role is managed outside the organization directory.");
  }
  if (additionalPermissions.some((permission) => protectedAdditionalPermissions.has(permission))) {
    throw new HttpsError("permission-denied", "Protected organization permissions cannot be delegated here.");
  }
}

function normalizedEmail(value: string): string {
  return value.trim().toLowerCase();
}

function hashToken(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function validateTimeZone(timeZone: string): void {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format();
  } catch {
    throw new HttpsError("invalid-argument", "Choose a valid organization time zone.");
  }
}

function validateMandatoryFeatures(features: Record<string, boolean>): void {
  for (const feature of ["check_in", "emergency", "audit"]) {
    if (features[feature] !== true) {
      throw new HttpsError("failed-precondition", "Check-in, emergency, and audit protections cannot be disabled.");
    }
  }
}

function contrastRatio(first: string, second: string): number {
  const channel = (value: string, offset: number) => {
    const raw = Number.parseInt(value.slice(offset, offset + 2), 16) / 255;
    return raw <= 0.03928 ? raw / 12.92 : ((raw + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (value: string) => 0.2126 * channel(value, 1) + 0.7152 * channel(value, 3) + 0.0722 * channel(value, 5);
  const lighter = Math.max(luminance(first), luminance(second));
  const darker = Math.min(luminance(first), luminance(second));
  return (lighter + 0.05) / (darker + 0.05);
}

function validateBranding(value: unknown): void {
  const parsed = BrandingSchema.safeParse(value);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Branding details are invalid.", parsed.error.flatten());
  if (contrastRatio(parsed.data.primaryColor, "#FFFFFF") < 4.5) throw new HttpsError("failed-precondition", "The primary color must maintain at least 4.5:1 contrast with white text.");
  if (contrastRatio(parsed.data.accentColor, "#FFFFFF") < 3) throw new HttpsError("failed-precondition", "The accent color must maintain at least 3:1 contrast with white text.");
}

function mergeUnique<T>(left: readonly T[], right: readonly T[]): T[] {
  return Array.from(new Set([...left, ...right]));
}

export const saveOrganizationSettings = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = SaveOrganizationSettingsInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Organization settings are invalid.", parsed.error.flatten());
  const input = parsed.data;
  const settings = OrganizationSettingsSchema.parse(input.settings);
  validateTimeZone(settings.timeZone);
  validateMandatoryFeatures(input.features);
  if (input.branding) validateBranding(input.branding);
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const operationRef = organizationRef.collection("organizationOperations").doc(input.idempotencyKey);
  const command = "save_organization_settings";
  const hash = requestHash(request.auth!.uid, command, input);
  return db.runTransaction(async (transaction) => {
    await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "organization.settings.manage");
    const [organizationSnapshot, existingOperation] = await Promise.all([
      transaction.get(organizationRef),
      transaction.get(operationRef)
    ]);
    if (!organizationSnapshot.exists || organizationSnapshot.get("status") !== "active") {
      throw new HttpsError("failed-precondition", "This organization is not active.");
    }
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: request.auth!.uid, command, requestHash: hash }); return existingOperation.get("result") as Record<string, unknown>; }
    const result = { organizationId: input.organizationId, revision: Number(organizationSnapshot.get("revision") ?? 0) + 1, alreadySaved: false };
    transaction.set(organizationRef, {
      name: settings.organizationName,
      timeZone: settings.timeZone,
      settings,
      features: input.features,
      featureFlagsConfigured: true,
      ...(input.branding ? { branding: BrandingSchema.parse(input.branding) } : {}),
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: request.auth!.uid,
      revision: result.revision
    }, { merge: true });
    transaction.create(operationRef, {
      organizationId: input.organizationId,
      command,
      requestHash: hash,
      actorId: request.auth!.uid,
      result,
      createdAt: FieldValue.serverTimestamp()
    });
    transaction.create(organizationRef.collection("auditLogs").doc(`organization-settings-${input.idempotencyKey}`), {
      organizationId: input.organizationId,
      category: "organization",
      action: "organization_settings_updated",
      actorId: request.auth!.uid,
      targetType: "organization",
      targetId: input.organizationId,
      createdAt: FieldValue.serverTimestamp()
    });
    return result;
  });
});

export const updateStaffMembership = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = UpdateStaffMembershipInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Staff membership changes are invalid.", parsed.error.flatten());
  const input = parsed.data;
  validateManagedRoles(input.roles, input.additionalPermissions);
  if (!input.roles.includes("teacher") && !input.roles.includes("volunteer") && input.assignedClassroomIds.length > 0) {
    throw new HttpsError("invalid-argument", "Classroom assignments require a teacher or volunteer role.");
  }
  if (input.targetUserId === request.auth!.uid) throw new HttpsError("failed-precondition", "You cannot change your own membership.");
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const memberRef = organizationRef.collection("members").doc(input.targetUserId);
  const operationRef = organizationRef.collection("memberOperations").doc(input.idempotencyKey);
  const command = "update_staff_membership";
  const hash = requestHash(request.auth!.uid, command, input);
  return db.runTransaction(async (transaction) => {
    await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "organization.members.manage");
    const [memberSnapshot, existingOperation, assignedClassroomSnapshots] = await Promise.all([
      transaction.get(memberRef),
      transaction.get(operationRef),
      Promise.all(input.assignedClassroomIds.map((classroomId) => transaction.get(organizationRef.collection("classrooms").doc(classroomId))))
    ]);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: request.auth!.uid, command, requestHash: hash }); return existingOperation.get("result") as Record<string, unknown>; }
    if (!memberSnapshot.exists) throw new HttpsError("not-found", "The staff account is not an organization member.");
    const existing = memberSnapshot.data() as Membership;
    if (existing.roles.some((role) => role === "platform_admin" || role === "kiosk" || role === "printing_agent")) {
      throw new HttpsError("permission-denied", "This protected account cannot be modified here.");
    }
    if (existing.permissionVersion !== input.expectedPermissionVersion) {
      throw new HttpsError("aborted", "The membership changed. Refresh the staff directory before saving again.");
    }
    if (assignedClassroomSnapshots.some((snapshot) => !snapshot.exists || snapshot.get("status") !== "active")) {
      throw new HttpsError("failed-precondition", "Every assigned classroom must be active.");
    }
    const activeOwnerSnapshots = await transaction.get(organizationRef.collection("members").where("status", "==", "active"));
    const retainingOwner = input.status === "active" && input.roles.includes("organization_owner");
    const otherActiveOwner = activeOwnerSnapshots.docs.some((snapshot) => snapshot.id !== input.targetUserId && snapshot.get("roles")?.includes("organization_owner"));
    if (existing.roles.includes("organization_owner") && !retainingOwner && !otherActiveOwner) {
      throw new HttpsError("failed-precondition", "The organization must retain one active owner.");
    }
    const result = { targetUserId: input.targetUserId, permissionVersion: input.expectedPermissionVersion + 1, status: input.status, alreadySaved: false };
    transaction.update(memberRef, {
      roles: input.roles,
      additionalPermissions: input.additionalPermissions,
      assignedClassroomIds: input.assignedClassroomIds,
      status: input.status,
      permissionVersion: result.permissionVersion,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: request.auth!.uid
    });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: request.auth!.uid, targetUserId: input.targetUserId, result, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`membership-${input.idempotencyKey}`), {
      organizationId: input.organizationId,
      category: "organization_membership",
      action: "membership_updated",
      actorId: request.auth!.uid,
      targetType: "membership",
      targetId: input.targetUserId,
      before: { roles: existing.roles, status: existing.status, assignedClassroomIds: existing.assignedClassroomIds },
      after: { roles: input.roles, status: input.status, assignedClassroomIds: input.assignedClassroomIds },
      createdAt: FieldValue.serverTimestamp()
    });
    return result;
  });
});

export const createStaffInvitation = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = CreateStaffInvitationInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "The staff invitation is invalid.", parsed.error.flatten());
  const input = parsed.data;
  validateManagedRoles(input.roles, input.additionalPermissions);
  const expiresAt = new Date(input.expiresAt);
  if (expiresAt.getTime() <= Date.now() || expiresAt.getTime() > Date.now() + 14 * 24 * 60 * 60 * 1000) throw new HttpsError("invalid-argument", "Invitations must expire within the next 14 days.");
  if (!input.roles.includes("teacher") && !input.roles.includes("volunteer") && input.assignedClassroomIds.length > 0) throw new HttpsError("invalid-argument", "Classroom assignments require a teacher or volunteer role.");
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const operationRef = organizationRef.collection("invitationOperations").doc(input.idempotencyKey);
  const command = "create_staff_invitation";
  const hash = requestHash(request.auth!.uid, command, input);
  const invitationRef = organizationRef.collection("staffInvitations").doc();
  const invitationSecretRef = invitationRef.collection("private").doc("secret");
  const secret = randomBytes(32).toString("base64url");
  const encodedOrganizationId = Buffer.from(input.organizationId, "utf8").toString("base64url");
  const invitationToken = `${encodedOrganizationId}.${invitationRef.id}.${secret}`;
  const result = { invitationId: invitationRef.id, expiresAt: expiresAt.toISOString(), alreadyCreated: false, tokenAvailable: false };
  return db.runTransaction(async (transaction) => {
    const issuer = await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "organization.members.manage");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) {
      assertIdempotentReplay(existingOperation, { actorId: request.auth!.uid, command, requestHash: hash });
      return { ...(existingOperation.get("result") as Record<string, unknown>), alreadyCreated: true };
    }
    const classroomSnapshots = await Promise.all(input.assignedClassroomIds.map((classroomId) => transaction.get(organizationRef.collection("classrooms").doc(classroomId))));
    if (classroomSnapshots.some((snapshot) => !snapshot.exists || snapshot.get("status") !== "active")) throw new HttpsError("failed-precondition", "Every assigned classroom must be active.");
    transaction.create(invitationRef, {
      organizationId: input.organizationId,
      issuerPermissionVersion: issuer.permissionVersion,
      intendedEmail: normalizedEmail(input.intendedEmail),
      displayName: input.displayName,
      roles: input.roles,
      additionalPermissions: input.additionalPermissions,
      assignedClassroomIds: input.assignedClassroomIds,
      status: "pending",
      expiresAt: Timestamp.fromDate(expiresAt),
      createdAt: FieldValue.serverTimestamp(),
      createdBy: request.auth!.uid
    });
    transaction.create(invitationSecretRef, { tokenHash: hashToken(secret), createdAt: FieldValue.serverTimestamp() });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`invitation-create-${input.idempotencyKey}`), {
      organizationId: input.organizationId,
      category: "organization_membership",
      action: "staff_invitation_created",
      actorId: request.auth!.uid,
      targetType: "staff_invitation",
      targetId: invitationRef.id,
      createdAt: FieldValue.serverTimestamp()
    });
    return { ...result, invitationToken };
  });
});

export const cancelStaffInvitation = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const input = request.data as { organizationId?: unknown; invitationId?: unknown; idempotencyKey?: unknown };
  if (typeof input.organizationId !== "string" || typeof input.invitationId !== "string" || typeof input.idempotencyKey !== "string") throw new HttpsError("invalid-argument", "The invitation cancellation is invalid.");
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const invitationRef = organizationRef.collection("staffInvitations").doc(input.invitationId);
  const operationRef = organizationRef.collection("invitationOperations").doc(input.idempotencyKey);
  const command = "cancel_staff_invitation";
  const hash = requestHash(request.auth!.uid, command, input);
  return db.runTransaction(async (transaction) => {
    await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "organization.members.manage");
    const [invitation, existingOperation] = await Promise.all([transaction.get(invitationRef), transaction.get(operationRef)]);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: request.auth!.uid, command, requestHash: hash }); return existingOperation.get("result") as Record<string, unknown>; }
    if (!invitation.exists || invitation.get("status") !== "pending") throw new HttpsError("failed-precondition", "This invitation is no longer pending.");
    const result = { invitationId: input.invitationId, status: "cancelled", alreadyCancelled: false };
    transaction.update(invitationRef, { status: "cancelled", cancelledAt: FieldValue.serverTimestamp(), cancelledBy: request.auth!.uid });
    transaction.delete(invitationRef.collection("private").doc("secret"));
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`invitation-cancel-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "organization_membership", action: "staff_invitation_cancelled", actorId: request.auth!.uid, targetType: "staff_invitation", targetId: input.invitationId, createdAt: FieldValue.serverTimestamp() });
    return result;
  });
});

export const acceptStaffInvitation = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = AcceptStaffInvitationInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "The invitation token is invalid.");
  const [encodedOrganizationId, invitationId, secret] = parsed.data.invitationToken.split(".", 3);
  if (!encodedOrganizationId || !invitationId || !secret) throw new HttpsError("invalid-argument", "The invitation token is invalid.");
  let organizationId: string;
  try {
    organizationId = Buffer.from(encodedOrganizationId, "base64url").toString("utf8");
  } catch {
    throw new HttpsError("invalid-argument", "The invitation token is invalid.");
  }
  if (parsed.data.organizationId && parsed.data.organizationId !== organizationId) throw new HttpsError("invalid-argument", "The invitation token is bound to a different organization.");
  const idempotencyKey = parsed.data.idempotencyKey;
  const db = getFirestore();
  const authUser = await getAuth().getUser(request.auth!.uid);
  if (!authUser.emailVerified || authUser.disabled) throw new HttpsError("permission-denied", "A currently verified account is required.");
  const email = normalizedEmail(authUser.email ?? String(request.auth!.token.email ?? ""));
  const organizationRef = db.collection("organizations").doc(organizationId);
  const invitationRef = organizationRef.collection("staffInvitations").doc(invitationId);
  const invitationSecretRef = invitationRef.collection("private").doc("secret");
  const memberRef = organizationRef.collection("members").doc(request.auth!.uid);
  const operationRef = idempotencyKey ? organizationRef.collection("invitationOperations").doc(idempotencyKey) : null;
  const command = "accept_staff_invitation";
  const hash = idempotencyKey ? requestHash(request.auth!.uid, command, parsed.data) : null;
  return db.runTransaction(async (transaction) => {
    const [invitationSnapshot, invitationSecretSnapshot, memberSnapshot, existingOperation] = await Promise.all([
      transaction.get(invitationRef),
      transaction.get(invitationSecretRef),
      transaction.get(memberRef),
      operationRef ? transaction.get(operationRef) : Promise.resolve(null)
    ]);
    if (existingOperation?.exists && operationRef && hash) {
      assertIdempotentReplay(existingOperation, { actorId: request.auth!.uid, command, requestHash: hash });
      return existingOperation.get("result") as { organizationId: string; status: "active"; alreadyAccepted: boolean };
    }
    if (!invitationSnapshot.exists || invitationSnapshot.get("status") !== "pending") throw new HttpsError("failed-precondition", "This invitation is no longer available.");
    const organization = await transaction.get(organizationRef);
    if (organization.get("status") !== "active") throw new HttpsError("permission-denied", "This organization is not active.");
    const issuer = await requireActiveMembership(transaction, organizationRef.collection("members").doc(String(invitationSnapshot.get("createdBy"))), "organization.members.manage");
    if (invitationSnapshot.get("issuerPermissionVersion") !== issuer.permissionVersion) throw new HttpsError("failed-precondition", "The inviting authority changed. Request a new invitation.");
    const expiresAt = invitationSnapshot.get("expiresAt") as Timestamp | undefined;
    if (!expiresAt || expiresAt.toMillis() <= Date.now()) {
      transaction.update(invitationRef, { status: "expired", expiredAt: FieldValue.serverTimestamp() });
      transaction.delete(invitationSecretRef);
      return { expired: true as const };
    }
    if (!invitationSecretSnapshot.exists || invitationSecretSnapshot.get("tokenHash") !== hashToken(secret) || invitationSnapshot.get("intendedEmail") !== email) {
      throw new HttpsError("permission-denied", "This invitation cannot be accepted by the signed-in account.");
    }
    const invitedRoles = invitationSnapshot.get("roles") as Role[];
    const invitedPermissions = invitationSnapshot.get("additionalPermissions") as Permission[];
    const invitedClassrooms = invitationSnapshot.get("assignedClassroomIds") as string[];
    const existing = memberSnapshot.exists ? (memberSnapshot.data() as Membership) : null;
    if (existing?.status === "revoked") throw new HttpsError("failed-precondition", "This account requires a new administrator-reviewed membership.");
    const nextRoles = mergeUnique(existing?.roles ?? [], invitedRoles);
    const nextPermissions = mergeUnique(existing?.additionalPermissions ?? [], invitedPermissions);
    const nextClassrooms = mergeUnique(existing?.assignedClassroomIds ?? [], invitedClassrooms);
    const nextVersion = (existing?.permissionVersion ?? 0) + 1;
    const membership = {
      organizationId,
      userId: request.auth!.uid,
      displayName: existing?.displayName ?? String(invitationSnapshot.get("displayName") ?? authUser.displayName ?? email),
      email: existing?.email ?? email,
      roles: nextRoles,
      additionalPermissions: nextPermissions,
      assignedClassroomIds: nextClassrooms,
      status: "active",
      permissionVersion: nextVersion,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: request.auth!.uid
    };
    transaction.set(memberRef, membership, { merge: true });
    transaction.update(invitationRef, { status: "accepted", acceptedAt: FieldValue.serverTimestamp(), acceptedBy: request.auth!.uid });
    transaction.delete(invitationSecretRef);
    transaction.create(organizationRef.collection("auditLogs").doc(`invitation-accept-${idempotencyKey ?? invitationId}`), {
      organizationId,
      category: "organization_membership",
      action: "staff_invitation_accepted",
      actorId: request.auth!.uid,
      targetType: "staff_invitation",
      targetId: invitationId,
      createdAt: FieldValue.serverTimestamp()
    });
    const result = { organizationId, status: "active" as const, alreadyAccepted: false };
    if (operationRef && hash) transaction.create(operationRef, { organizationId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: FieldValue.serverTimestamp() });
    return result;
  }).then((result) => {
    if ("expired" in result && result.expired) throw new HttpsError("failed-precondition", "This invitation has expired.");
    return result;
  });
});

import {
  hasPermission,
  MembershipSchema,
  type Membership,
  type Permission,
  type FeatureKey
} from "@griggs-kids/domain";
import type { DocumentReference, Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";

export async function requireActiveMembership(
  transaction: Transaction,
  membershipRef: DocumentReference,
  permission: Permission
): Promise<Membership> {
  const snapshot = await transaction.get(membershipRef);
  if (!snapshot.exists) {
    throw new HttpsError("permission-denied", "Active organization membership is required.");
  }

  const parsed = MembershipSchema.safeParse(snapshot.data());
  if (!parsed.success || parsed.data.status !== "active") {
    throw new HttpsError("permission-denied", "Organization access has been revoked.");
  }

  if (!hasPermission(parsed.data.roles, permission, parsed.data.additionalPermissions)) {
    throw new HttpsError("permission-denied", "You are not authorized to perform this action.");
  }

  return parsed.data;
}

/**
 * Feature flags are an organization policy layer, never an authorization
 * replacement. Legacy fixtures without the migration marker remain enabled;
 * once settings are saved, a false flag is enforced by the commands that use
 * that feature.
 */
export async function requireFeatureEnabled(
  transaction: Transaction,
  organizationRef: DocumentReference,
  feature: FeatureKey
): Promise<void> {
  const organization = await transaction.get(organizationRef);
  if (!organization.exists || organization.get("status") !== "active") {
    throw new HttpsError("failed-precondition", "This organization is not active.");
  }
  if (organization.get("featureFlagsConfigured") === true && organization.get(`features.${feature}`) !== true) {
    throw new HttpsError("failed-precondition", "This organization has disabled that feature.");
  }
}

export function requireVerifiedRequest(request: {
  auth?: { token: Record<string, unknown> };
  app?: { alreadyConsumed?: boolean };
}): void {
  // Consumption reports replay; it does not automatically reject it in the SDK.
  // Check before any identity, database, idempotency or mutation work.
  if (request.app?.alreadyConsumed === true) {
    throw new HttpsError("unauthenticated", "Request attestation was already used. Retry with a fresh request.");
  }
  const { auth } = request;
  if (!auth) {
    throw new HttpsError("unauthenticated", "Sign in is required.");
  }

  if (auth.token.email_verified !== true) {
    throw new HttpsError("failed-precondition", "Verify your email address before continuing.");
  }
}

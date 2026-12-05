import {
  hasPermission,
  MembershipSchema,
  type Membership,
  type Permission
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

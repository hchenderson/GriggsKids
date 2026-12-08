import type { Membership } from "@griggs-kids/domain";
import { Timestamp, type DocumentReference, type DocumentSnapshot, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";

import { requireActiveMembership } from "./authz.js";
import { requireCaregiverScope } from "./current-access.js";

export function isCurrentPickupGrant(snapshot: DocumentSnapshot, now: number): boolean {
  const effectiveAt: unknown = snapshot.get("effectiveAt");
  const expiresAt: unknown = snapshot.get("expiresAt");
  const version: unknown = snapshot.get("permissionVersion");
  return snapshot.exists && snapshot.get("status") === "active" &&
    snapshot.get("pickupAllowed") === true &&
    typeof version === "number" && Number.isSafeInteger(version) && version > 0 &&
    (effectiveAt == null || (effectiveAt instanceof Timestamp && effectiveAt.toMillis() <= now)) &&
    (expiresAt == null || (expiresAt instanceof Timestamp && expiresAt.toMillis() > now));
}

export function requirePickupRoom(membership: Membership, classroomId: unknown): void {
  if (membership.roles.some((role) => role === "organization_owner" || role === "ministry_admin")) return;
  if (typeof classroomId !== "string" || !membership.assignedClassroomIds.includes(classroomId)) {
    throw new HttpsError("permission-denied", "This classroom is not assigned to you.");
  }
}

export async function requireOpenPickupService(transaction: Transaction, serviceRef: DocumentReference) {
  const service = await transaction.get(serviceRef);
  if (!service.exists || service.get("status") !== "open") {
    throw new HttpsError("failed-precondition", "The selected service is not open for pickup.");
  }
  return service;
}

// All reads participate in the caller's transaction, including final release.
// Administrative roles do not confer guardianship or pickup rights.
export async function requirePickupGuardian(
  transaction: Transaction,
  orgRef: DocumentReference,
  childId: string,
  guardianId: string,
  now: number,
  serviceId: string
) {
  const membership = await requireActiveMembership(transaction, orgRef.collection("members").doc(guardianId), "attendance.read");
  const childRef = orgRef.collection("children").doc(childId);
  const [child, access, restriction] = await transaction.getAll(
    childRef, childRef.collection("access").doc(guardianId), childRef.collection("private").doc("pickup")
  );
  if (!child!.exists || child!.get("status") !== "active" || !isCurrentPickupGrant(access!, now)) {
    throw new HttpsError("permission-denied", "Current pickup authorization is required for every child.");
  }
  if (restriction!.get("releaseBlocked") === true) {
    throw new HttpsError("failed-precondition", "Staff safeguarding review is required before release.");
  }
  await requireCaregiverScope(transaction, orgRef, access!, childId, guardianId, serviceId, now);
  return { membershipVersion: membership.permissionVersion, grantVersion: access!.get("permissionVersion") as number };
}

export async function requireCurrentPickupCredential(
  transaction: Transaction,
  orgRef: DocumentReference,
  credential: DocumentSnapshot,
  childId: string,
  now: number
) {
  const expiresAt: unknown = credential.get("expiresAt");
  const childIds: unknown = credential.get("authorizedChildIds");
  const guardianId: unknown = credential.get("issuedTo");
  if (!credential.exists || credential.get("revokedAt") !== null ||
    !(expiresAt instanceof Timestamp) || expiresAt.toMillis() <= now ||
    !Array.isArray(childIds) || !childIds.includes(childId) ||
    typeof guardianId !== "string" || !guardianId || guardianId.includes("/")) {
    throw new HttpsError("failed-precondition", "Pickup credential is no longer valid. Scan a current pass.");
  }
  const authority = await requirePickupGuardian(transaction, orgRef, childId, guardianId, now, credential.ref.parent.parent!.id);
  const versions = credential.get("grantVersions") as Record<string, number> | undefined;
  if (credential.get("membershipVersion") !== authority.membershipVersion || versions?.[childId] !== authority.grantVersion) {
    throw new HttpsError("failed-precondition", "Pickup permissions have changed. Replace the pass and verify again.");
  }
  return guardianId;
}

import { Timestamp, type DocumentSnapshot, type DocumentReference, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";

export function isCurrentAccess(snapshot: DocumentSnapshot, permission: string, now = Date.now()): boolean {
  const effectiveAt: unknown = snapshot.get("effectiveAt");
  const expiresAt: unknown = snapshot.get("expiresAt");
  return snapshot.exists && snapshot.get("status") === "active" && snapshot.get(permission) === true &&
    (effectiveAt == null || (effectiveAt instanceof Timestamp && effectiveAt.toMillis() <= now)) &&
    (expiresAt == null || (expiresAt instanceof Timestamp && expiresAt.toMillis() > now));
}

export async function requireCaregiverScope(transaction: Transaction, orgRef: DocumentReference, access: DocumentSnapshot, childId: string, userId: string, serviceId: string, now = Date.now()): Promise<void> {
  if (access.get("relationship") !== "temporary_caregiver" && !access.get("caregiverAuthorizationId")) return;
  const id: unknown = access.get("caregiverAuthorizationId");
  if (typeof id !== "string" || !id || id.includes("/")) throw new HttpsError("permission-denied", "Current caregiver authorization is required.");
  const authorization = await transaction.get(orgRef.collection("temporaryCaregiverAuthorizations").doc(id));
  const effectiveAt: unknown = authorization.get("effectiveAt");
  const expiresAt: unknown = authorization.get("expiresAt");
  const services: unknown = authorization.get("serviceInstanceIds");
  const children: unknown = authorization.get("childIds");
  if (!authorization.exists || authorization.get("status") !== "active" || authorization.get("caregiverUserId") !== userId ||
    !Array.isArray(children) || !children.includes(childId) || !Array.isArray(services) || (services.length > 0 && !services.includes(serviceId)) ||
    !(effectiveAt instanceof Timestamp) || effectiveAt.toMillis() > now || !(expiresAt instanceof Timestamp) || expiresAt.toMillis() <= now) {
    throw new HttpsError("permission-denied", "Current caregiver authorization for this child and service is required.");
  }
}

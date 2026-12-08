import type { DocumentReference, Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";

const physicalAttendanceActions = new Set([
  "arrive_on_site",
  "confirm_handoff",
  "request_pickup",
  "cancel_pickup_request",
  "complete_checkout"
]);

export async function requireEmergencyAttendanceCoordination(
  transaction: Transaction,
  organizationRef: DocumentReference,
  serviceInstanceId: string,
  childId: string,
  action: string
): Promise<void> {
  if (!physicalAttendanceActions.has(action)) return;

  // Keep the query bounded and avoid requiring a new composite index. There is
  // normally one active emergency per organization; activation already enforces
  // that invariant transactionally.
  const emergencies = await transaction.get(
    organizationRef
      .collection("emergencies")
      .where("status", "in", ["active", "reconciliation_pending"])
      .limit(20)
  );
  const emergency = emergencies.docs.find(
    (snapshot) => snapshot.get("serviceInstanceId") === serviceInstanceId
  );
  if (!emergency) return;

  const subject = await transaction.get(
    emergency.ref.collection("children").doc(childId)
  );
  const subjectStatus = subject.exists ? String(subject.get("status")) : "missing";

  // A release can proceed only after the emergency team has explicitly
  // accounted for or evacuated this child. All other physical attendance
  // changes would make the emergency snapshot unreliable.
  if (action === "complete_checkout" && ["accounted", "evacuated"].includes(subjectStatus)) {
    return;
  }

  throw new HttpsError(
    "failed-precondition",
    "Emergency reconciliation is required before changing this child's physical attendance."
  );
}

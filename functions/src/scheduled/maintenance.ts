import { FieldValue, getFirestore, Timestamp } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { onSchedule } from "firebase-functions/v2/scheduler";

async function activateDueServices() {
  const db = getFirestore();
  const now = Timestamp.now();
  const candidates = await db
    .collectionGroup("serviceInstances")
    .where("status", "==", "scheduled")
    .limit(200)
    .get();
  let activated = 0;
  for (const candidate of candidates.docs) {
    const opensAt = candidate.get("checkInOpensAt");
    const closesAt = candidate.get("pickupClosesAt");
    if (!(opensAt instanceof Timestamp) || !(closesAt instanceof Timestamp) || opensAt.toMillis() > now.toMillis() || closesAt.toMillis() < now.toMillis()) continue;
    const activatedNow = await db.runTransaction(async (transaction) => {
      const current = await transaction.get(candidate.ref);
      if (!current.exists || current.get("status") !== "scheduled") return false;
      const currentOpen = current.get("checkInOpensAt");
      const currentClose = current.get("pickupClosesAt");
      if (!(currentOpen instanceof Timestamp) || !(currentClose instanceof Timestamp) || currentOpen.toMillis() > Date.now() || currentClose.toMillis() < Date.now()) return false;
      transaction.update(candidate.ref, { status: "open", activatedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), activationSource: "scheduled-maintenance" });
      const organizationRef = candidate.ref.parent.parent;
      if (organizationRef) {
        transaction.create(organizationRef.collection("auditLogs").doc(`service-activate-${candidate.id}`), {
          organizationId: current.get("organizationId"), category: "scheduling", action: "service_activated_by_schedule", actorId: "scheduled-maintenance", targetType: "serviceInstance", targetId: candidate.id, createdAt: FieldValue.serverTimestamp()
        });
      }
      return true;
    });
    if (activatedNow) activated += 1;
  }
  return activated;
}

export const expirePickupCredentials = onSchedule(
  {
    schedule: "every 15 minutes",
    timeZone: "Etc/UTC",
    retryCount: 3,
    maxInstances: 1
  },
  async () => {
    const db = getFirestore();
    const activated = await activateDueServices();
    const expired = await db
      .collectionGroup("pickupCredentials")
      .where("expiresAt", "<=", Timestamp.now())
      .where("revokedAt", "==", null)
      .limit(400)
      .get();

    if (expired.empty) {
      if (activated > 0) logger.info("Scheduled services activated", { count: activated });
      return;
    }

    const batch = db.batch();
    for (const credential of expired.docs) {
      batch.update(credential.ref, {
        revokedAt: FieldValue.serverTimestamp(),
        revocationReason: "expired"
      });
    }
    await batch.commit();
    logger.info("Scheduled services and expired pickup credentials processed", { activated, revokedCredentials: expired.size });
  }
);

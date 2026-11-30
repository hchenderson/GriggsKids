import { FieldValue, getFirestore, Timestamp } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { onSchedule } from "firebase-functions/v2/scheduler";

export const expirePickupCredentials = onSchedule(
  {
    schedule: "every 15 minutes",
    timeZone: "Etc/UTC",
    retryCount: 3,
    maxInstances: 1
  },
  async () => {
    const db = getFirestore();
    const expired = await db
      .collectionGroup("pickupCredentials")
      .where("expiresAt", "<=", Timestamp.now())
      .where("revokedAt", "==", null)
      .limit(400)
      .get();

    if (expired.empty) {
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
    logger.info("Expired pickup credentials revoked", { count: expired.size });
  }
);

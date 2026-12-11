import {
  GetNotificationContextInputSchema,
  NotificationPreferencesSchema,
  RegisterNotificationDeviceInputSchema,
  UnregisterNotificationDeviceInputSchema
} from "@griggs-kids/domain";
import { FieldValue, getFirestore, Timestamp, type DocumentSnapshot } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";
import { assertIdempotentReplay, requestHash } from "../core/idempotency.js";

const callableOptions = {
  enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
  consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
};

function operationResult(snapshot: DocumentSnapshot): Record<string, unknown> {
  return snapshot.get("result") as Record<string, unknown>;
}

export const registerNotificationDevice = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = RegisterNotificationDeviceInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Notification device details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const deviceRef = organizationRef.collection("notificationDevices").doc(input.installationId);
  const operationRef = organizationRef.collection("communityOperations").doc(input.idempotencyKey);
  const command = "register_notification_device";
  const hash = requestHash(uid, command, input);
  return db.runTransaction(async (transaction) => {
    await requireActiveMembership(transaction, organizationRef.collection("members").doc(uid), "community.read");
    await requireFeatureEnabled(transaction, organizationRef, "communications");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: uid, command, requestHash: hash }); return operationResult(existingOperation); }
    const existing = await transaction.get(deviceRef);
    if (existing.exists && existing.get("userId") !== uid) throw new HttpsError("permission-denied", "This notification installation belongs to another account.");
    const status = input.permission === "granted" ? "active" : "disabled";
    const now = FieldValue.serverTimestamp();
    const result = { installationId: input.installationId, status, alreadyRegistered: existing.exists };
    transaction.set(deviceRef, { organizationId: input.organizationId, installationId: input.installationId, userId: uid, platform: input.platform, permission: input.permission, status, registeredAt: existing.get("registeredAt") ?? now, updatedAt: now, lastSeenAt: now }, { merge: false });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: uid, result, createdAt: now });
    transaction.create(organizationRef.collection("auditLogs").doc(`notification-device-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "communications", action: status === "active" ? "notification_device_registered" : "notification_device_disabled", actorId: uid, targetType: "notification_device", targetId: input.installationId, platform: input.platform, createdAt: now });
    return result;
  });
});

export const unregisterNotificationDevice = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = UnregisterNotificationDeviceInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Notification device details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const deviceRef = organizationRef.collection("notificationDevices").doc(input.installationId);
  const operationRef = organizationRef.collection("communityOperations").doc(input.idempotencyKey);
  const command = "unregister_notification_device";
  const hash = requestHash(uid, command, input);
  return db.runTransaction(async (transaction) => {
    await requireActiveMembership(transaction, organizationRef.collection("members").doc(uid), "community.read");
    await requireFeatureEnabled(transaction, organizationRef, "communications");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: uid, command, requestHash: hash }); return operationResult(existingOperation); }
    const existing = await transaction.get(deviceRef);
    if (existing.exists && existing.get("userId") !== uid) throw new HttpsError("permission-denied", "This notification installation belongs to another account.");
    const now = FieldValue.serverTimestamp();
    const result = { installationId: input.installationId, status: "revoked", alreadyUnregistered: !existing.exists || existing.get("status") === "revoked" };
    if (existing.exists) transaction.update(deviceRef, { status: "revoked", revokedAt: now, updatedAt: now, lastSeenAt: now });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: uid, result, createdAt: now });
    transaction.create(organizationRef.collection("auditLogs").doc(`notification-device-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "communications", action: "notification_device_unregistered", actorId: uid, targetType: "notification_device", targetId: input.installationId, createdAt: now });
    return result;
  });
});

export const getNotificationContext = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = GetNotificationContextInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Notification context details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const membership = await organizationRef.collection("members").doc(uid).get();
  if (!membership.exists || membership.get("status") !== "active") throw new HttpsError("permission-denied", "Active organization membership is required.");
  const [preferencesSnapshot, devicesSnapshot] = await Promise.all([
    organizationRef.collection("notificationPreferences").doc(uid).get(),
    organizationRef.collection("notificationDevices").where("userId", "==", uid).limit(20).get()
  ]);
  const preferences = preferencesSnapshot.exists
    ? NotificationPreferencesSchema.parse({ ...preferencesSnapshot.data(), organizationId: input.organizationId, userId: uid, revision: Number(preferencesSnapshot.get("revision") ?? 0) })
    : { organizationId: input.organizationId, userId: uid, inAppEnabled: true, pushEnabled: true, emailEnabled: true, quietHoursStart: null, quietHoursEnd: null, revision: 0 };
  return {
    preferences,
    devices: devicesSnapshot.docs.map((device) => ({ installationId: device.id, platform: device.get("platform"), permission: device.get("permission"), status: device.get("status"), updatedAt: device.get("updatedAt") instanceof Timestamp ? device.get("updatedAt").toDate().toISOString() : null }))
  };
});

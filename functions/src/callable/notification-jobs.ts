import {
  CancelNotificationDeliveryJobInputSchema,
  CreateNotificationDeliveryJobInputSchema,
  GetNotificationDeliveryReportInputSchema,
  NotificationPreferencesSchema,
  ProcessNotificationDeliveryJobInputSchema
} from "@griggs-kids/domain";
import { FieldValue, getFirestore, Timestamp, type DocumentReference, type DocumentSnapshot } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";
import { assertIdempotentReplay, requestHash } from "../core/idempotency.js";

const callableOptions = { enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true", consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true" };
const adminRoles = new Set(["organization_owner", "ministry_admin"]);

function isAdmin(membership: { roles: readonly string[] }): boolean { return membership.roles.some((role) => adminRoles.has(role)); }
function operationResult(snapshot: DocumentSnapshot): Record<string, unknown> { return snapshot.get("result") as Record<string, unknown>; }
function adminMembershipRef(organizationRef: DocumentReference, uid: string): DocumentReference { return organizationRef.collection("members").doc(uid); }

export const createNotificationDeliveryJob = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = CreateNotificationDeliveryJobInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Notification delivery details are invalid.");
  const input = parsed.data;
  const uid = request.auth!.uid;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const operationRef = organizationRef.collection("notificationOperations").doc(input.idempotencyKey);
  const jobRef = organizationRef.collection("notificationDeliveryJobs").doc();
  const command = "create_notification_delivery_job";
  const hash = requestHash(uid, command, input);
  return db.runTransaction(async (transaction) => {
    const membership = await requireActiveMembership(transaction, adminMembershipRef(organizationRef, uid), "communications.send");
    if (!isAdmin(membership)) throw new HttpsError("permission-denied", "Only organization administrators may create delivery jobs.");
    await requireFeatureEnabled(transaction, organizationRef, "communications");
    const existingOperation = await transaction.get(operationRef);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: uid, command, requestHash: hash }); return operationResult(existingOperation); }
    const memberSnapshots = await Promise.all(input.recipientUserIds.map((recipientId) => transaction.get(adminMembershipRef(organizationRef, recipientId))));
    if (memberSnapshots.some((member) => !member.exists || member.get("status") !== "active")) throw new HttpsError("permission-denied", "Every notification recipient must have active organization membership.");
    const now = FieldValue.serverTimestamp();
    const result = { jobId: jobRef.id, status: "queued", recipientCount: input.recipientUserIds.length, channelCount: input.channels.length };
    transaction.create(jobRef, { organizationId: input.organizationId, createdBy: uid, recipientUserIds: input.recipientUserIds, category: input.category, title: input.title, body: input.body, externalPreview: input.externalPreview, channels: input.channels, deepLinkPath: input.deepLinkPath, scheduledAt: input.scheduledAt ? Timestamp.fromDate(new Date(input.scheduledAt)) : null, status: "queued", attempts: 0, createdAt: now, updatedAt: now });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: uid, result, createdAt: now });
    transaction.create(organizationRef.collection("auditLogs").doc(`notification-job-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "communications", action: "notification_delivery_job_created", actorId: uid, targetType: "notification_delivery_job", targetId: jobRef.id, channels: input.channels, recipientCount: input.recipientUserIds.length, createdAt: now });
    return result;
  });
});

export async function processNotificationDeliveryJobById(organizationId: string, jobId: string, actorId: string): Promise<Record<string, unknown>> {
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(organizationId);
  const jobRef = organizationRef.collection("notificationDeliveryJobs").doc(jobId);
  return db.runTransaction(async (transaction) => {
    const [job, membership] = await Promise.all([transaction.get(jobRef), transaction.get(adminMembershipRef(organizationRef, actorId))]);
    if (!job.exists) throw new HttpsError("not-found", "The notification job was not found.");
    if (actorId !== "scheduled-maintenance" && (!membership.exists || membership.get("status") !== "active" || !isAdmin({ roles: (membership.get("roles") as string[]) ?? [] }))) throw new HttpsError("permission-denied", "Administrator access is required.");
    if (job.get("status") === "cancelled") throw new HttpsError("failed-precondition", "The notification job was cancelled.");
    const scheduledAt = job.get("scheduledAt");
    if (scheduledAt instanceof Timestamp && scheduledAt.toMillis() > Date.now()) throw new HttpsError("failed-precondition", "The notification job is not due yet.");
    const recipients = (job.get("recipientUserIds") as string[]) ?? [];
    const channels = (job.get("channels") as string[]) ?? [];
    let delivered = 0; let skipped = 0; const uncertain = 0;
    const attemptReads: Array<{ recipientId: string; channel: string; attemptRef: DocumentReference; member: DocumentSnapshot; preferences: DocumentSnapshot; devices: DocumentSnapshot[] }> = [];
    for (const recipientId of recipients) {
      const [member, preferences, devices] = await Promise.all([
        transaction.get(adminMembershipRef(organizationRef, recipientId)),
        transaction.get(organizationRef.collection("notificationPreferences").doc(recipientId)),
        transaction.get(organizationRef.collection("notificationDevices").where("userId", "==", recipientId).limit(20))
      ]);
      for (const channel of channels) attemptReads.push({ recipientId, channel, attemptRef: organizationRef.collection("notificationAttempts").doc(`${jobId}-${recipientId}-${channel}`), member, preferences, devices: devices.docs });
    }
    const existingAttempts = await Promise.all(attemptReads.map((item) => transaction.get(item.attemptRef)));
    if (existingAttempts.length > 0 && existingAttempts.every((attempt) => attempt.exists && ["simulated_delivered", "skipped", "failed", "uncertain"].includes(String(attempt.get("status"))))) {
      return (job.get("lastResult") as Record<string, unknown> | undefined) ?? { jobId, status: job.get("status") ?? "uncertain", delivered: 0, skipped: 0, uncertain: 0, provider: "simulated" };
    }
    for (let index = 0; index < attemptReads.length; index += 1) {
      const item = attemptReads[index]!;
      const existing = existingAttempts[index]!;
      if (existing.exists && ["simulated_delivered", "skipped", "failed", "uncertain"].includes(String(existing.get("status")))) continue;
      const memberActive = item.member.exists && item.member.get("status") === "active";
      const prefData = item.preferences.exists ? (item.preferences.data() ?? {}) : { inAppEnabled: true, pushEnabled: true, emailEnabled: true };
      const preferences = NotificationPreferencesSchema.parse({ organizationId, userId: item.recipientId, inAppEnabled: prefData.inAppEnabled !== false, pushEnabled: prefData.pushEnabled !== false, emailEnabled: prefData.emailEnabled !== false, quietHoursStart: prefData.quietHoursStart ?? null, quietHoursEnd: prefData.quietHoursEnd ?? null, revision: Number(prefData.revision ?? 0) });
      const enabled = memberActive && (item.channel === "in_app" ? preferences.inAppEnabled : item.channel === "fcm" ? preferences.pushEnabled && item.devices.some((device) => device.get("status") === "active" && device.get("permission") === "granted") : preferences.emailEnabled);
      const status = enabled ? "simulated_delivered" : "skipped";
      if (status === "simulated_delivered") delivered += 1; else skipped += 1;
      const now = FieldValue.serverTimestamp();
      transaction.set(item.attemptRef, { organizationId, jobId, recipientUserId: item.recipientId, channel: item.channel, provider: "simulated", status, attemptNumber: 1, externalPreview: job.get("externalPreview"), createdAt: now, updatedAt: now }, { merge: true });
      if (status === "simulated_delivered" && item.channel === "in_app") transaction.set(organizationRef.collection("notificationDeliveries").doc(item.attemptRef.id), { organizationId, jobId, recipientUserId: item.recipientId, category: job.get("category"), title: job.get("title"), body: job.get("body"), deepLinkPath: job.get("deepLinkPath") ?? null, status: "simulated_delivered", createdAt: now, updatedAt: now }, { merge: true });
    }
    const status = uncertain > 0 ? "uncertain" : skipped > 0 && delivered > 0 ? "partially_failed" : skipped > 0 ? "failed" : "completed";
    const result = { jobId, status, delivered, skipped, uncertain, provider: "simulated" };
    transaction.update(jobRef, { status, attempts: Number(job.get("attempts") ?? 0) + 1, lastProcessedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), lastResult: result });
    return result;
  });
}

export const processNotificationDeliveryJob = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = ProcessNotificationDeliveryJobInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Notification job processing details are invalid.");
  const input = parsed.data; const uid = request.auth!.uid; const db = getFirestore(); const org = db.collection("organizations").doc(input.organizationId);
  const operationRef = org.collection("notificationOperations").doc(input.idempotencyKey); const command = "process_notification_delivery_job"; const hash = requestHash(uid, command, input);
  const existing = await operationRef.get();
  if (existing.exists) { assertIdempotentReplay(existing, { actorId: uid, command, requestHash: hash }); return operationResult(existing); }
  const result = await processNotificationDeliveryJobById(input.organizationId, input.jobId, uid);
  await operationRef.create({ organizationId: input.organizationId, command, requestHash: hash, actorId: uid, result, createdAt: FieldValue.serverTimestamp() });
  return result;
});

export async function processDueNotificationJobs(now = Timestamp.now()): Promise<number> {
  const db = getFirestore();
  const jobs = await db.collectionGroup("notificationDeliveryJobs").where("status", "==", "queued").limit(100).get();
  let processed = 0;
  for (const job of jobs.docs) {
    const scheduledAt = job.get("scheduledAt");
    if (scheduledAt instanceof Timestamp && scheduledAt.toMillis() > now.toMillis()) continue;
    const organizationRef = job.ref.parent.parent;
    if (!organizationRef) continue;
    await processNotificationDeliveryJobById(organizationRef.id, job.id, "scheduled-maintenance");
    processed += 1;
  }
  return processed;
}

export const cancelNotificationDeliveryJob = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = CancelNotificationDeliveryJobInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Notification cancellation details are invalid.");
  const input = parsed.data; const uid = request.auth!.uid; const db = getFirestore(); const org = db.collection("organizations").doc(input.organizationId); const jobRef = org.collection("notificationDeliveryJobs").doc(input.jobId); const operationRef = org.collection("notificationOperations").doc(input.idempotencyKey); const command = "cancel_notification_delivery_job"; const hash = requestHash(uid, command, input);
  return db.runTransaction(async (transaction) => {
    const membership = await requireActiveMembership(transaction, adminMembershipRef(org, uid), "communications.send"); if (!isAdmin(membership)) throw new HttpsError("permission-denied", "Administrator access is required."); await requireFeatureEnabled(transaction, org, "communications");
    const existingOperation = await transaction.get(operationRef); if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: uid, command, requestHash: hash }); return operationResult(existingOperation); }
    const job = await transaction.get(jobRef); if (!job.exists) throw new HttpsError("not-found", "The notification job was not found.");
    if (["completed", "partially_failed", "failed", "cancelled"].includes(String(job.get("status")))) throw new HttpsError("failed-precondition", "Only queued notification jobs may be cancelled.");
    const result = { jobId: input.jobId, status: "cancelled", reason: input.reason }; const now = FieldValue.serverTimestamp(); transaction.update(jobRef, { status: "cancelled", cancellationReason: input.reason, cancelledBy: uid, cancelledAt: now, updatedAt: now }); transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: uid, result, createdAt: now }); return result;
  });
});

export const getNotificationDeliveryReport = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request); const parsed = GetNotificationDeliveryReportInputSchema.safeParse(request.data); if (!parsed.success) throw new HttpsError("invalid-argument", "Notification report details are invalid."); const input = parsed.data; const db = getFirestore(); const org = db.collection("organizations").doc(input.organizationId); const membership = await org.collection("members").doc(request.auth!.uid).get(); if (!membership.exists || membership.get("status") !== "active" || !isAdmin({ roles: (membership.get("roles") as string[]) ?? [] })) throw new HttpsError("permission-denied", "Administrator access is required.");
  const jobs = await org.collection("notificationDeliveryJobs").orderBy("createdAt", "desc").limit(input.limit).get();
  return { jobs: jobs.docs.map((job) => ({ id: job.id, category: job.get("category"), status: job.get("status"), channels: job.get("channels"), recipientCount: ((job.get("recipientUserIds") as string[]) ?? []).length, attempts: Number(job.get("attempts") ?? 0), lastResult: job.get("lastResult") ?? null, createdAt: job.get("createdAt") instanceof Timestamp ? job.get("createdAt").toDate().toISOString() : null, lastProcessedAt: job.get("lastProcessedAt") instanceof Timestamp ? job.get("lastProcessedAt").toDate().toISOString() : null })) };
});

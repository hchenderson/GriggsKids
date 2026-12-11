import {
  PreviewMigrationInputSchema,
  ReviewMigrationInputSchema,
  MigrationExecutionInputSchema,
  MigrationRollbackInputSchema,
  type MigrationRow,
  type PreviewMigrationInput
} from "@griggs-kids/domain";
import { createHash } from "node:crypto";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

import { requireActiveMembership, requireFeatureEnabled, requireVerifiedRequest } from "../core/authz.js";
import { assertIdempotentReplay, requestHash } from "../core/idempotency.js";

const callableOptions = {
  enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true",
  consumeAppCheckToken: process.env.FUNCTIONS_EMULATOR !== "true"
};

const adminRoles = new Set(["organization_owner", "ministry_admin"]);

function canonicalHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function requireSyntheticSource(input: Pick<PreviewMigrationInput, "sourceLabel">): void {
  if (!input.sourceLabel.toUpperCase().startsWith("SYNTHETIC")) {
    throw new HttpsError("failed-precondition", "Only explicitly labeled synthetic migration sources are enabled in this environment.");
  }
}

function classifyRows(rows: readonly MigrationRow[]) {
  const identifiers = new Set<string>();
  const errors: string[] = [];
  const warnings: string[] = [];
  const households = new Set(rows.filter((row) => row.entity === "household").map((row) => row.externalId));
  const guardians = new Set(rows.filter((row) => row.entity === "guardian").map((row) => row.externalId));
  const children = new Set(rows.filter((row) => row.entity === "child").map((row) => row.externalId));
  for (const row of rows) {
    const key = `${row.entity}:${row.externalId}`;
    if (identifiers.has(key)) errors.push(`Duplicate external identifier: ${key}`);
    identifiers.add(key);
    if (row.entity === "household" && !row.displayName) errors.push(`Household ${row.externalId} is missing a display name.`);
    if (row.entity === "guardian" && (!row.displayName || !row.householdExternalId)) errors.push(`Guardian ${row.externalId} requires a display name and household reference.`);
    if (row.entity === "child" && (!row.preferredName || !row.householdExternalId)) errors.push(`Child ${row.externalId} requires a preferred name and household reference.`);
    if (row.householdExternalId && !households.has(row.householdExternalId)) errors.push(`${row.entity} ${row.externalId} references an unknown household.`);
    if (row.guardianExternalId && !guardians.has(row.guardianExternalId)) errors.push(`${row.entity} ${row.externalId} references an unknown guardian.`);
    if (row.entity === "child" && !children.has(row.externalId)) errors.push(`Child ${row.externalId} could not be indexed.`);
    if (["medical", "custody", "password", "token"].some((term) => JSON.stringify(row).toLowerCase().includes(term))) warnings.push(`Sensitive source content requires separate review for ${row.entity} ${row.externalId}.`);
  }
  return {
    counts: {
      total: rows.length,
      households: rows.filter((row) => row.entity === "household").length,
      guardians: rows.filter((row) => row.entity === "guardian").length,
      children: rows.filter((row) => row.entity === "child").length
    },
    errors: Array.from(new Set(errors)).slice(0, 100),
    warnings: Array.from(new Set(warnings)).slice(0, 100)
  };
}

export const previewMigration = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = PreviewMigrationInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Migration preview input is invalid.", parsed.error.flatten());
  const input = parsed.data;
  requireSyntheticSource(input);
  const classification = classifyRows(input.rows);
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const migrationRef = organizationRef.collection("migrations").doc(input.migrationId);
  const hash = requestHash(request.auth!.uid, "preview_migration", input);
  return db.runTransaction(async (transaction) => {
    const membership = await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "organization.export.manage");
    await requireFeatureEnabled(transaction, organizationRef, "migration");
    if (!membership.roles.some((role) => adminRoles.has(role))) throw new HttpsError("permission-denied", "Only organization administrators may preview migrations.");
    const existing = await transaction.get(migrationRef);
    if (existing.exists) throw new HttpsError("already-exists", "This migration preview identifier has already been used.");
    transaction.create(migrationRef, {
      organizationId: input.organizationId,
      migrationId: input.migrationId,
      sourceType: input.sourceType,
      sourceLabel: input.sourceLabel,
      sourceHash: canonicalHash(input.rows),
      requestHash: hash,
      syntheticOnly: true,
      status: classification.errors.length ? "needs_review" : "previewed",
      revision: 1,
      counts: classification.counts,
      errors: classification.errors,
      warnings: classification.warnings,
      stagedRows: input.rows,
      createdBy: request.auth!.uid,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });
    transaction.create(organizationRef.collection("auditLogs").doc(`migration-preview-${input.migrationId}`), {
      organizationId: input.organizationId,
      category: "migration",
      action: "migration_previewed",
      actorId: request.auth!.uid,
      targetType: "migration",
      targetId: input.migrationId,
      sourceHash: canonicalHash(input.rows),
      createdAt: FieldValue.serverTimestamp()
    });
    return { migrationId: input.migrationId, status: classification.errors.length ? "needs_review" : "previewed", revision: 1, ...classification };
  });
});

export const reviewMigration = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = ReviewMigrationInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Migration review input is invalid.", parsed.error.flatten());
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const migrationRef = organizationRef.collection("migrations").doc(input.migrationId);
  const operationRef = organizationRef.collection("migrationOperations").doc(input.idempotencyKey);
  const command = "review_migration";
  const hash = requestHash(request.auth!.uid, command, input);
  return db.runTransaction(async (transaction) => {
    const membership = await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "organization.export.manage");
    await requireFeatureEnabled(transaction, organizationRef, "migration");
    if (!membership.roles.some((role) => adminRoles.has(role))) throw new HttpsError("permission-denied", "Only organization administrators may review migrations.");
    const [migration, existingOperation] = await Promise.all([transaction.get(migrationRef), transaction.get(operationRef)]);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: request.auth!.uid, command, requestHash: hash }); return existingOperation.get("result") as Record<string, unknown>; }
    if (!migration.exists) throw new HttpsError("not-found", "Migration preview not found.");
    if (migration.get("revision") !== input.expectedRevision) throw new HttpsError("aborted", "Migration preview changed; reload it before reviewing.");
    if (migration.get("status") !== "previewed") throw new HttpsError("failed-precondition", "Only a clean synthetic preview can be approved for rehearsal.");
    const result = { migrationId: input.migrationId, status: input.decision === "approve_rehearsal" ? "approved_for_rehearsal" : "rejected", revision: input.expectedRevision + 1 };
    transaction.update(migrationRef, { status: result.status, revision: result.revision, reviewedBy: request.auth!.uid, reviewReason: input.reason, reviewedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`migration-review-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "migration", action: "migration_reviewed", actorId: request.auth!.uid, targetType: "migration", targetId: input.migrationId, decision: input.decision, createdAt: FieldValue.serverTimestamp() });
    return result;
  });
});

export const executeMigrationRehearsal = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = MigrationExecutionInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Migration execution input is invalid.", parsed.error.flatten());
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const migrationRef = organizationRef.collection("migrations").doc(input.migrationId);
  const operationRef = organizationRef.collection("migrationOperations").doc(input.idempotencyKey);
  const command = "execute_migration_rehearsal";
  const hash = requestHash(request.auth!.uid, command, input);
  return db.runTransaction(async (transaction) => {
    const membership = await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "organization.export.manage");
    await requireFeatureEnabled(transaction, organizationRef, "migration");
    if (!membership.roles.some((role) => adminRoles.has(role))) throw new HttpsError("permission-denied", "Only organization administrators may execute migration rehearsals.");
    const [migration, existingOperation] = await Promise.all([transaction.get(migrationRef), transaction.get(operationRef)]);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: request.auth!.uid, command, requestHash: hash }); return existingOperation.get("result") as Record<string, unknown>; }
    if (!migration.exists || migration.get("syntheticOnly") !== true) throw new HttpsError("not-found", "Synthetic migration rehearsal not found.");
    if (Number(migration.get("revision") ?? 0) !== input.expectedRevision) throw new HttpsError("aborted", "The migration rehearsal changed; reload its checkpoint before executing the next batch.");
    if (migration.get("status") !== "approved_for_rehearsal" && migration.get("status") !== "rehearsal_in_progress") throw new HttpsError("failed-precondition", "Only an approved synthetic rehearsal can be executed.");
    const rows = Array.isArray(migration.get("stagedRows")) ? migration.get("stagedRows") as MigrationRow[] : [];
    const cursor = Number(migration.get("executionCursor") ?? 0);
    if (cursor > rows.length) throw new HttpsError("failed-precondition", "The rehearsal checkpoint is invalid.");
    const batch = rows.slice(cursor, cursor + input.batchSize);
    const runId = String(migration.get("runId") ?? input.migrationId);
    for (let index = 0; index < batch.length; index += 1) {
      const rowIndex = cursor + index;
      const row = batch[index];
      if (!row) throw new HttpsError("internal", "The synthetic rehearsal batch is invalid.");
      transaction.set(organizationRef.collection("migrationRehearsalRecords").doc(`${input.migrationId}-${rowIndex}`), {
        organizationId: input.organizationId,
        migrationId: input.migrationId,
        runId,
        rowIndex,
        sourceExternalId: row.externalId,
        entity: row.entity,
        normalizedRow: row,
        status: "rehearsal_imported",
        syntheticOnly: true,
        authorizationGranted: false,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      }, { merge: true });
    }
    const nextCursor = cursor + batch.length;
    const status = nextCursor >= rows.length ? "rehearsal_completed" : "rehearsal_in_progress";
    const result = { migrationId: input.migrationId, runId, status, revision: input.expectedRevision + 1, processed: batch.length, completed: nextCursor, remaining: rows.length - nextCursor };
    transaction.update(migrationRef, { status, revision: result.revision, runId, executionCursor: nextCursor, executedCount: nextCursor, updatedAt: FieldValue.serverTimestamp() });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`migration-execute-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "migration", action: "migration_rehearsal_batch_executed", actorId: request.auth!.uid, targetType: "migration", targetId: input.migrationId, runId, processed: batch.length, completed: nextCursor, createdAt: FieldValue.serverTimestamp() });
    return result;
  });
});

export const rollbackMigrationRehearsal = onCall(callableOptions, async (request) => {
  requireVerifiedRequest(request);
  const parsed = MigrationRollbackInputSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Migration rollback input is invalid.", parsed.error.flatten());
  const input = parsed.data;
  const db = getFirestore();
  const organizationRef = db.collection("organizations").doc(input.organizationId);
  const migrationRef = organizationRef.collection("migrations").doc(input.migrationId);
  const operationRef = organizationRef.collection("migrationOperations").doc(input.idempotencyKey);
  const command = "rollback_migration_rehearsal";
  const hash = requestHash(request.auth!.uid, command, input);
  return db.runTransaction(async (transaction) => {
    const membership = await requireActiveMembership(transaction, organizationRef.collection("members").doc(request.auth!.uid), "organization.export.manage");
    await requireFeatureEnabled(transaction, organizationRef, "migration");
    if (!membership.roles.some((role) => adminRoles.has(role))) throw new HttpsError("permission-denied", "Only organization administrators may roll back migration rehearsals.");
    const [migration, existingOperation] = await Promise.all([transaction.get(migrationRef), transaction.get(operationRef)]);
    if (existingOperation.exists) { assertIdempotentReplay(existingOperation, { actorId: request.auth!.uid, command, requestHash: hash }); return existingOperation.get("result") as Record<string, unknown>; }
    if (!migration.exists || migration.get("syntheticOnly") !== true) throw new HttpsError("not-found", "Synthetic migration rehearsal not found.");
    if (Number(migration.get("revision") ?? 0) !== input.expectedRevision) throw new HttpsError("aborted", "The migration rehearsal changed; reload its checkpoint before rolling back.");
    if (!["rehearsal_in_progress", "rehearsal_completed"].includes(String(migration.get("status")))) throw new HttpsError("failed-precondition", "Only an active synthetic rehearsal can be rolled back.");
    const records = await transaction.get(organizationRef.collection("migrationRehearsalRecords").where("migrationId", "==", input.migrationId).limit(500));
    for (const record of records.docs) transaction.update(record.ref, { status: "rolled_back", rollbackReason: input.reason, rolledBackBy: request.auth!.uid, rolledBackAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    const result = { migrationId: input.migrationId, status: "rehearsal_rolled_back", revision: input.expectedRevision + 1, compensatedRecords: records.size };
    transaction.update(migrationRef, { status: result.status, revision: result.revision, updatedAt: FieldValue.serverTimestamp(), rolledBackBy: request.auth!.uid, rollbackReason: input.reason, rolledBackAt: FieldValue.serverTimestamp() });
    transaction.create(operationRef, { organizationId: input.organizationId, command, requestHash: hash, actorId: request.auth!.uid, result, createdAt: FieldValue.serverTimestamp() });
    transaction.create(organizationRef.collection("auditLogs").doc(`migration-rollback-${input.idempotencyKey}`), { organizationId: input.organizationId, category: "migration", action: "migration_rehearsal_rolled_back", actorId: request.auth!.uid, targetType: "migration", targetId: input.migrationId, compensatedRecords: records.size, reason: input.reason, createdAt: FieldValue.serverTimestamp() });
    return result;
  });
});

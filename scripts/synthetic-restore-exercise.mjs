import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

import { buildStagingFixture } from "./staging-fixtures.mjs";

export const localRestoreProject = "demo-griggs-kids-restore";
export const sourceOrganizationId = "synthetic-backup-source";
export const restoreOrganizationId = "synthetic-backup-restore";
export const restoreConfirmation = "I_UNDERSTAND_LOCAL_SYNTHETIC_RESTORE";

function requireLocalEnvironment(env = process.env) {
  const project = env.GCLOUD_PROJECT ?? env.GOOGLE_CLOUD_PROJECT;
  assert.equal(project, localRestoreProject, "Restore exercise requires the demo-only restore project.");
  assert(env.FIRESTORE_EMULATOR_HOST, "Restore exercise requires FIRESTORE_EMULATOR_HOST.");
  assert.equal(env.SYNTHETIC_RESTORE_CONFIRM, restoreConfirmation,
    `Set SYNTHETIC_RESTORE_CONFIRM=${restoreConfirmation} to continue.`);
  for (const [key, value] of Object.entries(env)) {
    if (value && (key.endsWith("_EMULATOR_HOST") && key !== "FIRESTORE_EMULATOR_HOST")) {
      assert(key === "FIREBASE_AUTH_EMULATOR_HOST" || key === "FIREBASE_STORAGE_EMULATOR_HOST",
        `Unexpected emulator configuration: ${key}`);
    }
  }
}

function encode(value) {
  if (value instanceof Date) return { __type: "timestamp", value: value.toISOString() };
  if (value && typeof value.toDate === "function") return { __type: "timestamp", value: value.toDate().toISOString() };
  if (Array.isArray(value)) return value.map(encode);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, encode(item)]));
  }
  return value;
}

function decode(value) {
  if (Array.isArray(value)) return value.map(decode);
  if (value && typeof value === "object" && value.__type === "timestamp") return new Date(value.value);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, decode(item)]));
  return value;
}

function replaceOrganization(value, from, to) {
  if (typeof value === "string") return value === from ? to : value;
  if (Array.isArray(value)) return value.map((item) => replaceOrganization(item, from, to));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replaceOrganization(item, from, to)]));
  return value;
}

export function canonicalDocuments(documents) {
  return documents
    .map(({ path, data }) => ({ path, data: encode(data) }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

export function documentChecksum(documents) {
  return createHash("sha256").update(JSON.stringify(canonicalDocuments(documents))).digest("hex");
}

export function restorePlan(sourceDocuments) {
  return sourceDocuments.map(({ path, data }) => ({
    path: path.replace(`organizations/${sourceOrganizationId}`, `organizations/${restoreOrganizationId}`),
    data: replaceOrganization(data, sourceOrganizationId, restoreOrganizationId)
  }));
}

async function writeDocuments(db, documents) {
  for (let offset = 0; offset < documents.length; offset += 400) {
    const batch = db.batch();
    for (const document of documents.slice(offset, offset + 400)) batch.set(db.doc(document.path), document.data);
    await batch.commit();
  }
}

async function readDocuments(db, documents) {
  return Promise.all(documents.map(async ({ path }) => {
    const snapshot = await db.doc(path).get();
    assert(snapshot.exists, `Missing restored document: ${path}`);
    return { path, data: snapshot.data() };
  }));
}

async function deleteOrganization(db, organizationId) {
  await db.recursiveDelete(db.collection("organizations").doc(organizationId));
}

export async function runSyntheticRestoreExercise(env = process.env) {
  requireLocalEnvironment(env);
  const createdAt = new Date("2026-12-14T12:00:00.000Z");
  const sourceDocuments = buildStagingFixture(createdAt, {
    organizationId: sourceOrganizationId,
    fixtureLabel: "restore-source",
    seedVersion: "synthetic-restore-v1"
  });
  const plan = restorePlan(sourceDocuments);
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "griggs-kids-restore-"));
  const backupPath = join(temporaryDirectory, "synthetic-backup.json");
  const backup = { schemaVersion: 1, project: localRestoreProject, synthetic: true, documents: canonicalDocuments(sourceDocuments) };
  await writeFile(backupPath, JSON.stringify(backup), { mode: 0o600 });

  const app = initializeApp({ projectId: localRestoreProject }, "synthetic-restore-exercise");
  const db = getFirestore(app);
  try {
    await deleteOrganization(db, sourceOrganizationId);
    await deleteOrganization(db, restoreOrganizationId);
    await writeDocuments(db, sourceDocuments);

    const sourceRead = await readDocuments(db, sourceDocuments);
    const sourceBackup = JSON.parse(await readFile(backupPath, "utf8"));
    assert.equal(sourceBackup.project, localRestoreProject);
    assert.equal(sourceBackup.synthetic, true);
    assert.equal(documentChecksum(sourceRead), documentChecksum(sourceDocuments));

    const interruptedAt = Math.floor(plan.length / 2);
    await writeDocuments(db, plan.slice(0, interruptedAt));
    await writeDocuments(db, plan);
    await writeDocuments(db, plan); // idempotent replay must not change the result.

    const restoredRead = await readDocuments(db, plan);
    const expectedRestored = plan.map(({ path, data }) => ({ path, data: decode(encode(data)) }));
    assert.equal(documentChecksum(restoredRead), documentChecksum(expectedRestored));
    const restoredOrganization = await db.doc(`organizations/${restoreOrganizationId}`).get();
    assert.equal(restoredOrganization.get("synthetic"), true);
    assert.equal(restoredOrganization.get("seedVersion"), "synthetic-restore-v1");
    const audit = await db.doc(`organizations/${restoreOrganizationId}/auditLogs/synthetic-bootstrap-v1`).get();
    assert.equal(audit.exists, true);
    assert.equal(audit.get("details").externalDelivery, false);

    return {
      status: "synthetic restore exercise passed",
      project: localRestoreProject,
      sourceOrganization: sourceOrganizationId,
      restoreOrganization: restoreOrganizationId,
      backedUpDocuments: sourceDocuments.length,
      restoredDocuments: restoredRead.length,
      interruptedBatchResumed: true,
      idempotentReplay: true,
      checksumMatch: true,
      auditEvidencePreserved: true,
      authExported: false,
      credentialsRead: false,
      secretsPrinted: false
    };
  } finally {
    await deleteOrganization(db, sourceOrganizationId).catch(() => undefined);
    await deleteOrganization(db, restoreOrganizationId).catch(() => undefined);
    await db.terminate();
    await deleteApp(app);
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runSyntheticRestoreExercise()
    .then((result) => console.log(JSON.stringify(result)))
    .catch((error) => {
      console.error(JSON.stringify({
        status: "synthetic restore exercise stopped",
        code: error?.code ?? "RESTORE_EXERCISE_FAILED",
        message: error instanceof Error ? error.message : "Unknown restore exercise error",
        credentialsRead: false,
        secretsPrinted: false
      }));
      process.exitCode = 1;
    });
}

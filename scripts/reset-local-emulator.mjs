import assert from 'node:assert/strict';

import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

import {
  localOrganizationId,
  localProject,
  provisionLocalEmulator
} from './provision-local-emulator.mjs';

const confirmation = process.argv.slice(2).includes('--confirm');
assert(confirmation, 'This command is destructive to local synthetic data. Re-run with --confirm.');
assert(process.env.FIREBASE_AUTH_EMULATOR_HOST, 'FIREBASE_AUTH_EMULATOR_HOST must point to the local Auth emulator.');
assert(process.env.FIRESTORE_EMULATOR_HOST, 'FIRESTORE_EMULATOR_HOST must point to the local Firestore emulator.');
assert(
  process.env.GCLOUD_PROJECT === localProject || process.env.GOOGLE_CLOUD_PROJECT === localProject,
  `Local reset requires the demo-only project ${localProject}.`
);
assert(!process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS || process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === 'true', 'Refusing a non-emulator reset.');

const app = initializeApp({ projectId: localProject }, 'synthetic-local-reset');
const db = getFirestore(app);

async function clearFirestore() {
  const response = await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${localProject}/databases/(default)/documents`,
    { method: 'DELETE' }
  );
  assert(response.ok, `Firestore emulator reset failed with HTTP ${response.status}.`);
}

async function clearAuth() {
  const response = await fetch(
    `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${localProject}/accounts`,
    { method: 'DELETE' }
  );
  assert(response.ok, `Auth emulator reset failed with HTTP ${response.status}.`);
}

async function clearStorage() {
  const host = process.env.FIREBASE_STORAGE_EMULATOR_HOST ?? '127.0.0.1:9199';
  const bucket = `${localProject}.firebasestorage.app`;
  const response = await fetch(
    `http://${host}/emulator/v1/projects/${localProject}/buckets/${bucket}/o`,
    { method: 'DELETE' }
  );
  assert(response.ok || response.status === 404, `Storage emulator reset failed with HTTP ${response.status}.`);
}

try {
  await Promise.all([clearFirestore(), clearAuth(), clearStorage()]);
  // Re-seed the same bounded fixture so a running local UI can reconnect to a known state.
  process.env.GCLOUD_PROJECT = localProject;
  process.env.GOOGLE_CLOUD_PROJECT = localProject;
  await provisionLocalEmulator();
  console.log(JSON.stringify({ status: 'local synthetic fixture reset', project: localProject, organizationId: localOrganizationId, documents: 172, secretsPrinted: false }));
} finally {
  await db.terminate();
  await deleteApp(app);
}

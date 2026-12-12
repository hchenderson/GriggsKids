import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readFile, realpath } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

import { buildStagingFixture, makeSyntheticAccounts } from './staging-fixtures.mjs';

export const localProject = 'demo-griggs-kids-local';
export const localOrganizationId = 'synthetic-griggs-local';
export const localSeedVersion = 'synthetic-local-v2';
const acceptedLocalSeedVersions = new Set([localSeedVersion, 'synthetic-local-v1']);
export const localAccounts = makeSyntheticAccounts('synthetic-local', 'local');

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const localAccessPath = resolve(root, '.local-emulator-access.local');

function assertEmulatorEnvironment() {
  assert(
    process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.FIRESTORE_EMULATOR_HOST,
    'Local provisioning requires the Auth and Firestore emulators.'
  );
  assert(
    process.env.GCLOUD_PROJECT === localProject || process.env.GOOGLE_CLOUD_PROJECT === localProject,
    'Local provisioning requires the demo-only local project.'
  );
}

async function readOrCreateAccessManifest(auth) {
  const users = await auth.listUsers(1000);
  assert(
    users.users.every((user) => localAccounts.some((account) => account.uid === user.uid && account.email === user.email)),
    'Unexpected local Auth user; refuse to overwrite or reset it.'
  );

  try {
    const info = await lstat(localAccessPath);
    assert(info.isFile() && !info.isSymbolicLink() && (info.mode & 0o777) === 0o600, 'Local credential file must be a regular 0600 file.');
    assert(await realpath(localAccessPath) === localAccessPath, 'Local credential file must stay in the repository.');
    const access = JSON.parse(await readFile(localAccessPath, 'utf8'));
    assert(
      access.project === localProject &&
        access.organizationId === localOrganizationId &&
        acceptedLocalSeedVersions.has(access.seedVersion),
      'Wrong local credential scope.'
    );
    assert(
      access.accounts.length === localAccounts.length &&
        localAccounts.every((account) => access.accounts.some((saved) => saved.uid === account.uid && saved.email === account.email && /^[A-Za-z0-9_-]{43}$/.test(saved.password))),
      'Invalid local credential manifest.'
    );
    return { access, users };
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
    assert(users.users.length === 0, 'Local Auth users exist without the local credential manifest; stop instead of rotating passwords.');
    const access = {
      project: localProject,
      organizationId: localOrganizationId,
      seedVersion: localSeedVersion,
      createdAt: new Date().toISOString(),
      accounts: localAccounts.map((account) => ({ ...account, password: randomBytes(32).toString('base64url') }))
    };
    const file = await open(localAccessPath, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    try {
      await file.writeFile(JSON.stringify(access, null, 2));
      await file.sync();
    } finally {
      await file.close();
    }
    return { access, users };
  }
}

export async function provisionLocalEmulator() {
  assertEmulatorEnvironment();
  const app = initializeApp({ projectId: localProject }, 'synthetic-local-provisioner');
  const auth = getAuth(app);
  const db = getFirestore(app);
  try {
    const { access, users } = await readOrCreateAccessManifest(auth);
    const org = db.collection('organizations').doc(localOrganizationId);
    const existing = await org.get();
    if (!existing.exists) {
      const fixture = buildStagingFixture(new Date(access.createdAt), {
        accounts: localAccounts,
        fixtureLabel: 'local',
        organizationId: localOrganizationId,
      seedVersion: localSeedVersion
      });
    assert(fixture.length === 179, 'Unexpected local fixture size.');
      const batch = db.batch();
      for (const document of fixture) batch.create(db.doc(document.path), document.data);
      await batch.commit();
    } else {
      assert(existing.get('seedVersion') === localSeedVersion && existing.get('synthetic') === true, 'Existing local organization is not the expected fixture.');
      const audit = await org.collection('auditLogs').doc('synthetic-bootstrap-v1').get();
      assert(audit.exists && audit.get('seedVersion') === localSeedVersion, 'Local fixture is incomplete; stop instead of overwriting it.');
    }

    for (const account of access.accounts) {
      if (!users.users.some((user) => user.uid === account.uid)) {
        await auth.createUser({ uid: account.uid, email: account.email, password: account.password, emailVerified: true, displayName: `SYNTHETIC ${account.label}` });
      }
    }
    return {
      project: localProject,
      organizationId: localOrganizationId,
      accounts: localAccounts.map(({ label, email, roles }) => ({ label, email, roles })),
      credentialFile: localAccessPath,
      mode: '0600',
      documents: 179,
      secretsPrinted: false
    };
  } finally {
    await db.terminate();
    await deleteApp(app);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  provisionLocalEmulator()
    .then((result) => console.log(JSON.stringify({ status: 'local emulator fixture ready', ...result })))
    .catch((error) => {
      console.error(JSON.stringify({ status: 'local provisioning stopped', message: error instanceof Error ? error.message : 'Unknown local provisioning error', secretsPrinted: false }));
      process.exitCode = 1;
    });
}

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readFile, realpath } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { createStagingOperator } from './staging-operator.mjs';
import { accounts, buildStagingFixture, organizationId, planStagingAccounts, seedVersion, stagingProject, validateStagingTarget } from './staging-fixtures.mjs';
import { assertCredentialHandlingEnvironment, serializeSafeOutput } from './safe-output.mjs';
import { safeDiagnosticFailure } from './diagnostic-safety.mjs';

async function main() {
const args = process.argv.slice(2);
const apply = args.includes('--apply');
const project = args.find(arg => arg.startsWith('--project='))?.slice('--project='.length);
assert(args.every(arg => arg === '--apply' || arg === `--project=${stagingProject}`), 'Unknown or unauthorized argument');
validateStagingTarget(project);
if (apply) assertCredentialHandlingEnvironment();
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const accessPath = resolve(root, 'staging-access.local');

if (!apply) {
  console.log(serializeSafeOutput({ mode: 'dry-run', project, organizationId, documents: buildStagingFixture().length,
    accounts: accounts.map(({ label, email }) => ({ label, email })), passwordDestination: accessPath,
    warnings: ['Synthetic only. No external communications.', 'Existing records are never overwritten.',
      'Synthetic verified-email accounts do not test email delivery. Pending has no membership.'] }, null, 2));
} else {
  // Use the operator CLI identity explicitly, never an unrelated ADC quota project or a key file.
  // Admin Auth reads this process-local override independently of Firestore's OAuth client.
  process.env.GOOGLE_CLOUD_QUOTA_PROJECT = project;
  const { db, credential } = createStagingOperator(project);
  const app = initializeApp({ projectId: project, credential }, 'synthetic-staging-provisioner');
  try {
    const auth = getAuth(app);
    const orgRef = db.collection('organizations').doc(organizationId);
    const rootCollections = await db.listCollections();
    assert(rootCollections.every(collection => collection.id === 'organizations'), 'Unexpected staging collections; inspect manually');
    const organizations = await db.collection('organizations').limit(2).get();
    assert(organizations.docs.every(doc => doc.id === organizationId && doc.get('seedVersion') === seedVersion && doc.get('synthetic') === true),
      'Existing non-fixture organization; refusing to modify');
    const users = await auth.listUsers(100);
    const accountsToCreate = planStagingAccounts(users.users, users.pageToken);

    let access;
    try {
      const info = await lstat(accessPath);
      assert(info.isFile() && !info.isSymbolicLink() && (info.mode & 0o777) === 0o600 && info.uid === process.getuid(), 'Unsafe credential-file owner/mode/type');
      assert(await realpath(accessPath) === accessPath, 'Credential file must not resolve outside the repository');
      access = JSON.parse(await readFile(accessPath, 'utf8'));
      assert(access.project === project && access.organizationId === organizationId && access.seedVersion === seedVersion, 'Wrong credential-file scope');
      assert(access.accounts.length === accounts.length && accounts.every(account => access.accounts.some(saved => saved.uid === account.uid && saved.email === account.email
        && /^[A-Za-z0-9_-]{43}$/.test(saved.password))), 'Invalid credential manifest');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      assert(users.users.length === 0 && organizations.empty, 'Existing fixture without credentials: do not reset accounts; use an explicit recovery procedure');
      access = { project, organizationId, seedVersion, createdAt: new Date().toISOString(),
        accounts: accounts.map(account => ({ ...account, password: randomBytes(32).toString('base64url') })) };
      const file = await open(accessPath, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
      try { await file.writeFile(JSON.stringify(access, null, 2)); await file.sync(); } finally { await file.close(); }
    }
    // Atomically create records first; only then provision their explicit Auth identities.
    // Clients cannot choose Auth UIDs or create grants. A retry never resets a
    // password, re-enables a disabled user or overwrites a changed ministry record.
    const existing = await orgRef.get();
    if (!existing.exists) {
      const fixture = buildStagingFixture(new Date(access.createdAt));
      const batch = db.batch();
      for (const document of fixture) batch.create(db.doc(document.path), document.data);
      await batch.commit();
    } else {
      const audit = await orgRef.collection('auditLogs').doc('synthetic-bootstrap-v1').get();
      assert(existing.get('seedVersion') === seedVersion && audit.get('seedVersion') === seedVersion, 'Incomplete or unknown fixture; inspect manually');
    }
    // Additive module fixtures are safe to reconcile after the original bounded
    // seed. Never overwrite an existing ministry record, even in staging.
    const additiveFixture = buildStagingFixture(new Date(access.createdAt)).filter(document =>
      /\/volunteers\/|\/volunteerScheduleTemplates\/|\/volunteerAssignments\/|\/communityPosts\//.test(document.path));
    const missingAdditiveDocs = [];
    for (const document of additiveFixture) {
      const reference = db.doc(document.path);
      if (!(await reference.get()).exists) missingAdditiveDocs.push({ reference, document });
    }
    if (missingAdditiveDocs.length) {
      const batch = db.batch();
      for (const { reference, document } of missingAdditiveDocs) batch.create(reference, document.data);
      await batch.commit();
    }
    for (const account of access.accounts) {
      if (accountsToCreate.some(missing => missing.uid === account.uid)) await auth.createUser({ uid: account.uid, email: account.email,
        password: account.password, emailVerified: true, disabled: false, displayName: `SYNTHETIC ${account.label}` });
    }
    console.log(serializeSafeOutput({ project, organizationId, status: 'synthetic fixture provisioned',
      accounts: accounts.length, credentialFile: accessPath, mode: '0600', secretsPrinted: false,
      externalMessagesSent: 0, addedVolunteerFixtureDocuments: missingAdditiveDocs.filter(({ document }) => /\/volunteers\/|\/volunteerScheduleTemplates\/|\/volunteerAssignments\//.test(document.path)).length,
      addedCommunityFixtureDocuments: missingAdditiveDocs.filter(({ document }) => /\/communityPosts\//.test(document.path)).length,
      warning: 'Not a verified operational deployment. Keep credentials private.' }));
  } finally { await db.terminate(); await deleteApp(app); }
}
}

main().catch(error => {
  // SDK error causes can contain authenticated HTTP request headers. Never dump them.
  console.error(serializeSafeOutput(safeDiagnosticFailure('provisioning stopped', error)));
  process.exitCode = 1;
});

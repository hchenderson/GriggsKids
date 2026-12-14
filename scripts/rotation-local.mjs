import { unlink } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { organizationId, seedVersion, accounts as expectedAccounts } from './staging-fixtures.mjs';
import { readProtectedJson, validateRotationState, writeProtectedJson } from './rotation-recovery.mjs';

export async function loadAccessManifest(accessPath, project) {
  const access = await readProtectedJson(accessPath);
  if (access.project !== project || access.organizationId !== organizationId || access.seedVersion !== seedVersion ||
      !Array.isArray(access.accounts) || access.accounts.length !== expectedAccounts.length ||
      !expectedAccounts.every((account) => access.accounts.some((saved) => saved.uid === account.uid && saved.email === account.email &&
        typeof saved.password === 'string' && /^[A-Za-z0-9_-]{43}$/.test(saved.password)))) {
    throw new Error('Access manifest is not the expected synthetic staging manifest.');
  }
  return access;
}

export function createRecoveryDocument(access, project) {
  return { schemaVersion: 1, project, organizationId, seedVersion, createdAt: new Date().toISOString(),
    accounts: access.accounts.map((account) => ({ uid: account.uid, email: account.email, label: account.label,
      password: randomBytes(32).toString('base64url'), status: 'pending' })) };
}

export function validateRecoveryDocument(document, project) {
  return validateRotationState(document, { project, organizationId, seedVersion, accountDefinitions: expectedAccounts });
}

export async function persistRecoveryDocument(path, document, state) {
  const statusByUid = new Map(state.map((account) => [account.uid, account.status]));
  await writeProtectedJson(path, { ...document,
    accounts: document.accounts.map((account) => ({ ...account, status: statusByUid.get(account.uid) ?? account.status })) });
}

export async function commitRecovery({ accessPath, recoveryPath, access, recovery }) {
  const passwordByUid = new Map(recovery.accounts.map((account) => [account.uid, account.password]));
  const committedAccounts = access.accounts.map((account) => ({ ...account, password: passwordByUid.get(account.uid) }));
  await writeProtectedJson(accessPath, { ...access, rotatedAt: new Date().toISOString(), accounts: committedAccounts });
  await unlink(recoveryPath);
}

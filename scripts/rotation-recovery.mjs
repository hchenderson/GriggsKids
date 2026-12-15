import { randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { chmod, open, lstat, readFile, rename } from 'node:fs/promises';

export const rotationRecoverySuffix = '.rotation-recovery.local';
export const rotationStatuses = new Set(['pending', 'password-updated', 'revoked', 'unknown', 'disabled']);

function assertOwnerOnlyFile(info, path) {
  if (!info.isFile() || info.isSymbolicLink() || (info.mode & 0o777) !== 0o600 || info.uid !== process.getuid()) {
    throw new Error(`Unsafe rotation state file: ${path}`);
  }
}

export async function assertProtectedFile(path) {
  const info = await lstat(path);
  assertOwnerOnlyFile(info, path);
  return info;
}

export async function writeProtectedJson(path, value) {
  const temporaryPath = `${path}.next-${process.pid}-${randomBytes(6).toString('hex')}.local`;
  const file = await open(temporaryPath, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try {
    await file.writeFile(JSON.stringify(value, null, 2));
    await file.sync();
  } finally {
    await file.close();
  }
  await chmod(temporaryPath, 0o600);
  await assertProtectedFile(temporaryPath);
  await rename(temporaryPath, path);
  await assertProtectedFile(path);
}

export async function readProtectedJson(path) {
  await assertProtectedFile(path);
  return JSON.parse(await readFile(path, 'utf8'));
}

export function rotationRecoveryPath(accessPath) {
  return `${accessPath}${rotationRecoverySuffix}`;
}

export function validateRotationState(state, { project, organizationId, seedVersion, accountDefinitions }) {
  if (!state || state.schemaVersion !== 1 || state.project !== project ||
      state.organizationId !== organizationId || state.seedVersion !== seedVersion ||
      !Array.isArray(state.accounts) || state.accounts.length !== accountDefinitions.length) {
    throw new Error('Rotation recovery state is not the expected synthetic staging state.');
  }
  for (const expected of accountDefinitions) {
    const actual = state.accounts.find((account) => account.uid === expected.uid && account.email === expected.email);
    if (!actual || typeof actual.password !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(actual.password) ||
        !rotationStatuses.has(actual.status)) {
      throw new Error('Rotation recovery state failed its synthetic account validation.');
    }
  }
  return state;
}

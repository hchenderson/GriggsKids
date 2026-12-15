import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  assertProtectedFile,
  readProtectedJson,
  rotationRecoveryPath,
  writeProtectedJson
} from './rotation-recovery.mjs';

test('rotation recovery helpers load and perform protected native Node file I/O', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'griggs-rotation-smoke-'));
  const accessPath = join(directory, 'synthetic-access.local');
  const recoveryPath = rotationRecoveryPath(accessPath);
  try {
    await writeProtectedJson(recoveryPath, { schemaVersion: 1, synthetic: true });
    const metadata = await readProtectedJson(recoveryPath);
    assert.deepEqual(metadata, { schemaVersion: 1, synthetic: true });
    const info = await assertProtectedFile(recoveryPath);
    assert.equal(info.mode & 0o777, 0o600);
    assert.match(await readFile(recoveryPath, 'utf8'), /"synthetic": true/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

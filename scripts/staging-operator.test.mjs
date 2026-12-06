import { describe, expect, it, vi } from 'vitest';
import { createStagingOperator } from './staging-operator.mjs';
import { stagingProject } from './staging-fixtures.mjs';

describe('operator SDK authentication', () => {
  it('constructs a real Firestore client and shares only an in-memory scoped OAuth credential', async () => {
    const readToken = vi.fn(async () => 'synthetic-not-a-real-access-token');
    const { db, credential, authClient } = createStagingOperator(stagingProject, readToken);
    try {
      expect(db.projectId).toBe(stagingProject);
      expect(db.databaseId).toBe('(default)');
      expect(authClient.quotaProjectId).toBe(stagingProject);
      expect(readToken).not.toHaveBeenCalled();
      expect((await authClient.getRequestHeaders()).get('authorization')).toBe('Bearer synthetic-not-a-real-access-token');
      expect((await credential.getAccessToken()).access_token).toBe('synthetic-not-a-real-access-token');
      expect(readToken).toHaveBeenCalledTimes(1);
    } finally { await db.terminate(); }
  });
  it('refuses another project before asking for credentials', () => {
    const readToken = vi.fn();
    expect(() => createStagingOperator('unrelated-project', readToken)).toThrow();
    expect(readToken).not.toHaveBeenCalled();
  });
  it('fails closed on empty or malformed CLI credential output', async () => {
    for (const value of ['', 'contains whitespace']) {
      const { db, credential } = createStagingOperator(stagingProject, () => value);
      try { await expect(credential.getAccessToken()).rejects.toThrow('Operator authentication is unavailable.'); }
      finally { await db.terminate(); }
    }
  });
});

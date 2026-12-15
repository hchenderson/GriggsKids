import { describe, expect, it, vi } from 'vitest';
import { buildOperatorTokenArgs, createStagingOperator, stagingRotationServiceAccount } from './staging-operator.mjs';
import { stagingProject } from './staging-fixtures.mjs';

const serviceAccount = stagingRotationServiceAccount;

describe('operator SDK authentication', () => {
  it('constructs a real Firestore client and shares only an in-memory scoped OAuth credential', async () => {
    const readToken = vi.fn(async () => 'synthetic-not-a-real-access-token');
    const { db, credential, authClient, serviceAccount: target } = createStagingOperator(stagingProject, { readToken, serviceAccount });
    try {
      expect(db.projectId).toBe(stagingProject);
      expect(db.databaseId).toBe('(default)');
      expect(authClient.quotaProjectId).toBe(stagingProject);
    expect(target).toBe(serviceAccount);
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
      const { db, credential } = createStagingOperator(stagingProject, { readToken: () => value, serviceAccount });
      try { await expect(credential.getAccessToken()).rejects.toThrow('Operator authentication is unavailable.'); }
      finally { await db.terminate(); }
    }
  });

  it('requires an explicit Griggs Kids impersonation target', () => {
    expect(() => createStagingOperator(stagingProject, { readToken: async () => 'synthetic' }))
      .toThrow('approved Griggs Kids impersonation target');
  });

  it('rejects the retired service-account identity', () => {
    expect(() => createStagingOperator(stagingProject, {
      readToken: async () => 'synthetic',
      serviceAccount: 'griggs-staging-credential-rotation@griggskids-abe36.iam.gserviceaccount.com'
    })).toThrow();
  });

  it('requires the named isolated configuration', async () => {
    const { db, credential } = createStagingOperator(stagingProject, {
      serviceAccount,
      readToken: () => { const error = new Error('configuration missing'); error.code = 'ROTATION_CONFIGURATION_MISSING'; throw error; }
    });
    try { await expect(credential.getAccessToken()).rejects.toMatchObject({ code: 'ROTATION_CONFIGURATION_MISSING' }); }
    finally { await db.terminate(); }
  });

  it('builds the owner-confirmed gcloud command with explicit project and billing project', () => {
    expect(buildOperatorTokenArgs(stagingProject, serviceAccount, 'griggskids-rotation')).toEqual([
      '--configuration', 'griggskids-rotation',
      'auth', 'print-access-token',
      '--impersonate-service-account', serviceAccount,
      '--project', stagingProject,
      '--billing-project', stagingProject,
      '--quiet'
    ]);
  });
});

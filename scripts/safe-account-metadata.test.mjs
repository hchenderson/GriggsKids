import { describe, expect, it } from 'vitest';

import { summarizeAccountMetadata } from './safe-account-metadata.mjs';

describe('safe synthetic account metadata', () => {
  it('projects only allowlisted fields and drops credential canaries', () => {
    const canary = 'CANARY-auth-response-password-token';
    const summary = summarizeAccountMetadata(
      { label: 'owner', uid: 'synthetic-owner', email: 'owner@example.invalid' },
      {
        uid: 'synthetic-owner',
        email: 'owner@example.invalid',
        emailVerified: true,
        disabled: false,
        passwordHash: canary,
        passwordSalt: canary,
        tokensValidAfterTime: canary,
        customClaims: { secret: canary }
      }
    );
    const output = JSON.stringify(summary);
    expect(output).not.toContain(canary);
    expect(summary).toEqual({
      label: 'owner',
      uid: 'synthetic-owner',
      uidMatches: true,
      emailMatches: true,
      emailVerified: true,
      disabled: false,
      refreshTokensValidAfterTime: null
    });
  });

  it('projects only a normalized refresh-token revocation timestamp', () => {
    const summary = summarizeAccountMetadata(
      { label: 'owner', uid: 'synthetic-owner', email: 'owner@example.invalid' },
      { uid: 'synthetic-owner', email: 'owner@example.invalid', emailVerified: true, disabled: false,
        tokensValidAfterTime: '2026-12-13T22:00:00.000Z', passwordHash: 'not-output' }
    );
    expect(summary.refreshTokensValidAfterTime).toBe('2026-12-13T22:00:00.000Z');
  });
});

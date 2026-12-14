import { describe, expect, it } from 'vitest';

import { assertCredentialHandlingEnvironment, serializeSafeOutput } from './safe-output.mjs';

describe('credential-safe terminal output', () => {
  it('rejects credential-bearing fields before serialization', () => {
    const canary = 'CANARY-replacement-password';
    expect(() => serializeSafeOutput({ status: 'ok', password: canary })).toThrow(/Unsafe output field/);
    expect(() => serializeSafeOutput({ status: 'ok', nested: { accessToken: canary } })).toThrow(/Unsafe output field/);
  });

  it('permits only the shape used by sanitized operator reports', () => {
    const output = serializeSafeOutput({
      project: 'synthetic-project',
      rotatedAccounts: 8,
      refreshTokensRevoked: 8,
      secretsPrinted: false
    });
    expect(output).not.toContain('CANARY');
    expect(JSON.parse(output)).toMatchObject({ rotatedAccounts: 8, secretsPrinted: false });
  });

  it('fails closed when diagnostic tracing is enabled', () => {
    expect(() => assertCredentialHandlingEnvironment({ GRPC_TRACE: 'all' })).toThrow(/tracing/);
    expect(() => assertCredentialHandlingEnvironment({})).not.toThrow();
  });
});

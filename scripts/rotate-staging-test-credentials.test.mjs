import { describe, expect, it } from 'vitest';

import { buildRotationReport } from './rotate-staging-test-credentials.mjs';
import { serializeSafeOutput } from './safe-output.mjs';

describe('staging rotation output boundary', () => {
  it('contains counts only and cannot serialize credential-bearing fields', () => {
    const output = serializeSafeOutput(buildRotationReport({
      project: 'griggskids-abe36',
      organizationId: 'synthetic-griggs-staging',
      rotatedAccounts: 8,
      uniqueReplacementPasswords: true,
      refreshTokensRevoked: 8,
      replacementManifestWritten: true,
      manifestMode: '0600'
    }));
    expect(output).toContain('"secretsPrinted": false');
    expect(output).toContain('"uniqueReplacementPasswords": true');
    expect(output).not.toMatch(/"(?:password|accessToken|refreshToken|authorization)"/i);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { disableUnknownAccounts, rotateAccountsTransaction } from './rotation-transaction.mjs';

const accounts = [
  { uid: 'synthetic-a', replacementPassword: 'replacement-a' },
  { uid: 'synthetic-b', replacementPassword: 'replacement-b' }
];

const state = () => accounts.map(({ uid }) => ({ uid, status: 'pending' }));

describe('staging rotation forward-only recovery', () => {
  it('commits only after every replacement is revoked', async () => {
    const updateUser = vi.fn().mockResolvedValue(undefined);
    const revokeRefreshTokens = vi.fn().mockResolvedValue(undefined);
    const persistState = vi.fn().mockResolvedValue(undefined);
    const writeManifest = vi.fn().mockResolvedValue(undefined);
    await expect(rotateAccountsTransaction({ accounts, initialState: state(), updateUser, revokeRefreshTokens, persistState, writeManifest }))
      .resolves.toMatchObject({ rotatedAccounts: 2, refreshTokensRevoked: 2, recoveryState: 'committed', rolledBackAccounts: 0 });
    expect(writeManifest).toHaveBeenCalledOnce();
    expect(updateUser.mock.calls.map(([uid, value]) => [uid, value.password])).toEqual([
      ['synthetic-a', 'replacement-a'],
      ['synthetic-b', 'replacement-b']
    ]);
  });

  it('never restores a previous password after an interrupted update', async () => {
    const updateUser = vi.fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(Object.assign(new Error('provider failure'), { code: 'auth/internal-error' }));
    const revokeRefreshTokens = vi.fn().mockResolvedValue(undefined);
    const persistState = vi.fn().mockResolvedValue(undefined);
    await expect(rotateAccountsTransaction({ accounts, initialState: state(), updateUser, revokeRefreshTokens, persistState, writeManifest: vi.fn() }))
      .rejects.toMatchObject({ code: 'ROTATION_OUTCOME_UNKNOWN', recoveryRequired: true });
    expect(updateUser).toHaveBeenCalledTimes(2);
    expect(updateUser.mock.calls.flatMap(([, value]) => Object.values(value))).not.toContain('previous-a');
    expect(updateUser.mock.calls.flatMap(([, value]) => Object.values(value))).not.toContain('previous-b');
    expect(persistState.mock.calls.at(-1)?.[0]).toEqual([
      { uid: 'synthetic-a', status: 'revoked' },
      { uid: 'synthetic-b', status: 'unknown' }
    ]);
  });

  it('resumes a password-updated account by revoking tokens only', async () => {
    const updateUser = vi.fn().mockResolvedValue(undefined);
    const revokeRefreshTokens = vi.fn().mockResolvedValue(undefined);
    const writeManifest = vi.fn().mockResolvedValue(undefined);
    await expect(rotateAccountsTransaction({
      accounts,
      initialState: [{ uid: 'synthetic-a', status: 'password-updated' }, { uid: 'synthetic-b', status: 'pending' }],
      updateUser,
      revokeRefreshTokens,
      persistState: vi.fn().mockResolvedValue(undefined),
      writeManifest
    })).resolves.toMatchObject({ recoveryState: 'committed' });
    expect(updateUser).toHaveBeenCalledTimes(1);
    expect(updateUser).toHaveBeenCalledWith('synthetic-b', expect.objectContaining({ password: 'replacement-b' }));
    expect(revokeRefreshTokens).toHaveBeenCalledWith('synthetic-a');
  });

  it('disables unknown accounts without writing a password or committing a manifest', async () => {
    const disableUser = vi.fn().mockResolvedValue(undefined);
    const revokeRefreshTokens = vi.fn().mockResolvedValue(undefined);
    const persistState = vi.fn().mockResolvedValue(undefined);
    const recoveryState = [{ uid: 'synthetic-a', status: 'unknown' }, { uid: 'synthetic-b', status: 'revoked' }];
    await expect(disableUnknownAccounts({ state: recoveryState, disableUser, revokeRefreshTokens, persistState }))
      .resolves.toEqual({ disabledAccounts: 1 });
    expect(disableUser).toHaveBeenCalledWith('synthetic-a', { disabled: true });
    expect(revokeRefreshTokens).toHaveBeenCalledWith('synthetic-a');
    expect(recoveryState[0].status).toBe('disabled');
  });
});

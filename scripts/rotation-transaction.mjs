function recoveryError(code, message, cause, state) {
  const error = new Error(message);
  error.code = code;
  error.recoveryRequired = true;
  error.cause = cause;
  error.statuses = Object.fromEntries(state.map((account) => [account.uid, account.status]));
  return error;
}

/** Forward-only Auth rotation. Previously exposed passwords are never accepted. */
export async function rotateAccountsTransaction({ accounts, initialState, updateUser, revokeRefreshTokens, persistState, writeManifest }) {
  const state = initialState ?? accounts.map(({ uid }) => ({ uid, status: 'pending' }));
  const stateFor = (uid) => state.find((account) => account.uid === uid);
  const persist = () => persistState?.(state);

  for (const account of accounts) {
    const current = stateFor(account.uid);
    if (!current) throw new Error('Rotation recovery state is missing a synthetic account.');
    if (current.status === 'unknown' || current.status === 'disabled') {
      throw recoveryError('ROTATION_MANUAL_RECOVERY_REQUIRED', 'An account has an unknown or disabled rotation state.', undefined, state);
    }
    if (current.status === 'revoked') continue;

    if (current.status === 'pending') {
      try {
        await updateUser(account.uid, { password: account.replacementPassword, disabled: false, emailVerified: true });
      } catch (error) {
        current.status = 'unknown';
        try { await persist(); } catch { /* The owner must reconcile protected state manually. */ }
        throw recoveryError('ROTATION_OUTCOME_UNKNOWN', 'The password update outcome is unknown; no automatic retry is safe.', error, state);
      }
      current.status = 'password-updated';
      await persist();
    }

    if (current.status === 'password-updated') {
      try {
        await revokeRefreshTokens(account.uid);
      } catch (error) {
        await persist();
        throw recoveryError('ROTATION_RETRYABLE', 'The password changed but refresh-token revocation is incomplete.', error, state);
      }
      current.status = 'revoked';
      await persist();
    }
  }

  await writeManifest({ state });
  return { rotatedAccounts: state.filter((account) => account.status === 'revoked').length,
    refreshTokensRevoked: state.filter((account) => account.status === 'revoked').length,
    recoveryState: 'committed', rolledBackAccounts: 0 };
}

/** Disable only accounts whose password-update outcome is unknown. */
export async function disableUnknownAccounts({ state, disableUser, revokeRefreshTokens, persistState }) {
  for (const account of state.filter((entry) => entry.status === 'unknown')) {
    await disableUser(account.uid, { disabled: true });
    await revokeRefreshTokens(account.uid);
    account.status = 'disabled';
    await persistState(state);
  }
  return { disabledAccounts: state.filter((account) => account.status === 'disabled').length };
}

import { lstat } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { createStagingOperator, preflightStagingOperator } from "./staging-operator.mjs";
import { disableUnknownAccounts, rotateAccountsTransaction } from "./rotation-transaction.mjs";
import { assertCredentialHandlingEnvironment, serializeSafeOutput } from "./safe-output.mjs";
import { safeDiagnosticFailure } from "./diagnostic-safety.mjs";
import { organizationId, stagingProject, validateStagingTarget } from "./staging-fixtures.mjs";
import { readProtectedJson, rotationRecoveryPath } from "./rotation-recovery.mjs";
import { commitRecovery, loadAccessManifest, persistRecoveryDocument, validateRecoveryDocument } from "./rotation-local.mjs";

async function main() {
  const args = process.argv.slice(2);
  const project = args.find((argument) => argument.startsWith("--project="))?.slice("--project=".length);
  const disableUnknown = args.includes("--disable-unknown");
  if (!project || !args.includes("--confirm") || project !== stagingProject ||
      args.some((arg) => !arg.startsWith("--project=") && arg !== "--confirm" && arg !== "--disable-unknown")) {
    throw new Error(`Recovery requires --project=${stagingProject} --confirm [--disable-unknown].`);
  }
  assertCredentialHandlingEnvironment();
  validateStagingTarget(project);
  const serviceAccount = process.env.GRIGGS_STAGING_IMPERSONATE_SERVICE_ACCOUNT;
  await preflightStagingOperator(project, { serviceAccount });
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const accessPath = resolve(root, "staging-access.local");
  const recoveryPath = rotationRecoveryPath(accessPath);
  await lstat(recoveryPath);
  const recovery = validateRecoveryDocument(await readProtectedJson(recoveryPath), project);
  const access = await loadAccessManifest(accessPath, project);

  if (recovery.accounts.some((account) => account.status === "unknown")) {
    if (!disableUnknown) throw Object.assign(new Error("Unknown password-update outcome requires explicit disablement or manual provider reconciliation."), { code: "ROTATION_MANUAL_RECOVERY_REQUIRED" });
    const { credential } = createStagingOperator(project, { serviceAccount });
    const app = initializeApp({ projectId: project, credential }, "synthetic-staging-credential-recovery");
    try {
      const auth = getAuth(app);
      const result = await disableUnknownAccounts({
        state: recovery.accounts,
        disableUser: (uid, update) => auth.updateUser(uid, update),
        revokeRefreshTokens: (uid) => auth.revokeRefreshTokens(uid),
        persistState: (state) => persistRecoveryDocument(recoveryPath, recovery, state)
      });
      console.log(serializeSafeOutput({ project, organizationId, disabledAccounts: result.disabledAccounts,
        manifestCommitted: false, manualReconciliationRequired: true, secretsPrinted: false }));
    } finally { await deleteApp(app); }
    return;
  }

  const { credential } = createStagingOperator(project, { serviceAccount });
  const app = initializeApp({ projectId: project, credential }, "synthetic-staging-credential-recovery");
  try {
    const auth = getAuth(app);
    const transaction = await rotateAccountsTransaction({
      accounts: recovery.accounts.map(({ uid, password }) => ({ uid, replacementPassword: password })),
      initialState: recovery.accounts.map(({ uid, status }) => ({ uid, status })),
      updateUser: (uid, update) => auth.updateUser(uid, update),
      revokeRefreshTokens: (uid) => auth.revokeRefreshTokens(uid),
      persistState: (state) => persistRecoveryDocument(recoveryPath, recovery, state),
      writeManifest: async ({ state }) => commitRecovery({
        accessPath, recoveryPath, access,
        recovery: { ...recovery, accounts: recovery.accounts.map((account) => ({ ...account, status: state.find((entry) => entry.uid === account.uid)?.status ?? account.status })) }
      })
    });
    console.log(serializeSafeOutput({ project, organizationId, resumedAccounts: transaction.rotatedAccounts,
      refreshTokensRevoked: transaction.refreshTokensRevoked, replacementManifestWritten: true,
      manifestMode: "0600", recoveryArtifactRemoved: true, secretsPrinted: false }));
  } finally { await deleteApp(app); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(serializeSafeOutput({ ...safeDiagnosticFailure("rotation recovery stopped", error),
      recoveryState: error?.code === "ROTATION_MANUAL_RECOVERY_REQUIRED" ? "manual-recovery-required" : "not-committed",
      secretsPrinted: false }));
    process.exitCode = 1;
  });
}

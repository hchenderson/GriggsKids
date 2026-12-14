import { lstat } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { createStagingOperator, preflightStagingOperator } from "./staging-operator.mjs";
import { rotateAccountsTransaction } from "./rotation-transaction.mjs";
import { assertCredentialHandlingEnvironment, serializeSafeOutput } from "./safe-output.mjs";
import { safeDiagnosticFailure } from "./diagnostic-safety.mjs";
import { accounts, organizationId, stagingProject, validateStagingTarget } from "./staging-fixtures.mjs";
import { rotationRecoveryPath, writeProtectedJson } from "./rotation-recovery.mjs";
import { commitRecovery, createRecoveryDocument, loadAccessManifest, persistRecoveryDocument } from "./rotation-local.mjs";

export function buildRotationReport({ project, organizationId: reportOrganizationId, rotatedAccounts, uniqueReplacementPasswords,
  refreshTokensRevoked, replacementManifestWritten, manifestMode, recoveryArtifactRemoved }) {
  return { project, organizationId: reportOrganizationId, syntheticAllowlistVerified: true, rotatedAccounts,
    uniqueReplacementPasswords, refreshTokensRevoked, replacementManifestWritten, manifestMode,
    recoveryArtifactRemoved, secretsPrinted: false };
}

async function main() {
  const args = process.argv.slice(2);
  const project = args.find((argument) => argument.startsWith("--project="))?.slice("--project=".length);
  if (args.length !== 2 || project !== stagingProject || !args.includes("--confirm")) {
    throw new Error(`Credential rotation requires --project=${stagingProject} --confirm.`);
  }
  assertCredentialHandlingEnvironment();
  validateStagingTarget(project);
  const serviceAccount = process.env.GRIGGS_STAGING_IMPERSONATE_SERVICE_ACCOUNT;
  await preflightStagingOperator(project, { serviceAccount });

  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const accessPath = resolve(root, "staging-access.local");
  const recoveryPath = rotationRecoveryPath(accessPath);
  try {
    await lstat(recoveryPath);
    throw Object.assign(new Error("A protected rotation recovery state already exists; resume it before starting a new rotation."), { code: "ROTATION_RECOVERY_REQUIRED" });
  } catch (error) { if (error.code !== "ENOENT") throw error; }

  const access = await loadAccessManifest(accessPath, project);
  const recovery = createRecoveryDocument(access, project);
  await writeProtectedJson(recoveryPath, recovery);
  const { credential } = createStagingOperator(project, { serviceAccount });
  const app = initializeApp({ projectId: project, credential }, "synthetic-staging-credential-rotation");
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
    console.log(serializeSafeOutput(buildRotationReport({ project, organizationId, rotatedAccounts: transaction.rotatedAccounts,
      uniqueReplacementPasswords: new Set(recovery.accounts.map((account) => account.password)).size === accounts.length,
      refreshTokensRevoked: transaction.refreshTokensRevoked, replacementManifestWritten: true,
      manifestMode: "0600", recoveryArtifactRemoved: true })));
  } finally { await deleteApp(app); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    const providerRejected = error?.code === "auth/internal-error" || error?.code === "PERMISSION_DENIED";
    const failure = safeDiagnosticFailure("rotation stopped", providerRejected ? { code: error.code } : error);
    const recoveryState = error?.code === "ROTATION_OUTCOME_UNKNOWN" ? "outcome-unknown-recovery-required"
      : error?.code === "ROTATION_RETRYABLE" ? "resume-revocation-required"
        : error?.code === "ROTATION_RECOVERY_REQUIRED" ? "existing-recovery-required" : "not-committed";
    console.error(serializeSafeOutput({ ...failure,
      message: providerRejected ? "The Auth provider rejected the operation; no credential values were logged." :
        "Credential rotation stopped; no credential values were logged.", recoveryState }));
    process.exitCode = 1;
  });
}

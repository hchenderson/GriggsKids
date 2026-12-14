import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createStagingOperator } from './staging-operator.mjs';
import { accounts, stagingProject, validateStagingTarget } from './staging-fixtures.mjs';
import { assertCredentialHandlingEnvironment, serializeSafeOutput } from './safe-output.mjs';
import { safeDiagnosticFailure } from './diagnostic-safety.mjs';

export function summarizeAccountMetadata(expected, user) {
  const revocationDate = user.tokensValidAfterTime ? new Date(user.tokensValidAfterTime) : null;
  return {
    label: expected.label,
    uid: expected.uid,
    uidMatches: user.uid === expected.uid,
    emailMatches: user.email === expected.email,
    emailVerified: user.emailVerified === true,
    disabled: user.disabled === true,
    refreshTokensValidAfterTime: revocationDate && Number.isFinite(revocationDate.getTime())
      ? revocationDate.toISOString()
      : null
  };
}

async function main() {
  const args = process.argv.slice(2);
  const project = args.find((argument) => argument.startsWith('--project='))?.slice('--project='.length);
  if (args.length !== 1 || project !== stagingProject) {
    throw new Error(`Account metadata requires --project=${stagingProject}.`);
  }
  assertCredentialHandlingEnvironment();
  validateStagingTarget(project);

  const { credential, db } = createStagingOperator(project);
  const app = initializeApp({ projectId: project, credential }, 'synthetic-staging-account-metadata');
  try {
    const auth = getAuth(app);
    const metadata = [];
    for (const account of accounts) {
      // Never log or return the UserRecord. Only the explicit fields below cross
      // the terminal boundary; password, hash, salt, token, and provider fields
      // are intentionally excluded.
      const user = await auth.getUser(account.uid);
      metadata.push(summarizeAccountMetadata(account, user));
    }
    console.log(serializeSafeOutput({
      project,
      organizationId: 'synthetic-griggs-staging',
      accountCount: metadata.length,
      accounts: metadata,
      rawResponsesPrinted: false,
      sensitiveFieldsRequested: false,
      secretsPrinted: false
    }));
  } finally {
    await db.terminate();
    await deleteApp(app);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(serializeSafeOutput(safeDiagnosticFailure('account metadata stopped', error)));
    process.exitCode = 1;
  });
}

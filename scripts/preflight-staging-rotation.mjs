import { assertCredentialHandlingEnvironment, serializeSafeOutput } from './safe-output.mjs';
import { preflightStagingOperator } from './staging-operator.mjs';
import { stagingProject, validateStagingTarget } from './staging-fixtures.mjs';
import { safeDiagnosticFailure } from './diagnostic-safety.mjs';

const args = process.argv.slice(2);
const project = args.find((argument) => argument.startsWith('--project='))?.slice('--project='.length);

if (args.length !== 1 || project !== stagingProject) {
  console.error(serializeSafeOutput({
    status: 'preflight stopped',
    message: `Preflight requires --project=${stagingProject}.`,
    secretsPrinted: false
  }));
  process.exitCode = 1;
} else {
  try {
    assertCredentialHandlingEnvironment();
    validateStagingTarget(project);
    const result = await preflightStagingOperator(project, {
      serviceAccount: process.env.GRIGGS_STAGING_IMPERSONATE_SERVICE_ACCOUNT
    });
    console.log(serializeSafeOutput(result));
  } catch (error) {
    console.error(serializeSafeOutput(safeDiagnosticFailure('preflight stopped', error)));
    process.exitCode = 1;
  }
}

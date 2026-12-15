import { execFileSync } from "node:child_process";
import { stagingProject, validateStagingTarget } from "./staging-fixtures.mjs";
import { safeDiagnosticFailure } from "./diagnostic-safety.mjs";
import { assertCredentialHandlingEnvironment, serializeSafeOutput } from "./safe-output.mjs";

async function main() {
  const project = process.argv.find((argument) => argument.startsWith("--project="))?.slice("--project=".length);
  if (project !== stagingProject) throw new Error("The authorized synthetic staging project is required.");
  assertCredentialHandlingEnvironment();
  validateStagingTarget(project);

  const accessToken = execFileSync("gcloud", ["auth", "print-access-token", `--project=${project}`], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  }).trim();
  if (!accessToken || /\s/.test(accessToken)) throw new Error("Operator authentication is unavailable.");

  // This projection is intentionally allowlisted. Do not add signInConfig.email.hashConfig,
  // passwordHash, passwordSalt, tokens, secrets, or provider credentials to this request.
  const fields = [
    "name",
    "signInConfig.email.enabled",
    "signInConfig.email.passwordRequired",
    "signInConfig.email.allowPasswordSignup",
    "signInConfig.email.emailLinkSignin"
  ].join(",");
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/admin/v2/projects/${project}/config?alt=json&fields=${encodeURIComponent(fields)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!response.ok) throw new Error("Safe Auth metadata request failed.");
  const config = await response.json();
  console.log(serializeSafeOutput({
    project,
    configResource: typeof config.name === "string" ? config.name : "present",
    emailProvider: {
      enabled: config.signInConfig?.email?.enabled === true,
      passwordRequired: config.signInConfig?.email?.passwordRequired === true,
      allowPasswordSignup: config.signInConfig?.email?.allowPasswordSignup === true,
      emailLinkSignin: config.signInConfig?.email?.emailLinkSignin === true
    },
    sensitiveFieldsRequested: false,
    secretsPrinted: false
  }, null, 2));
}

main().catch((error) => {
  console.error(serializeSafeOutput(safeDiagnosticFailure("inspection stopped", error)));
  process.exitCode = 1;
});

import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const secretPath = resolve("functions/.secret.local");
const syntheticSecret =
  "PICKUP_TOKEN_PEPPER=integration-only-never-deploy-synthetic-pepper\n";
const hadExistingSecret = existsSync(secretPath);
const previousSecret = hadExistingSecret ? readFileSync(secretPath, "utf8") : null;

function restoreSecretFile() {
  if (hadExistingSecret && previousSecret !== null) {
    writeFileSync(secretPath, previousSecret, { mode: 0o600 });
    return;
  }
  if (existsSync(secretPath)) {
    unlinkSync(secretPath);
  }
}

writeFileSync(secretPath, syntheticSecret, { mode: 0o600 });
try {
  const result = spawnSync(
    "firebase",
    [
      "emulators:exec",
      "--only",
      "auth,firestore,functions",
      "--project",
      "griggs-kids-integration-test",
      "vitest run --config vitest.integration.config.ts"
    ],
    { env: process.env, stdio: "inherit" }
  );
  if (result.error) {
    throw result.error;
  }
  process.exitCode = result.status ?? 1;
} finally {
  restoreSecretFile();
}

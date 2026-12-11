import { spawnSync } from "node:child_process";
import { closeSync, openSync, unlinkSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { assertLocalIntegrationEnvironment } from "./emulator-environment.mjs";

const secretPath = resolve("deployment/functions/.secret.local");
const syntheticSecret =
  "PICKUP_TOKEN_PEPPER=integration-only-never-deploy-synthetic-pepper\n";
const browserMode = process.argv.includes("--browser");
const filterArg = process.argv.find((argument) => argument.startsWith("--filter="));
const testCommand = browserMode
  ? "playwright test --config playwright.live.config.ts"
  : `./node_modules/.bin/vitest run --config vitest.integration.config.ts${filterArg ? ` -t ${JSON.stringify(filterArg.slice("--filter=".length))}` : ""}`;
const emulator = assertLocalIntegrationEnvironment(process.env);

let createdSecretFile = false;
try {
  let secretFileDescriptor;
  try {
    secretFileDescriptor = openSync(secretPath, "wx", 0o600);
    createdSecretFile = true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EEXIST") {
      throw new Error(
        "Refusing to replace deployment/functions/.secret.local; move the existing ignored secret file before running integration tests.",
        { cause: error }
      );
    }
    throw error;
  }
  try {
    writeFileSync(secretFileDescriptor, syntheticSecret, { encoding: "utf8" });
  } finally {
    closeSync(secretFileDescriptor);
  }

  const result = spawnSync(
    "firebase",
    [
      "emulators:exec",
      "--only",
      "auth,firestore,storage,functions",
      "--project",
      emulator.projectId,
      testCommand
    ],
    {
      env: {
        ...process.env,
        GCLOUD_PROJECT: emulator.projectId,
        GOOGLE_CLOUD_PROJECT: emulator.projectId,
        FIREBASE_PROJECT_ID: emulator.projectId,
        FIREBASE_STORAGE_EMULATOR_HOST: emulator.storageEmulatorHost
      },
      stdio: "inherit"
    }
  );
  if (result.error) {
    throw result.error;
  }
  process.exitCode = result.status ?? 1;
} finally {
  if (createdSecretFile) {
    try {
      unlinkSync(secretPath);
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
        throw error;
      }
    }
  }
}

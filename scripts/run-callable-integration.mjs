import { spawnSync } from "node:child_process";
import { closeSync, openSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { assertLocalIntegrationEnvironment } from "./emulator-environment.mjs";

const secretPath = resolve("deployment/functions/.secret.local");
const syntheticSecret =
  "PICKUP_TOKEN_PEPPER=integration-only-never-deploy-synthetic-pepper\n";
const browserMode = process.argv.includes("--browser");
const filterArg = process.argv.find((argument) => argument.startsWith("--filter="));
const require = createRequire(import.meta.url);
const workspaceNodeModules = resolve(require.resolve("vitest/package.json"), "../..");
const vitestBin = resolve(workspaceNodeModules, ".bin/vitest");
const playwrightBin = resolve(workspaceNodeModules, ".bin/playwright");
const integrationConfig = resolve("vitest.integration.config.ts");
const liveBrowserConfig = resolve("playwright.live.config.ts");
const testCommand = browserMode
  ? `${playwrightBin} test --config ${liveBrowserConfig}`
  : `${vitestBin} run --config ${integrationConfig}${filterArg ? ` -t ${JSON.stringify(filterArg.slice("--filter=".length))}` : ""}`;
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

  const firebaseConfigArgs = process.env.GRIGGS_FIREBASE_CONFIG_PATH
    ? ["--config", process.env.GRIGGS_FIREBASE_CONFIG_PATH]
    : [];
  const firebaseConfigPath = resolve(process.env.GRIGGS_FIREBASE_CONFIG_PATH ?? "firebase.json");
  const firebaseConfig = JSON.parse(readFileSync(firebaseConfigPath, "utf8"));
  const functionsPort = firebaseConfig.emulators?.functions?.port ?? 5001;
  const result = spawnSync(
    "firebase",
    [
      ...firebaseConfigArgs,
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
        FIREBASE_STORAGE_EMULATOR_HOST: emulator.storageEmulatorHost,
        FUNCTIONS_EMULATOR_HOST: `127.0.0.1:${functionsPort}`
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

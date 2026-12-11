import { spawnSync } from "node:child_process";
import { closeSync, openSync, unlinkSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const secretPath = resolve("deployment/functions/.secret.local");
const syntheticSecret =
  "PICKUP_TOKEN_PEPPER=integration-only-never-deploy-synthetic-pepper\n";
const browserMode = process.argv.includes("--browser");
const filterArg = process.argv.find((argument) => argument.startsWith("--filter="));
const testCommand = browserMode
  ? "playwright test --config playwright.live.config.ts"
  : `./node_modules/.bin/vitest run --config vitest.integration.config.ts${filterArg ? ` -t ${JSON.stringify(filterArg.slice("--filter=".length))}` : ""}`;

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
      "demo-griggs-kids-integration-test",
      testCommand
    ],
    { env: { ...process.env, FIREBASE_STORAGE_EMULATOR_HOST: process.env.FIREBASE_STORAGE_EMULATOR_HOST ?? "127.0.0.1:9199" }, stdio: "inherit" }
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

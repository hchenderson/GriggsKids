import { spawnSync } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import { resolve } from "node:path";
import { makeSyntheticAccounts } from "./staging-fixtures.mjs";

const steps = [
  ["unit-and-authority", ["npm", "test"]],
  ["rules", ["firebase"]],
  ["callables", ["npm", "run", "test:integration"]],
  ["connected-browser", ["npm", "run", "test:e2e:live"]]
];

export const syntheticAcceptanceMatrix = Object.freeze({
  roles: makeSyntheticAccounts().map(({ label, roles }) => ({ label, roles })),
  viewports: ["desktop", "tablet", "mobile"],
  evidenceClasses: ["emulator", "simulated", "connected-local-browser"],
  excludedClaims: ["normal deployed App Check telemetry", "physical QR scanning", "receiving-adult identity", "device FCM delivery", "MFA recovery", "provider-backed restoration"]
});

export function validateSyntheticEnvironment(env = process.env) {
  if (env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS !== "true") throw new Error("Synthetic acceptance requires Firebase emulators.");
  if (env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== "demo-griggs-kids-integration-test") throw new Error("Synthetic acceptance requires the integration-test project.");
  for (const key of ["FIREBASE_AUTH_EMULATOR_HOST", "FIRESTORE_EMULATOR_HOST", "FIREBASE_STORAGE_EMULATOR_HOST", "FUNCTIONS_EMULATOR_HOST"]) {
    if (!/^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(env[key] ?? "")) throw new Error(`Synthetic acceptance requires a loopback ${key}.`);
  }
}

export function prepareSyntheticEnvironment(env = process.env) {
  const syntheticEnv = {
    ...env,
    NEXT_PUBLIC_USE_FIREBASE_EMULATORS: env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS ?? "true",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "demo-griggs-kids-integration-test",
    FIREBASE_AUTH_EMULATOR_HOST: env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099",
    FIRESTORE_EMULATOR_HOST: env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080",
    FIREBASE_STORAGE_EMULATOR_HOST: env.FIREBASE_STORAGE_EMULATOR_HOST ?? "127.0.0.1:9199",
    FUNCTIONS_EMULATOR_HOST: env.FUNCTIONS_EMULATOR_HOST ?? "127.0.0.1:5001"
  };
  validateSyntheticEnvironment(syntheticEnv);
  return syntheticEnv;
}

function findFreePort(start) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", () => findFreePort(start + 1).then(resolve, reject));
    server.listen({ host: "127.0.0.1", port: start }, () => server.close(() => resolve(start)));
  });
}

async function createIsolatedEmulatorConfig() {
  const [auth, firestore, functions, storage] = await Promise.all([9099, 8080, 5001, 9199].map((port) => findFreePort(port)));
  const config = JSON.parse(await readFile("firebase.json", "utf8"));
  config.functions.source = "deployment/functions";
  config.firestore.rules = "firestore.rules";
  config.firestore.indexes = "firestore.indexes.json";
  config.storage.rules = "storage.rules";
  config.emulators.auth.port = auth;
  config.emulators.firestore.port = firestore;
  config.emulators.functions.port = functions;
  config.emulators.storage.port = storage;
  config.emulators.ui = { enabled: false };
  const configPath = resolve(".firebase.local.synthetic.json");
  await writeFile(configPath, JSON.stringify(config, null, 2));
  return { configPath, ports: { auth, firestore, functions, storage } };
}

export async function runSyntheticAcceptance(env = process.env) {
  const syntheticEnv = prepareSyntheticEnvironment(env);
  const emulator = await createIsolatedEmulatorConfig();
  const loopbackEnv = {
    ...syntheticEnv,
    GRIGGS_FIREBASE_CONFIG_PATH: emulator.configPath,
    FIREBASE_AUTH_EMULATOR_HOST: `127.0.0.1:${emulator.ports.auth}`,
    FIRESTORE_EMULATOR_HOST: `127.0.0.1:${emulator.ports.firestore}`,
    FIREBASE_STORAGE_EMULATOR_HOST: `127.0.0.1:${emulator.ports.storage}`,
    FUNCTIONS_EMULATOR_HOST: `127.0.0.1:${emulator.ports.functions}`
  };
  const results = [];
  try {
    for (const [name, command] of steps) {
      const commandEnv = name === "unit-and-authority"
        ? Object.fromEntries(Object.entries(syntheticEnv).filter(([key]) => !key.endsWith("_EMULATOR_HOST") && key !== "FUNCTIONS_EMULATOR"))
        : loopbackEnv;
      const commandArgs = name === "rules"
        ? ["--config", emulator.configPath, "emulators:exec", "--only", "firestore,storage", "--project", "griggs-kids-rules-test", "vitest run --config vitest.rules.config.ts"]
        : command.slice(1);
      const result = spawnSync(command[0], commandArgs, { env: commandEnv, stdio: "inherit" });
      const passed = !result.error && result.status === 0;
      results.push({ name, passed });
      if (!passed) throw new Error(`Synthetic acceptance step failed: ${name}.`);
    }
  } finally {
    await rm(emulator.configPath, { force: true });
  }
  return { mode: "synthetic-emulator-and-connected-local-browser", matrix: syntheticAcceptanceMatrix, steps: results };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runSyntheticAcceptance(process.env).then((result) => {
    console.log(JSON.stringify({ ...result, credentialsPrinted: false, externalDelivery: false }));
  }).catch((error) => {
    console.error(JSON.stringify({ code: "SYNTHETIC_ACCEPTANCE_FAILED", message: error instanceof Error ? error.message : "Synthetic acceptance failed." }));
    process.exitCode = 1;
  });
}

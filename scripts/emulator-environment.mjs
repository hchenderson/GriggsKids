const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function isLoopbackEndpoint(value) {
  if (!value) return false;
  try {
    const url = new URL(value.includes("://") ? value : `http://${value}`);
    return LOOPBACK_HOSTS.has(url.hostname.replace(/^\[|\]$/g, "")) && Boolean(url.port);
  } catch {
    return false;
  }
}

export const LOCAL_INTEGRATION_PROJECT = "demo-griggs-kids-integration-test";

export function assertLocalIntegrationEnvironment(environment = process.env) {
  const endpoints = [
    "FIREBASE_AUTH_EMULATOR_HOST",
    "FIRESTORE_EMULATOR_HOST",
    "FIREBASE_STORAGE_EMULATOR_HOST"
  ];
  for (const name of endpoints) {
    if (environment[name] && !isLoopbackEndpoint(environment[name])) {
      throw new Error(`${name} must point to a loopback emulator endpoint; refusing external integration execution.`);
    }
  }

  return {
    projectId: LOCAL_INTEGRATION_PROJECT,
    storageEmulatorHost: environment.FIREBASE_STORAGE_EMULATOR_HOST ?? "127.0.0.1:9199"
  };
}

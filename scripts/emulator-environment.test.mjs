import { describe, expect, it } from "vitest";
import { assertLocalIntegrationEnvironment, LOCAL_INTEGRATION_PROJECT } from "./emulator-environment.mjs";

describe("local integration emulator guard", () => {
  it("uses the synthetic project and loopback storage endpoint", () => {
    expect(assertLocalIntegrationEnvironment({})).toEqual({
      projectId: LOCAL_INTEGRATION_PROJECT,
      storageEmulatorHost: "127.0.0.1:9199"
    });
  });

  it.each([
    ["FIREBASE_AUTH_EMULATOR_HOST", "auth.example.com:9099"],
    ["FIRESTORE_EMULATOR_HOST", "https://firestore.example.com:8080"],
    ["FIREBASE_STORAGE_EMULATOR_HOST", "storage.googleapis.com:443"]
  ])("rejects an external %s", (name, value) => {
    expect(() => assertLocalIntegrationEnvironment({ [name]: value })).toThrow(/refusing external/);
  });
});

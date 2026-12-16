import { describe, expect, it } from "vitest";
import { prepareSyntheticEnvironment, syntheticAcceptanceMatrix, validateSyntheticEnvironment } from "./verify-synthetic-acceptance.mjs";

describe("synthetic acceptance safety", () => {
  it("covers the eight synthetic roles without credentials", () => {
    expect(syntheticAcceptanceMatrix.roles).toHaveLength(8);
    expect(syntheticAcceptanceMatrix.viewports).toEqual(["desktop", "tablet", "mobile"]);
    expect(syntheticAcceptanceMatrix.excludedClaims).toContain("physical QR scanning");
  });

  it("requires the integration-test project and loopback emulators", () => {
    const env = {
      NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "true",
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-griggs-kids-integration-test",
      FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
      FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
      FIREBASE_STORAGE_EMULATOR_HOST: "127.0.0.1:9199",
      FUNCTIONS_EMULATOR_HOST: "127.0.0.1:5001"
    };
    expect(() => validateSyntheticEnvironment(env)).not.toThrow();
    expect(() => validateSyntheticEnvironment({ ...env, NEXT_PUBLIC_FIREBASE_PROJECT_ID: "griggskids-abe36" })).toThrow("integration-test project");
    expect(() => validateSyntheticEnvironment({ ...env, FIRESTORE_EMULATOR_HOST: "griggskids-abe36.web.app" })).toThrow("loopback");
  });

  it("supplies safe loopback defaults without accepting a deployed target", () => {
    const env = prepareSyntheticEnvironment({});
    expect(env.NEXT_PUBLIC_FIREBASE_PROJECT_ID).toBe("demo-griggs-kids-integration-test");
    expect(env.FIRESTORE_EMULATOR_HOST).toBe("127.0.0.1:8080");
    expect(() => prepareSyntheticEnvironment({ NEXT_PUBLIC_FIREBASE_PROJECT_ID: "griggskids-abe36" })).toThrow("integration-test project");
  });
});

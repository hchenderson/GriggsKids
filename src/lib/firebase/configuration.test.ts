import { describe, expect, it } from "vitest";
import { validateFirebaseEnvironment } from "./configuration";

const staging = {
  NEXT_PUBLIC_APP_ENV: "staging", NEXT_PUBLIC_FIREBASE_PROJECT_ID: "griggskids-abe36",
  NEXT_PUBLIC_FIREBASE_API_KEY: "public-test-key", NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "example.invalid",
  NEXT_PUBLIC_FIREBASE_APP_ID: "1:123:web:synthetic", NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "123",
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: "synthetic.invalid", NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY: "public-test-site",
  NEXT_PUBLIC_DEFAULT_ORGANIZATION_ID: "synthetic-staging"
};
describe("deployment isolation", () => {
  it("permits disconnected previews and a complete staging config", () => {
    expect(() => validateFirebaseEnvironment({})).not.toThrow();
    expect(() => validateFirebaseEnvironment(staging)).not.toThrow();
  });
  it("requires App Check and all essential deployment configuration", () => {
    for (const key of Object.keys(staging).filter((key) => key !== "NEXT_PUBLIC_APP_ENV")) {
      expect(() => validateFirebaseEnvironment({ ...staging, [key]: "" })).toThrow();
    }
  });
  it("prevents emulator access with real project identifiers or deployed environments", () => {
    expect(() => validateFirebaseEnvironment({ ...staging, NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "true" })).toThrow();
    expect(() => validateFirebaseEnvironment({ NEXT_PUBLIC_FIREBASE_PROJECT_ID: "real-project", NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "true" })).toThrow();
    expect(() => validateFirebaseEnvironment({ NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-local", NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "true" })).not.toThrow();
  });
  it("rejects production use of staging and mismatched sender IDs", () => {
    expect(() => validateFirebaseEnvironment({ NEXT_PUBLIC_APP_ENV: "deployment-not-configured" })).toThrow();
    expect(() => validateFirebaseEnvironment({ ...staging, NEXT_PUBLIC_APP_ENV: "production" })).toThrow();
    expect(() => validateFirebaseEnvironment({ ...staging, NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "456" })).toThrow();
    expect(() => validateFirebaseEnvironment({ ...staging, NEXT_PUBLIC_FIREBASE_PROJECT_ID: "church-production" })).toThrow();
  });
});

import { defineConfig, devices } from "@playwright/test";

// Started only by the emulator harness. This config cannot reuse a cloud server.
if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080" || process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099") {
  throw new Error("Live browser tests require the isolated local Firebase emulator harness.");
}

export default defineConfig({
  testDir: "./tests/live-e2e",
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: "http://127.0.0.1:3001", trace: "retain-on-failure" },
  webServer: {
    command: "npm run build && npm run start -- --port 3001",
    url: "http://127.0.0.1:3001",
    reuseExistingServer: false,
    timeout: 240_000,
    env: {
      NEXT_PUBLIC_APP_ENV: "test",
      NEXT_PUBLIC_FIREBASE_API_KEY: "synthetic-emulator-api-key",
      NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "127.0.0.1",
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-griggs-kids-integration-test",
      NEXT_PUBLIC_FIREBASE_APP_ID: "synthetic-emulator-app",
      NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: "",
      NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "",
      NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY: "",
      NEXT_PUBLIC_DEFAULT_ORGANIZATION_ID: "synthetic-browser-org",
      NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "true"
    }
  },
  projects: [
    { name: "live-desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "live-mobile", use: { ...devices["iPhone 13"], browserName: "chromium" } }
  ]
});

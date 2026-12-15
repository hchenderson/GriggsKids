import { describe, expect, it } from "vitest";
import {
  CONFIRMATION,
  STAGING_PROJECT,
  classifyCallableResult,
  chromeLaunchArguments,
  parseArguments,
  readSanitizedVerificationLogs,
  sanitizeVerificationLogs,
  validateStagingExecution
} from "./staging-app-check-acceptance.mjs";

describe("staging App Check harness guardrails", () => {
  it("locks execution to the synthetic staging project and explicit confirmation", () => {
    expect(() => validateStagingExecution({}, { confirm: "" })).toThrowError(/STAGING_APP_CHECK_CONFIRM/);
    expect(validateStagingExecution({ NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "false" }, { confirm: CONFIRMATION }).project).toBe(STAGING_PROJECT);
    expect(() => validateStagingExecution({ FUNCTIONS_EMULATOR: "true" }, { confirm: CONFIRMATION })).toThrowError(/Emulator/);
  });

  it("allowlists mode and browser arguments", () => {
    expect(parseArguments(["--mode=missing", "--browser=chromium", `--confirm=${CONFIRMATION}`])).toMatchObject({ mode: "missing", browser: "chromium" });
    expect(() => parseArguments(["--mode=release"])).toThrow();
    expect(() => parseArguments(["--browser=webkit"])).toThrow();
    expect(parseArguments(["--cdp-port=50678", `--confirm=${CONFIRMATION}`]).cdpPort).toBe(50678);
    expect(() => parseArguments(["--cdp-port=80"])).toThrow();
  });

  it("classifies a valid authenticated callable without exposing attestation material", () => {
    expect(classifyCallableResult({ mode: "valid", httpStatus: 200, callableErrorStatus: null, authSessionVisible: true, matchedRequestCount: 1, businessMutationCount: 0, logValues: ["VALID"] })).toMatchObject({ classification: "app_check_validated", expectedLogValue: "VALID" });
  });

  it("distinguishes an authenticated App Check rejection from a missing auth session", () => {
    expect(classifyCallableResult({ mode: "missing", httpStatus: 401, callableErrorStatus: "UNAUTHENTICATED", authSessionVisible: true, matchedRequestCount: 1, businessMutationCount: 0, logValues: ["MISSING"] })).toMatchObject({ classification: "app_check_rejection_verified" });
    expect(classifyCallableResult({ mode: "missing", httpStatus: 401, callableErrorStatus: "UNAUTHENTICATED", authSessionVisible: false, matchedRequestCount: 1, businessMutationCount: 0, logValues: ["MISSING"] }).classification).toBe("inconclusive_requires_operator_review");
  });

  it("requires no business mutation and supports invalid-attestation classification", () => {
    expect(classifyCallableResult({ mode: "invalid", httpStatus: 401, callableErrorStatus: "UNAUTHENTICATED", authSessionVisible: true, matchedRequestCount: 1, businessMutationCount: 0, logValues: ["INVALID"] })).toMatchObject({ classification: "app_check_rejection_verified", businessMutationCount: 0 });
    expect(classifyCallableResult({ mode: "invalid", httpStatus: 401, callableErrorStatus: "UNAUTHENTICATED", authSessionVisible: true, matchedRequestCount: 1, businessMutationCount: 1, logValues: ["INVALID"] }).classification).toBe("inconclusive_requires_operator_review");
  });

  it("projects only allowlisted verification fields", () => {
    const result = sanitizeVerificationLogs([{ timestamp: "2026-12-14T00:00:00Z", severity: "INFO", resource: { labels: { function_name: "getReportingContext", region: "us-central1" } }, labels: { "firebase-log-type": "callable-request-verification" }, jsonPayload: { verifications: { appCheck: "MISSING" }, secret: "must not escape" } }]);
    expect(result).toEqual([{ timestamp: "2026-12-14T00:00:00Z", severity: "INFO", functionName: "getReportingContext", region: "us-central1", appCheck: "MISSING" }]);
  });

  it("never consults global gcloud state for telemetry", () => {
    expect(readSanitizedVerificationLogs("2026-12-14T00:00:00Z", "2026-12-14T00:01:00Z", {}).reason).toBe("APP_CHECK_CONFIGURATION_REQUIRED");
  });

  it("launches an isolated visible Chrome profile for manual sign-in", () => {
    const args = chromeLaunchArguments({ port: 43210, userDataDir: "/tmp/griggs-app-check" });
    expect(args).toEqual(expect.arrayContaining([
      "--remote-debugging-port=43210",
      "--no-first-run",
      "--new-window",
      "--start-maximized",
      "https://griggskids--griggskids-abe36.us-east4.hosted.app/sign-in"
    ]));
    expect(args.some(argument => argument === "--no-startup-window")).toBe(false);
  });
});

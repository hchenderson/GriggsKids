import { describe, expect, it } from "vitest";

import { classifyLogQueryFailure, queryVariants, sanitizeLogRecord, summarizeLogs } from "./staging-app-check-log-diagnostics.mjs";

describe("sanitized App Check log diagnostics", () => {
  it("retains only allowlisted classifications and structural metadata", () => {
    const result = sanitizeLogRecord({
      severity: "INFO",
      resource: { type: "cloud_run_revision", labels: { location: "us-central1", revision_name: "redacted" } },
      labels: { "firebase-log-type": "callable-request-verification" },
      jsonPayload: { verifications: { appCheck: "VALID", auth: "VALID", sensitive: "never returned" } }
    });
    expect(result).toEqual({
      resourceType: "cloud_run_revision",
      severity: "INFO",
      appCheckClassification: "VALID",
      verificationKeys: ["appCheck", "auth", "sensitive"],
      resourceLabelKeys: ["location", "revision_name"],
      callableLabelPresent: true
    });
  });

  it("summarizes empty and non-callable results without exposing log content", () => {
    expect(summarizeLogs([])).toMatchObject({ count: 0, resourceTypes: [], appCheckClassifications: [] });
    expect(queryVariants.map(({ id }) => id)).toEqual([
      "cloud-function-label", "cloud-run-label", "cloud-function-app-check-field",
      "cloud-run-app-check-field", "cloud-function-verification-object", "cloud-run-verification-object"
    ]);
  });

  it("classifies permission failures without returning provider error text", () => {
    expect(classifyLogQueryFailure({ status: 1, stderr: "PERMISSION_DENIED: redacted provider detail" }))
      .toBe("APP_CHECK_LOG_QUERY_PERMISSION_DENIED");
    expect(classifyLogQueryFailure({ status: 1, stderr: "unrecognized arguments: redacted" }))
      .toBe("APP_CHECK_LOG_CLI_INVOCATION_FAILED");
    expect(classifyLogQueryFailure({ status: 1, stderr: "service disabled" }))
      .toBe("APP_CHECK_LOG_QUERY_SERVICE_UNAVAILABLE");
    expect(classifyLogQueryFailure({ status: 1, stderr: "unexpected redacted error" }))
      .toBe("APP_CHECK_LOG_QUERY_UNCLASSIFIED_FAILURE");
  });
});

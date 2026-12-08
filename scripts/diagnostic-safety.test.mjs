import { describe, expect, it } from "vitest";

import { safeDiagnosticFailure } from "./diagnostic-safety.mjs";

describe("diagnostic redaction", () => {
  it("redacts synthetic canary secrets from provider failures", () => {
    const canary = "CANARY-operator-token-password-exception";
    const output = JSON.stringify(safeDiagnosticFailure("inspection stopped", {
      code: "PERMISSION_DENIED",
      message: canary,
      request: { authorization: canary }
    }));
    expect(output).not.toContain(canary);
    expect(output).toContain('"secretsPrinted":false');
    expect(output).toContain('"code":"PERMISSION_DENIED"');
  });

  it("uses a generic failure for unknown exception shapes", () => {
    const canary = "CANARY-generated-password";
    const output = JSON.stringify(safeDiagnosticFailure("inspection stopped", new Error(canary)));
    expect(output).not.toContain(canary);
    expect(JSON.parse(output)).toEqual({
      status: "inspection stopped",
      code: "unknown",
      message: "Diagnostic operation stopped; no credential values were logged.",
      secretsPrinted: false
    });
  });
});

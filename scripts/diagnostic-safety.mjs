const safeCodes = new Set(["PERMISSION_DENIED", "auth/internal-error", "UNAUTHENTICATED", "unknown"]);

export function safeDiagnosticFailure(status, error) {
  const candidate = typeof error?.code === "string" ? error.code : "unknown";
  return {
    status,
    code: safeCodes.has(candidate) ? candidate : "unknown",
    message: "Diagnostic operation stopped; no credential values were logged.",
    secretsPrinted: false
  };
}

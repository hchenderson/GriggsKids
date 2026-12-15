const safeCodes = new Set([
  "PERMISSION_DENIED", "auth/internal-error", "UNAUTHENTICATED", "unknown",
  "ROTATION_SERVICE_ACCOUNT_INVALID", "ROTATION_CONFIGURATION_MISSING", "ROTATION_CONFIGURATION_INVALID",
  "ROTATION_TOKEN_INVALID", "ROTATION_IMPERSONATION_FAILED", "ROTATION_ADMIN_INITIALIZATION_FAILED",
  "ROTATION_TOKEN_ACQUISITION_FAILED", "ROTATION_AUTH_LOOKUP_FAILED"
]);

export function safeDiagnosticFailure(status, error) {
  const candidate = typeof error?.code === "string" ? error.code : "unknown";
  return {
    status,
    code: safeCodes.has(candidate) ? candidate : "unknown",
    message: "Diagnostic operation stopped; no credential values were logged.",
    secretsPrinted: false
  };
}

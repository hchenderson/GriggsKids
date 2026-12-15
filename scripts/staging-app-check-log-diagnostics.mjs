import { spawnSync } from "node:child_process";

export const project = "griggskids-abe36";
export const functionName = "getReportingContext";
export const region = "us-central1";

export const queryVariants = [
  { id: "cloud-function-label", filter: `resource.type="cloud_function"\nresource.labels.function_name="${functionName}"\nresource.labels.region="${region}"\nlabels.firebase-log-type="callable-request-verification"` },
  { id: "cloud-run-label", filter: `resource.type="cloud_run_revision"\nlabels.firebase-log-type="callable-request-verification"\nresource.labels.location="${region}"` },
  { id: "cloud-function-app-check-field", filter: `resource.type="cloud_function"\njsonPayload.verifications.appCheck:*` },
  { id: "cloud-run-app-check-field", filter: `resource.type="cloud_run_revision"\njsonPayload.verifications.appCheck:*` },
  { id: "cloud-function-verification-object", filter: `resource.type="cloud_function"\njsonPayload.verifications:*` },
  { id: "cloud-run-verification-object", filter: `resource.type="cloud_run_revision"\njsonPayload.verifications:*` }
];

function safeSeverity(value) {
  return ["DEFAULT", "DEBUG", "INFO", "NOTICE", "WARNING", "ERROR", "CRITICAL", "ALERT", "EMERGENCY"].includes(value) ? value : "OTHER";
}

export function sanitizeLogRecord(entry) {
  const verification = entry?.jsonPayload?.verifications;
  const appCheck = verification?.appCheck;
  return {
    resourceType: typeof entry?.resource?.type === "string" ? entry.resource.type : "unknown",
    severity: safeSeverity(entry?.severity),
    appCheckClassification: ["VALID", "INVALID", "MISSING"].includes(appCheck) ? appCheck : "OTHER",
    verificationKeys: verification && typeof verification === "object" ? Object.keys(verification).sort().slice(0, 20) : [],
    resourceLabelKeys: entry?.resource?.labels && typeof entry.resource.labels === "object" ? Object.keys(entry.resource.labels).sort().slice(0, 20) : [],
    callableLabelPresent: entry?.labels?.["firebase-log-type"] === "callable-request-verification"
  };
}

export function summarizeLogs(records) {
  const sanitized = Array.isArray(records) ? records.map(sanitizeLogRecord) : [];
  return {
    count: sanitized.length,
    resourceTypes: [...new Set(sanitized.map((entry) => entry.resourceType))].sort(),
    severities: [...new Set(sanitized.map((entry) => entry.severity))].sort(),
    appCheckClassifications: [...new Set(sanitized.map((entry) => entry.appCheckClassification))].sort(),
    verificationKeys: [...new Set(sanitized.flatMap((entry) => entry.verificationKeys))].sort(),
    resourceLabelKeys: [...new Set(sanitized.flatMap((entry) => entry.resourceLabelKeys))].sort(),
    callableLabelMatches: sanitized.filter((entry) => entry.callableLabelPresent).length
  };
}

export function classifyLogQueryFailure({ error, status, stderr } = {}) {
  if (error) return "APP_CHECK_LOG_CLI_UNAVAILABLE";
  if (status === 0) return null;
  const text = String(stderr ?? "").toLowerCase();
  if (/permission|permission_denied|forbidden|403/.test(text)) return "APP_CHECK_LOG_QUERY_PERMISSION_DENIED";
  if (/service.*disabled|api.*disabled|not enabled|quota|unavailable/.test(text)) return "APP_CHECK_LOG_QUERY_SERVICE_UNAVAILABLE";
  if (/invalid_grant|unauthenticated|credential|disabled|reauth/.test(text)) return "APP_CHECK_LOG_QUERY_AUTHENTICATION_UNAVAILABLE";
  if (/unrecognized arguments|unknown command|invalid choice|command not found/.test(text)) return "APP_CHECK_LOG_CLI_INVOCATION_FAILED";
  return "APP_CHECK_LOG_QUERY_UNCLASSIFIED_FAILURE";
}

export function runLogDiagnostics({ configuration, freshness = "7d" } = {}, spawn = spawnSync) {
  if (!configuration || !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,62}$/.test(configuration)) {
    return { status: "unavailable", reason: "APP_CHECK_CONFIGURATION_REQUIRED", project, variants: [] };
  }
  const variants = queryVariants.map((variant) => {
    const result = spawn("gcloud", [
      "--configuration", configuration,
      "logging", "read", variant.filter,
      "--project", project,
      "--freshness", freshness,
      "--limit", "50",
      "--format=json",
      "--quiet"
    ], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    if (result.error || result.status !== 0) {
      return {
        id: variant.id,
        status: "unavailable",
        reason: classifyLogQueryFailure(result),
        summary: null
      };
    }
    try {
      return { id: variant.id, status: "available", summary: summarizeLogs(JSON.parse(result.stdout)) };
    } catch {
      return { id: variant.id, status: "unavailable", reason: "APP_CHECK_LOG_RESPONSE_INVALID", summary: null };
    }
  });
  return { status: "available", project, functionName, region, variants };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const configuration = process.env.GRIGGS_GCLOUD_CONFIGURATION;
  console.log(JSON.stringify(runLogDiagnostics({ configuration })));
}

# Sanitized App Check telemetry diagnostics

The local `diagnose:staging-app-check-logs` command queries only the existing synthetic staging project with an explicitly named gcloud configuration. It does not read credentials, tokens, request bodies, or unrestricted log output into the terminal. Each query is reduced to resource type, severity, allowlisted App Check classification, structural field names, and counts.

The diagnostic now classifies a failed query without returning provider error text. `APP_CHECK_LOG_QUERY_PERMISSION_DENIED` means the named configuration reached gcloud but the caller could not read the requested Logging metadata or entries; it is not an empty result. `APP_CHECK_LOG_QUERY_AUTHENTICATION_UNAVAILABLE`, `APP_CHECK_LOG_QUERY_SERVICE_UNAVAILABLE`, and `APP_CHECK_LOG_CLI_INVOCATION_FAILED` identify other bounded failure classes. Successful queries still report only sanitized summaries.

The diagnostic compares the documented callable-verification label and App Check field across Cloud Functions and Cloud Run revision resource types, and also tests the broader `verifications` object. It is investigative evidence only; an empty result does not prove that enforcement is absent.

```sh
GRIGGS_GCLOUD_CONFIGURATION=griggskids-rotation \
npm run diagnose:staging-app-check-logs
```

Interpretation:

- `VALID`, `MISSING`, or `INVALID` in a matching callable-verification entry supports correlation.
- A Cloud Run revision result without the callable label may reflect platform request logging rather than callable App Check verification.
- `count: 0` across all variants leaves the telemetry finding open and requires Firebase/operator review of logging filters, resource routing, retention, and deployed SDK behavior.

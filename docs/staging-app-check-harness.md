# Synthetic staging App Check harness

This tool is local-only and is not included in the deployed application bundle. It targets only the existing synthetic project `griggskids-abe36` and the read-only `getReportingContext` callable in `us-central1`.

It uses a temporary headed browser context. The owner enters the synthetic account password only in the browser UI. The harness never reads, prints, persists, or requests the owner to paste passwords, ID tokens, App Check tokens, or browser storage into Terminal or chat.

The implementation follows Firebase’s callable verification model: production callable wrappers require `enforceAppCheck`, and Firebase emits a structured `callable-request-verification` log with `jsonPayload.verifications.appCheck` classified as `VALID`, `INVALID`, or `MISSING`. See the [Functions metrics guide](https://firebase.google.com/docs/app-check/monitor-functions-metrics), [Cloud Functions enforcement guide](https://firebase.google.com/docs/app-check/cloud-functions), and [callable protocol reference](https://firebase.google.com/docs/functions/callable-reference).

## Owner execution

From the isolated harness worktree, use an explicitly named gcloud configuration. The configuration must already be authenticated by the owner and must not be changed by this command:

```sh
STAGING_APP_CHECK_CONFIRM=I_UNDERSTAND_SYNTHETIC_STAGING_ONLY \
GRIGGS_GCLOUD_CONFIGURATION=griggskids-rotation \
npm run verify:staging-app-check -- --mode=all --browser=chrome
```

If the Terminal session is interrupted after the owner has signed in, reconnect only to the still-running harness Chrome instance using its owner-observed localhost CDP port:

```sh
STAGING_APP_CHECK_CONFIRM=I_UNDERSTAND_SYNTHETIC_STAGING_ONLY \
GRIGGS_GCLOUD_CONFIGURATION=griggskids-rotation \
npm run verify:staging-app-check -- --mode=all --browser=chrome --cdp-port=<LOCAL_HARNESS_PORT>
```

The attach form accepts only a numeric localhost port, leaves the owner-controlled browser open, and never reads browser credentials or token material. Use it only for the isolated browser launched by the harness, not for a normal personal Chrome session.

If the owner intentionally omits `GRIGGS_GCLOUD_CONFIGURATION`, browser verification still runs but the harness reports telemetry as unavailable; it never consults global gcloud state or falls back to an unbounded credential or token diagnostic. The harness always rejects emulator environment variables, alternate projects, and non-allowlisted modes.

1. A normal Chrome window opens at the fixed staging sign-in page.
2. Enter the rotated synthetic administrator credentials in the browser only.
3. After the authenticated application is visible, press Enter in the Terminal prompt. Do not type a password, token, or credential into Terminal.
4. The harness exercises the report page once without interception, then reloads it twice while removing, and then replacing, only the App Check header on the target callable request. The authenticated browser session remains in place.
5. Review the JSON result. It contains only mode, status codes, generic callable status, session-presence boolean, request counts, mutation count, and allowlisted App Check classifications.

Expected classifications:

- `app_check_validated`: authenticated report callable succeeded and a matching structured log classified App Check `VALID`.
- `app_check_rejection_verified`: the authenticated session received an `UNAUTHENTICATED` rejection, no business mutation request was observed, and the matching structured log classified `MISSING` or `INVALID`.
- `authenticated_callable_success_log_correlation_pending` or `app_check_rejection_log_correlation_pending`: browser behavior was observed but Cloud Logging evidence was not available or had not propagated. The acceptance gate remains open.
- `inconclusive_requires_operator_review`: the session, endpoint, response, or no-mutation conditions were not sufficient.

The harness does not treat HTTP 200, sign-in, page rendering, or source inspection as App Check proof. It does not run credential rotation, modify IAM, enable debug attestation, or perform a business mutation.

## Safe synthetic Storage procedure

Storage is already configured for enforcement in the project. Do not upload, replace, delete, or enumerate Storage objects for this acceptance. If an existing approved synthetic branding or community asset is already rendered by an authenticated staging page, open that page in the same normal browser session and record only the page route, UTC time, and the Storage App Check metric classification. If no pre-existing synthetic asset is available, leave Storage request-level acceptance open; enforcement metadata alone is not a request test.

## Evidence to retain

Record only:

- Project label and callable name/region.
- Browser label and UTC timestamps.
- Harness classification and generic status codes.
- App Check `VALID`, `MISSING`, or `INVALID` classification from the sanitized log projection.
- Business-mutation request count and whether the result was inconclusive.

Never retain credentials, tokens, request bodies, authorization headers, raw logs, QR contents, or private family data.

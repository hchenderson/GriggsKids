# Deployment runbook

Repository delivery is connected; Firebase staging is deliberately not deployed. The private repository is `https://github.com/hchenderson/GriggsKids`; the verified base for pickup-release hardening is `111feee223a60b1d793dcc41f22e0fb4a14e027e` (PR #17), the baseline tag is `v0.1.0-foundation`, and the last published release before this milestone is `v0.6.0-emergency-operations`. The next candidate tag is `v0.7.0-pickup-release-hardening`, only after its PR and post-merge checks pass. GitHub Actions and Dependabot are active. CodeQL analysis can run, but GitHub rejects SARIF uploads because GitHub Code Security is not enabled for the private repository's current plan. The workflow therefore retains its SARIF as a private seven-day artifact; GitHub's code-scanning alert interface remains unavailable. GitHub also returned HTTP 403 when configuring private-repository branch protection/rules because that feature requires GitHub Pro for this repository; it must not be made public as a workaround. GitHub documents that [private SARIF upload requires GitHub Code Security](https://docs.github.com/en/code-security/reference/code-scanning/sarif-files/troubleshoot-sarif-uploads#upload-fails-because-github-code-security-is-disabled).

## Verified infrastructure inventory

The authenticated Firebase inventory found one existing Griggs Kids candidate:

| Project | Observed state | Safe conclusion |
| --- | --- | --- |
| `griggskids-abe36` | Active Firebase project; current operator has Owner; one web app; Spark plan; Auth/FCM/Datastore-related APIs present; App Hosting, Firestore API, Scheduler and Secret Manager APIs not enabled | Candidate staging project only. No deployment or billable API enablement was performed. App Hosting cannot be enabled until an explicitly authorized Blaze upgrade. |

No `griggs-kids-staging` or `griggs-kids-production` project was found. Unrelated Ledgerly, Pantrywise and other projects were not modified. Production is not configured or active.

## Environment topology

Use four isolated environments. Local development and test use emulators and synthetic records. Staging and production require distinct Firebase projects; do not share Auth users, Firestore databases, buckets, service accounts, App Check registrations, secrets or Scheduler jobs.

| Environment | Purpose | Data policy | App Hosting source |
| --- | --- | --- | --- |
| Development | local emulator work | synthetic only | none; never points at a cloud project by default |
| Testing | CI emulator integration | generated synthetic only | none |
| Staging | release rehearsal | synthetic only until separately approved | reviewed release branch or tag |
| Production | live ministry operation | approved real data only after launch gates | protected release from `main` |

Do not create `.firebaserc` aliases that point development/test commands at production. Project IDs are configuration, not application logic. A checked-in example may contain only labeled placeholders or approved public project identifiers; it must contain no credentials.

## Authorization required before cloud changes

The following actions are intentionally paused because they can create cost or persistent infrastructure:

1. Approve the Blaze/billing account for staging and confirm whether `griggskids-abe36` should be reused or a new staging project created.
2. Confirm production should be a separate future project; do not reuse staging.
3. Approve enabling App Hosting, Firestore, Cloud Functions, Cloud Build/Run, Artifact Registry, Storage, Scheduler, Secret Manager, Logging/Monitoring and App Check dependencies.
4. Approve budget amount/notification recipients and retention/backup policy.

After authorization, record the billing account and IAM review out-of-band. Never commit billing identifiers, access tokens or service-account keys.

## Project provisioning

For each approved cloud environment:

1. Enable the Blaze plan only with explicit approval, then Firebase Authentication, Cloud Firestore, Cloud Storage, Cloud Functions, App Check, App Hosting, Cloud Scheduler, Secret Manager, Cloud Logging, Monitoring and required APIs.
2. Select a region compatible with organizational policy. The current Functions default is `us-central1`; change it before first deployment if required because moving functions later is operationally significant.
3. Register a distinct web app and reCAPTCHA Enterprise App Check application.
4. Configure email/password and approved Google/Apple providers. Do not enable public organization provisioning.
5. Require MFA for administrator accounts through Identity Platform policy before production launch.
6. Create the initial platform administrator and organization through an audited bootstrap tool, not a client-side write.
7. Apply a budget and alerts before synthetic load testing.

## Configuration and environment protection

The Firebase web API key, Auth domain, project ID, bucket, messaging sender ID, web app ID and reCAPTCHA site key are client configuration—not server secrets. Add the `NEXT_PUBLIC_*` values from `.env.example` as standard App Hosting variables for each backend. A public-prefixed value is compiled into the browser bundle and must never contain a secret.

Create the server-only pickup pepper separately in every environment:

```bash
firebase use staging
firebase functions:secrets:set PICKUP_TOKEN_PEPPER
```

Use at least 32 cryptographically random bytes. Do not paste the value into `.env`, GitHub Actions, issue trackers or chat. Grant only the Functions runtime identity access.

Protection requirements:

- Production config must never be present in `.env.local` used for emulator development.
- Production builds must fail safely when required Firebase/App Check configuration is absent.
- Emulator start commands use a synthetic project ID and `singleProjectMode`; no cloud alias is required.
- Every screenshot, seed and automated test uses clearly synthetic names and records.
- No service-account JSON keys are required; prefer workload/CLI identity and runtime service accounts.

## Validate before deployment

Use Node 22 locally and in CI. The repository's engine, Firebase Functions runtime and App Hosting target are aligned to Node 22.

```bash
nvm use
npm ci
npm audit --audit-level=high
npm run lint
npm run typecheck
npm test
npm run test:rules
npm run test:integration
npm run functions:build
npm run build
npm run test:e2e
npm run test:e2e:live
```

Do not deploy a commit with skipped/failing checks. Rule tests must exercise the exact checked-in `firestore.rules` and `storage.rules`.

Run emulator suites sequentially: they share local ports and clear only their explicit synthetic test project. The callable and live-browser harness uses the Firebase `demo-` project prefix, which disables access to non-emulated resources for that project. Live browser tests force every Firebase public config value, refuse a missing local emulator harness, never reuse an existing server and build the production application before testing. CI has a separate required `live-browser` job. Traces contain only synthetic records and are retained privately for seven days on failure.

Pickup hardening changes credential evidence: old credentials/verifications without membership/grant/staff/attendance versions must not authorize release. There is no deployed database to migrate at present. In any future pre-release rehearsal, revoke old synthetic passes, issue replacements with current grants and rescan. Do not backfill versions to make old release evidence valid. Staff-assisted replacement preserves the authorized guardian. The staff scanner UI remains incomplete; backend verification alone is not an operational release station.

## Deploy backend resources

After approval, deploy development/staging first. Never run a production command from an unreviewed branch.

```bash
firebase use staging
firebase deploy --only firestore:rules,firestore:indexes,storage,functions
```

Confirm deployed rule versions, function region/runtime, Scheduler job identity, Secret Manager access and Cloud Logging entries. Exercise registration, cross-organization denial, assigned-room denial, pickup restriction, credential replay/replacement and private-media revocation against staging.

## App Hosting and GitHub

Use feature branches and pull requests. Because GitHub plan enforcement is unavailable, maintain the release gate procedurally: do not merge or tag a release until CI, rules, browser and artifact-only CodeQL jobs pass. Inspect the CodeQL SARIF artifact before release until GitHub Code Security becomes available. Re-check branch rules and restore SARIF upload after any plan change.

Connect App Hosting only after staging billing authorization. Automatic rollouts must remain disabled until a protected equivalent release process is available. The checked-in `apphosting.yaml` sets conservative scaling limits; configure environment variables in each backend's settings. Use distinct backends/projects for staging and production.

## App Check rollout

1. Deploy registered clients with App Check token auto-refresh.
2. Monitor valid/invalid request metrics in development and staging.
3. Correct kiosk, CI and local-debug registration gaps.
4. Enable enforcement in staging and run full operational tests.
5. Enable production enforcement product-by-product with rollback ownership assigned.

## Staging smoke test

Use only the synthetic demonstration organization. Verify App Hosting rollout, Auth, membership revocation, Firestore/Storage rules, Functions, indexes, Scheduler, PWA installation, push enrollment, system health and public/private route boundaries. Run full parent, teacher, volunteer, administrator and kiosk workflows, including concurrency and failure cases. Record browser emulation separately from physical-device evidence.

## Rollback

App Hosting rollback uses a prior known-good rollout. Functions and rules are versioned from Git commits; redeploy the last approved commit rather than editing the console. Database schema changes must remain backward compatible for at least one release so application rollback remains possible. For data mutations, use compensating operations and preserve audit/incident evidence.

## Current deployment status

- Local production build: verified for the current milestone; strict types, unit tests and Functions build also pass.
- Emulator Firestore and Storage rules: 31 tests pass on the pickup-release-hardening milestone; 22 callable workflows and 4 production-build live-emulator browser tests also pass.
- Firebase rules/functions/index deployment: not performed.
- App Hosting backend/rollout: not created.
- Staging URL: none.
- Production project/URL: none.
- Required server secret: `PICKUP_TOKEN_PEPPER`; it has not been created in a cloud project.
- Required client configuration: Firebase web app values plus reCAPTCHA Enterprise App Check site key; not configured for staging.

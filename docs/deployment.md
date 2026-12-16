# Deployment runbook

## Final security release — 2026-12-16

PR #84 was squash-merged through protected `main` as `121d511d8aa4e95faa5415db277f9ba58b79adf3` and tagged `v0.11.2-final-security-release`. The release contains the SR-20 invitation-token retention correction and immutable CI action references. Required quality, analysis, source/secret scan, rules, callable integration, browser, live-browser, and CodeQL checks passed before merge.

Firestore indexes/rules, Storage rules, and the existing Node 24 Functions were deployed to synthetic staging successfully. App Hosting rollout `build-2026-12-16-001` reached terminal `SUCCEEDED` with `reconciling: false`; Cloud Run reports `griggskids-build-2026-12-16-001` as latest ready revision at 100% traffic. The rollout was created from the exact merged SHA. A non-sensitive `/sign-in` health probe returned HTTP 200. This is deployment evidence only, not authenticated role, App Check, physical, external-delivery, MFA/recovery, restoration, or production-activation acceptance.

The staging URL remains `https://griggskids--griggskids-abe36.us-east4.hosted.app`. No real data, protected credential material, privileged IAM/Auth/App Check configuration, or external notification provider was changed. The next task is guided owner acceptance beginning with the synthetic Owner role.

## Unified design release — 2026-12-13

PR #74 merged through protected `main` as `5b29a01494cffa9584c7a6f1c654ee97869150f1` and was tagged `v0.11.0-unified-design-system`. The authorized App Hosting rollout `build-2026-12-13-001` reached terminal `SUCCEEDED` with `reconciling: false` for the existing synthetic-only `griggskids-abe36` staging backend. Build metadata matched the exact full SHA, and Cloud Run reports serving revision `griggskids-build-2026-12-13-001` at 100% traffic.

This release is an application/design and local-test-harness update; no production project, real family data, privileged Auth/IAM/App Check configuration, or external notification provider was changed. CI evidence is green for CodeQL, source/secret scan, quality, rules, callable integration, browser, and live-browser checks. Route availability or HTTP 200 is not authenticated role/App Check acceptance.

## Functional closure — verified deployment — 2026-12-12

PR #72 merged as `48a9910` and was tagged `v0.10.18-functional-closure`. Firebase rules/indexes, Storage rules, and Functions deployed successfully to the existing synthetic-only `griggskids-abe36` project; transient Cloud Functions mutation-quota responses were retried by the CLI and the deploy completed. App Hosting rollout `build-2026-12-12-004` is terminal `READY`, and build metadata maps it to the exact merge SHA `48a991075cf0fe4a7683605e08cd232120fd6bfb`. This is deployment/build evidence, not authenticated staging role, normal App Check, physical acceptance, external delivery, or production activation.

## 2026-12-12 unified simulated notification and branding release

PR #66 merged as `6f5b36b`, tagged `v0.10.15-unified-notification-branding`, after all required CI checks passed. Firebase rules, indexes, Storage rules, and Functions deployed successfully to the existing synthetic-only `griggskids-abe36` project. The large Functions update encountered transient Cloud Functions mutation-quota 429 responses and completed after CLI retry; no alternate project or privileged configuration was used. App Hosting rollout `build-2026-12-12-001` reached `SUCCEEDED` from the exact merged commit. Non-sensitive HTTPS smoke returned 200 for `/sign-in`, `/community`, `/reports`, and `/settings`. This is route/build evidence only: authenticated role acceptance, normal App Check, physical FCM/email delivery, provider acceptance, and production activation remain open.

## 2026-12-11 scheduled community publication — pending release

The current working slice is commit `81922b2` / PR #58. It adds optional administrator scheduling for organization announcements and a transactional, duplicate-safe publication pass to the existing 15-minute maintenance job. Local callable, unit, build, lint, typecheck, and connected browser evidence is green. Two GitHub Actions attempts failed before executing any job steps, so the previous `v0.10.8` rollout remains the deployed checkpoint; deployment evidence for this slice will be recorded only after an executed, green CI run and merge. Media processing, external notification delivery, authenticated role/App Check acceptance, physical acceptance, and production activation remain open.

## 2026-12-11 administrator form response review release

PR #57 merged as `6fdb94a`, tagged `v0.10.8-forms-review-integration`, and deployed to the existing synthetic-only Firebase project. App Hosting rollout `build-2026-12-11-003` reached `SUCCEEDED` from the exact merged commit. Non-sensitive staging HTTP smoke returned HTTP 200 for `/sign-in`, `/forms`, `/volunteers`, and `/migration`. The release adds a bounded administrator response-review projection to the immutable forms workflow; parent response projections remain minimized. Community media processing, external delivery, authenticated role/App Check acceptance, physical acceptance, and production activation remain open.

## 2026-12-11 recovery and volunteer recurrence release

PR #55 merged as `2a7f094`, tagged `v0.10.7-recovery-volunteer-recurrence`, and deployed to the existing synthetic-only Firebase project. App Hosting rollout `build-2026-12-11-002` reached `SUCCEEDED` from the exact merged commit. Non-sensitive staging HTTP smoke returned HTTP 200 for `/sign-in`, `/volunteers`, and `/migration`. The release adds connected outcome recovery across consequential operations plus duplicate-safe volunteer recurrence and deterministic in-app reminder records. Authenticated role/App Check acceptance, external delivery, provider/operator actions, physical acceptance, and production activation remain open.

## 2026-12-11 functional completion recovery and migration rehearsal release

PR #54 merged as `60721e5`, tagged `v0.10.6-functional-completion-recovery-migration`, and deployed to the existing synthetic-only Firebase project. Firestore rules/indexes, Storage rules, and Functions deployed successfully; the one transient `respondToVolunteerAssignment` update was retried and completed successfully. App Hosting rollout `build-2026-12-11-001` reached `SUCCEEDED` from the exact merged commit. Non-sensitive staging HTTP smoke returned 200 for `/sign-in` and `/migration`. This release adds server-authorized operation-status recovery, explicit client outcome states, and resumable/compensating synthetic migration rehearsal. Authenticated role/App Check acceptance, provider/operator actions, physical acceptance, and production activation remain open.

## 2026-12-10 synthetic Planning Center migration rehearsal release

PR #53 merged as `489cd1d`, tagged `v0.10.5-planning-center-migration-rehearsal`, and deployed to the existing synthetic-only Firebase project. Firestore rules/indexes, Storage rules, and Functions deployed successfully, including `previewMigration` and `reviewMigration`. App Hosting rollout `build-2026-12-10-004` reached `SUCCEEDED` from the exact merged commit; `/migration` returned a non-sensitive HTTP 200 smoke response. This release does not connect to Planning Center, import records, create access grants, or close any provider, App Check, operator, physical, or production gate.

## 2026-12-08 final Priority 1 software-remediation release

PR #44 merged as `d886b41`, tagged `v0.9.9-final-priority1-remediation`, and deployed to the existing synthetic-only staging project. Firestore rules/indexes, Storage rules, and all Functions deployed successfully from the same merged source. App Hosting rollout `build-2026-12-08-004` reached `SUCCEEDED` with `reconciling: false`. Non-sensitive HTTP smoke returned 200 for `/sign-in`, `/operations`, and `/families/changes`.

This is deployed source/build evidence only. Normal supported-browser App Check and role acceptance, operator/provider findings, physical adult identity/release, camera/tablet/printer/FCM behavior, backup restoration, and live operations remain unverified or blocked. No real data, production project, additional billable resource, credential, Auth export, or privileged authentication configuration was used.

## 2026-12-08 independent verification release

PR #43 merged as `cf343a6`, tagged `v0.9.8-security-verification`, and deployed to the existing synthetic-only staging project. Firebase rules/indexes, Storage rules, and Functions deployed from the merged release. App Hosting rollout `build-2026-12-08-003` completed successfully from the exact merge commit. Non-sensitive HTTP smoke returned 200 for `/sign-in`, `/operations`, and `/families/changes`.

This release contains focused projection corrections and the independent verification report. Normal supported-browser role/App Check workflows, MFA/recovery, SR-22 operator/provider disposition, physical adult identity, physical hardware, restoration, and live operations remain unverified or blocked. No real data, production project, additional billable resource, credential, Auth export, or privileged authentication configuration was used.

## 2026-12-08 security-remediation release

PR #39 is merged as `9ba1003` and tagged `v0.9.7-security-remediation`. The release contains the focused Priority 1 authorization/lifecycle hardening described in [security-remediation-register.md](security-remediation-register.md). All six required CI checks passed. Firebase rules/indexes, Storage rules, and Functions deployed successfully, and App Hosting rollout `build-2026-12-08-002` completed successfully from the exact merged SHA. SR-22 operator/provider follow-up, normal App Check role acceptance, MFA/recovery, and physical acceptance remain open.

The release was verified locally with 42 unit, 34 rules, 39 callable integration, and 42 desktop/mobile Playwright/axe tests, plus typecheck, lint, production build, Functions artifact, and App Check boundary checks. No production project, real data, or additional billable resource was used.

Post-deploy non-sensitive HTTP header smoke returned HTTP 200 for `/sign-in`, `/operations`, and `/families/changes`. This is deployed route/build evidence only; it is not supported-browser role acceptance or normal App Check attestation evidence.

## 2026-12-07 attendance reconciliation release

The latest verified checkpoint is `86c0438` / `v0.9.5-attendance-reconciliation-service-closure`, merged through PR #37. Firestore rules/indexes and Functions deployed successfully, and the App Hosting rollout from this exact commit completed on the existing `griggskids-abe36` staging backend. Staging HTTP smoke returned 200 for `/sign-in`, `/operations`, and `/families/changes`. No production activation, real data, new project, or credential change is authorized.

## Current staging configuration — 2026-12-07

Latest verified rollout: PR #37 merged as `86c0438`, tagged `v0.9.5-attendance-reconciliation-service-closure`, and deployed to the existing synthetic-only project. The App Hosting backend reports `reconciling: false`; non-sensitive HTTPS smoke returned `/sign-in`, `/operations`, and `/families/changes` HTTP 200. Supported-browser role/App Check acceptance and physical operational gates remain separate and open.

Release gate update: PR #21 merged at `d9f3a57`, but merged-commit CI caught newly reported dependency advisories. That commit was **not tagged or deployed**. The corrective branch updates `websocket-driver` to 0.8.3 and the affected nested `minimatch` to 11.0.10. The Functions lockfile already had the fixed WebSocket dependency.

The same check exposed an existing runtime support mismatch: installed Firebase 13.4.0 dependencies require Node >=24.12.0, despite earlier passing Node 22 tests. Source/CI/Functions now target Node 24 with strict installation checks; the hosting backend must be changed to `nodejs24` before the next verified rollout. This is a runtime compatibility correction, not a framework rewrite. [App Hosting supports Node 24](https://firebase.google.com/docs/app-hosting/frameworks-tooling), [Cloud Run lists Node 24](https://docs.cloud.google.com/run/docs/runtimes/nodejs), and installed Firebase CLI 15.37.0 marks `nodejs24` GA. The older Firebase Functions management page still lists only Node 20/22; use the current runtime support matrix and verified CLI rather than that stale list.

This section supersedes historical Spark/billing blockers below. Blaze is active. Existing project `griggskids-abe36`, web app `1:189913408056:web:fd4f675a64819cb18efccd`, backend `griggskids` in `us-east4`, URL https://griggskids--griggskids-abe36.us-east4.hosted.app. Synthetic staging only.

### Local emulator parity

Use `npm run dev:local` for Antigravity and local connected-interface review. It builds the isolated Functions artifact, starts Auth on `127.0.0.1:9099`, Firestore on `127.0.0.1:8080`, Functions on `127.0.0.1:5001`, and Storage on `127.0.0.1:9199`, seeds `demo-griggs-kids-local` / `synthetic-griggs-local`, and launches the current application at `http://127.0.0.1:3000`. The eight local account passwords are stored only in the ignored owner-readable `.local-emulator-access.local` file. The client refuses emulator mode for `griggskids-abe36` or any deployed environment, so this workflow cannot silently connect local development to staging or production. The ordinary `npm run dev` remains the intentionally disconnected preview used by the preview browser suite.

GitHub connection: private `hchenderson/GriggsKids`, root `/`, branch `main`; automatic rollouts disabled. Runtime Node 24, backend environment `staging`, loading `apphosting.staging.yaml` over the base configuration. Firebase web identifiers, public VAPID (`NEXT_PUBLIC_FIREBASE_VAPID_KEY`) and reCAPTCHA site key are public client configuration, not server credentials. Pickup pepper belongs in Secret Manager and only credential Functions need access; the hosting runtime does not.

On 2026-12-05, following explicit owner approval, created Standard/Native `(default)` in `nam5` with deletion protection, preserving the original empty named `default`. The application SDK and Storage authorization use `(default)`. The new database has the inspected deny-all baseline release `cloud.firestore`; application rules/indexes await verified deployment. API reports `freeTier: false`; do not assume a second free database allowance. Storage bucket `griggskids-abe36.firebasestorage.app` remains `us-east1`. No existing database/bucket recreated or location changed; no records seeded. Measure cross-region latency/transfer costs. See [database management](https://firebase.google.com/docs/firestore/manage-databases).

Missing supporting APIs enabled; Enterprise App Check provider connected with one-hour TTL, score threshold 0.5 and only staging domains. Email/password and Google enabled; hosting Auth domain added. Successful attestation, enforcement and provider flows remain deployment smoke-test gates.

After all required CI checks on the exact merged commit pass:

```sh
git status --short
gh repo view hchenderson/GriggsKids --json isPrivate,defaultBranchRef
gh run list --branch main --limit 20
firebase apphosting:rollouts:create griggskids --project griggskids-abe36 --git-commit VERIFIED_FULL_SHA
```

Never substitute an unchecked branch tip. Deploy rules/indexes/functions from the same verified source only after database/secret/IAM prerequisites pass. CI has no cloud deployment credentials. Do not enable automatic rollouts to bypass private-plan branch-rule limitations. Proposed hosting limit is three instances, minimum zero, 512 MiB, concurrency 40; this is not a spending cap or measured capacity guarantee.

Previous rollout `build-2026-12-06-004` served merged commit `d2a9e5f` after PR #32. The current rollout `build-2026-12-06-005` serves `6bf653e` and adds the service administration slice and resilient local port coordination. No cloud data or Functions/rules infrastructure changed by the staging application deployment. See [handoff](handoff.md) for current status. CodeQL was replaced because its license does not authorize ordinary private Free-plan scanning; historical statements below are not current licensing guidance.

### Functions upload boundary

Deployment correction: first attempt from `51b1a90` uploaded source but stopped before endpoint creation because the Secret Manager IAM path treated the documented short account form literally (`Invalid service account (griggs-pickup@)`). Runtime now constructs full addresses from Firebase's reserved `GCLOUD_PROJECT`, refuses a missing/invalid project, and tests the full resolved addresses. No broad IAM fallback, enforcement bypass, extra secret version or key was created. The corrected source is merged as `3e6f956`; all 19 Functions are now active in `griggskids-abe36`.

2026-12-05 restricted runtime preparation: created `griggs-functions@griggskids-abe36.iam.gserviceaccount.com` and `griggs-pickup@griggskids-abe36.iam.gserviceaccount.com`, each with zero user-managed keys. Both have `roles/datastore.user` conditioned on exactly `projects/griggskids-abe36/databases/(default)` plus project App Check token verification. Neither receives Editor, Auth administration, Storage administration or access to the preserved named database. Generated a 48-byte cryptographic pickup pepper directly into Secret Manager version 1; only the pickup identity has a secret-level accessor grant. No secret value was printed, saved locally or committed.

Runtime code uses the full `griggs-functions@PROJECT.iam.gserviceaccount.com` identity; only issue, verify and replace credential callables use the full `griggs-pickup` identity and bind the pepper. `getPickupContext` no longer binds a secret it does not use. Missing accounts or project IDs must fail, never fall back to default Editor. The artifact test asserts all 19 identities and exact secret bindings. These source changes require PR/merged CI before cloud deployment; IAM configuration alone is not proof of runtime access. See [runtime identities](https://firebase.google.com/docs/functions/manage-functions#set_a_service_account) and [database IAM conditions](https://firebase.google.com/docs/firestore/manage-databases#configure_per-database_access_permissions).

Hosting IAM: removed the unnecessary Admin SDK administrator role from `firebase-app-hosting-compute@griggskids-abe36.iam.gserviceaccount.com`, retaining provider build/runtime and repository-read roles. Verify the next build after this narrowing. Default Compute/App Engine identities have pre-existing Editor grants and must not serve as the business Functions runtime; use a dedicated least-privilege identity. No secrets currently exist in the application secret inventory.

`npm run functions:build` compiles the workspaces and prepares `deployment/functions`. Firebase uploads that isolated directory, not the development workspace. Its checked-in `package.json` and lockfile include the private domain package using `file:domain`; only compiler-generated JS/types are copied. No registry publishing, source maps, root dependencies, local secrets or environment files are needed in the upload. The packaging script refuses manifest drift or unexpected generated file types. Update both manifests/lockfiles when runtime dependencies change.

`npm run test:functions-artifact` installs the allowlisted artifact in a fresh temporary directory, audits its production dependencies, verifies all 19 endpoints load without root workspace links, verifies scaling defaults and checks all 18 callable wrappers against missing/invalid App Check plus already-consumed attestation. CI quality requires this check. Emulator tests use this same artifact and a generated local-only secret that is removed afterward.

The database prerequisite is resolved. Cloud deployment still requires a restricted runtime identity, `roles/firebaseappcheck.tokenVerifier`, and Secret Manager `PICKUP_TOKEN_PEPPER` bound only to credential functions. No long-lived service-account key is needed. Positive attestation / consumption must be verified on staging; the local HTTP tests do not prove valid reCAPTCHA tokens. See [Firebase dependency handling](https://firebase.google.com/docs/functions/handle-dependencies) and [App Check callable enforcement](https://firebase.google.com/docs/app-check/cloud-functions).

## Historical pre-staging deployment evidence

Repository delivery is connected; the following paragraph is historical pre-staging evidence. Current staging is deployed as described above. The private repository is `https://github.com/hchenderson/GriggsKids`; the earlier released application commit was `ad72b547c75b6170c9c207cf5323ee4b493f966c` (PR #18), tagged `v0.7.0-pickup-release-hardening`. The baseline remains `v0.1.0-foundation`. GitHub Actions and Dependabot are active. CodeQL analysis can run, but GitHub rejects SARIF uploads because GitHub Code Security is not enabled for the private repository's current plan. The workflow therefore retains its SARIF as a private seven-day artifact; GitHub's code-scanning alert interface remains unavailable. GitHub also returned HTTP 403 when configuring private-repository branch protection/rules because that feature requires GitHub Pro for this repository; it must not be made public as a workaround. GitHub documents that [private SARIF upload requires GitHub Code Security](https://docs.github.com/en/code-security/reference/code-scanning/sarif-files/troubleshoot-sarif-uploads#upload-fails-because-github-code-security-is-disabled).

## Verified infrastructure inventory

The authenticated Firebase inventory found one existing Griggs Kids candidate:

| Project | Observed state | Safe conclusion |
| --- | --- | --- |
| `griggskids-abe36` | Active Firebase project; current operator has Owner; one web app; Spark plan; Auth/FCM/Datastore-related APIs present; App Hosting, Firestore API, Scheduler and Secret Manager APIs not enabled | Candidate staging project only. No deployment or billable API enablement was performed. App Hosting cannot be enabled until an explicitly authorized Blaze upgrade. |

No `griggs-kids-staging` or `griggs-kids-production` project was found. Unrelated Ledgerly, Pantrywise and other projects were not modified. Production is not configured or active.

## Environment topology

Use four isolated environments. Local development and test use emulators and synthetic records. Staging and production require distinct Firebase projects; do not share Auth users, Firestore databases, buckets, service accounts, App Check registrations, secrets or Scheduler jobs.

Local development uses `npm run dev:local`. It writes a temporary Firebase CLI configuration at the repository root, selects the preferred ports from `firebase.json` or the next free port when another local process is listening, and records the non-secret mapping in ignored `.local-emulator-ports.local`. `GRIGGS_LOCAL_AUTH_PORT`, `GRIGGS_LOCAL_FIRESTORE_PORT`, `GRIGGS_LOCAL_FUNCTIONS_PORT`, and `GRIGGS_LOCAL_STORAGE_PORT` can pin individual ports. The client, callable emulator, Admin SDK, and reset command consume the same mapping; no local command targets the staging project.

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

Use Node 24.12 or newer in major 24 locally and in CI. The repository's engine, Firebase Functions runtime and next App Hosting target are aligned to Node 24. Current deployed v0.8.0 remains Node 22 until the verified replacement rollout; passing tests alone did not establish dependency support.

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

## Phase V verified staging deployment — 2026-12-15

- Merged application source: `e883405c08373f80c9fd33196b44f1be31d0b0e2` (PR #81, protected squash merge).
- App Hosting rollout: `build-2026-12-15-001`, terminal `SUCCEEDED`/`READY`, `reconciling: false`.
- App Hosting source correspondence: exact merged SHA `e883405c08373f80c9fd33196b44f1be31d0b0e2`.
- Serving revision: `griggskids-build-2026-12-15-001`, 100% traffic.
- Firebase Functions: deployment completed; the CLI encountered transient mutation-rate 429 responses and resolved them through bounded retries. No function remained failed at completion.
- Staging URL: https://griggskids--griggskids-abe36.us-east4.hosted.app
- Health evidence: unauthenticated request redirected to `/dashboard`; this does not establish authenticated acceptance or App Check telemetry correlation.

- Local production build: verified for the current milestone; strict types, unit tests and Functions build also pass.
- Emulator Firestore and Storage rules: 31 tests pass on the pickup-release-hardening milestone; 22 callable workflows and 4 production-build live-emulator browser tests also pass.
- Firebase rules/functions/index deployment: application rules/indexes and Storage rules are deployed to the existing `(default)` database/bucket; the current Functions set, including family administration callables, is active with restricted runtime identities.
- App Hosting backend/rollout: existing `griggskids` backend is serving `build-2026-12-07-002` / merged commit `be37b30`.
- Staging URL: https://griggskids--griggskids-abe36.us-east4.hosted.app
- Production project/URL: none.
- Required server secret: `PICKUP_TOKEN_PEPPER`; existing enabled version 1 is bound only to the pickup runtime identity on the three credential callables.
- Required client configuration: Firebase web app values, public VAPID key and reCAPTCHA Enterprise App Check site key are configured for staging; positive callable consumption and notification delivery remain unverified.
## Current staging configuration — 2026-12-10

Branding/customization release `v0.10.4-branding-customization` is merged at `a5d85f0`. Firebase rules/indexes, Storage rules, and Functions deployed successfully to `griggskids-abe36`; App Hosting rollout `build-2026-12-10-003` reached `SUCCEEDED`. Non-sensitive HTTPS smoke returned HTTP 200 for `/settings` and `/volunteers`. This confirms public route availability only; authenticated role, normal App Check, approved asset, and physical acceptance remain open.

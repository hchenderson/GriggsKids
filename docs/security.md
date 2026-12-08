# Security and safeguarding

## Independent review checkpoint — 2026-12-07

See [security-review-v0.9.5.md](security-review-v0.9.5.md) for current defects, remediation and verification limits. Read-only staging inspection confirms Firestore/Storage App Check ENFORCED, administrative MFA DISABLED, PITR DISABLED, dedicated business/pickup runtime identities and residual legacy Editor grants. Normal supported-browser/physical acceptance and restore remain open. Credential-free administrative release is disabled; manual entry of a full authorized credential remains available. Historical risk/verification statements below are not production certification.


Synthetic provisioning is an explicit operator action limited to the approved staging project. It refuses unrelated existing users/organizations and emulator overrides, uses create-only atomic Firestore writes, and never resets passwords or re-enables existing disabled users. Credential manifests are exclusive-created, symlink-rejected and owner-only 0600; no values are logged. Synthetic email verification bypass is confined to invented `.invalid` fixture accounts and is not evidence of real verification/recovery delivery. Service-account address correction preserves the same least-privilege roles; no permission expansion is used to fix the CLI's shorthand failure.

2026-12-05 staging IAM: dedicated business and pickup runtime identities have only database-conditioned `datastore.user` on `(default)` and App Check token verification. Only pickup identity can read the application pepper, generated directly in Secret Manager; zero user-managed keys. Source pins identities and only three credential callables bind the pepper; context reads do not. Artifact tests assert identity/secret isolation. Runtime/API evidence remains required after deployment; Admin SDK still bypasses client rules, so per-command authorization remains mandatory.

2026-12-04 release gate: post-merge CI blocked `d9f3a57` before rollout on newly reported `websocket-driver` denial-of-service advisories ([crash](https://github.com/advisories/GHSA-mxfr-rg9v-vp3c), [memory exhaustion](https://github.com/advisories/GHSA-pgmr-8h6h-x8vv)) and a [low-severity matcher cache issue](https://github.com/advisories/GHSA-3924-r96c-gp9w). The corrective source locks 0.8.3 / 11.0.10, respectively. The app does not implement a WebSocket server with this transitive dependency, but the affected package is removed rather than exempted from the audit. Strict engine checks also prevent repeating the unsupported Node 22 / Firebase 13 installation. Full Node 24 regression and CI are required before release; no security gate is disabled.

## Staging configuration review — 2026-12-04

Blaze/staging authorized; no real data or production activation. App Hosting automatic rollouts disabled because private Free-plan branch enforcement is unavailable; deploy exact commits after all CI checks. Public browser API key restricted to staging origins and Auth/token/App Check/installation/FCM registration/Firestore/Storage APIs, excluding unrelated AI/SQL APIs. Enterprise App Check provider uses domain restrictions, one-hour TTL and 0.5 risk threshold; actual positive/negative attestation tests remain pending. No debug token or service-account key deployed.

Build/client environment validation rejects incomplete deployed configuration, real-project emulators, staged production IDs and mismatched sender/app identifiers. Local tests explicitly use demo-only project IDs. Connected unfinished pages withhold demonstration transaction controls. Google popup Auth requires `same-origin-allow-popups`; framing remains denied. CodeQL's private-code license restriction applies even without SARIF upload; Gitleaks and Semgrep CE replace it, without claiming equivalent analysis depth. See [public audit](public-release-audit.md).

Cloud IAM inspection found unnecessary `roles/firebase.sdkAdminServiceAgent` on the App Hosting compute identity. That one membership was removed with the policy etag preserved; all other principals and the hosting computeRunner/Developer Connect read roles remain. The Next.js host currently needs no Admin SDK database/Auth/FCM administration. The provider's computeRunner role still includes broad build/storage permissions and needs further resource-scope review. Default Compute/App Engine accounts retain pre-existing Editor grants; do not deploy business Functions under those accounts. Provision a dedicated restricted runtime identity before Functions deployment. No secret values were retrieved and no long-lived keys created.

## Baseline controls

The standalone Functions artifact is clean-installed outside the workspace in CI; all 19 endpoint manifests are checked for scale-to-zero and conservative limits. Runtime initialization occurs before ESM endpoint construction. All 18 callable handlers reject `app.alreadyConsumed` before any business operation, and the web command adapter requests limited-use App Check tokens. Packaged HTTP tests reject missing/invalid attestations; direct-handler tests exercise consumed attestations. These local checks do not substitute for valid-token verification with deployed provider/IAM configuration. Pickup idempotency and authorization remain independent checks.

- Default-deny Firestore and Storage rules.
- Separate Firebase projects, buckets, Auth data, service accounts, and secrets for every environment.
- Verified email before registration submission or private access.
- Administrative MFA required in Firebase Identity Platform policy before production launch.
- App Check with reCAPTCHA Enterprise monitored first, then enforced for Auth, Firestore, Storage, and callable Functions.
- Current organization membership checked on every protected read and inside consequential transactions.
- Least-privilege service accounts; no long-lived service-account keys on developer machines or in GitHub.
- Secret Manager for pickup token pepper and third-party provider credentials.
- Audit records for access grants, overrides, attendance transitions, pickup verification, releases, exports, incidents, and exceptional platform access.
- Dependency audit, permitted Gitleaks/Semgrep CE analysis, rule tests, domain tests, and browser tests in CI.

## Primary threats and mitigations

### Cross-organization access

Every ministry record is nested under an organization. Rules use the organization ID from the path and a direct membership lookup. Functions reconstruct references from validated IDs and never accept caller-provided Firestore paths.

### Household enumeration and claiming

Applicants submit a free-form household reference for staff reconciliation. The API never returns household search results to a pending user. Imported Planning Center records create no Auth membership or access grants.

### Unauthorized child release

Digital tokens use a 256-bit HMAC-derived secret over an organization-bound, operation-tagged tuple and are stored only as HMAC digests. Short codes do not authorize release. Staff verification is rate-limited and creates a two-minute, single-use verification bound to the staff identity, permission version and attendance revision. Checkout transactionally rechecks credential expiry/revocation, current guardian membership/grant versions, effective/expiry times, child status, actual assigned classroom and pickup restrictions. It records the credential, authorized guardian, releasing staff, method, time, receiving adult and any approved exception. Possession of an old scan cannot outlive a replaced pass or revoked guardian grant.

### Stale roles

Firestore rules and callable transactions read the current membership document. Revocation takes effect without waiting for custom claims. Custom claims may optimize navigation but must never be the sole authorization source.

### Shared kiosk leakage

Production kiosk mode must use a dedicated device identity, memory-only session state, short inactivity timeout, explicit completion reset, disabled browser autofill, no service-worker record caching, no unrestricted search, and remotely revocable device enrollment.

### Sensitive notification leakage

Push, SMS, and email bodies contain only a neutral prompt to open the authenticated app. Medical, incident, custody, and assistance reasons never appear in lock-screen text.

### Incident integrity and restricted evidence

Assigned classroom personnel may submit an incident, but only administrators or explicitly granted reviewers can read or manage the restricted content. Review starts once, changes append an amendment with prior values, all commands use optimistic revisions and idempotency records, and resolution requires both review and a guardian-notification decision. Direct incident and attachment writes are denied. Attachments must remain unavailable until inspected server-side ingestion, retention, legal hold and audit controls are implemented.

### Emergency roster integrity

Activation snapshots only authoritative physical-attendance states and rejects a second unresolved emergency. Teachers and volunteers can read and reconcile only assigned-room child, staff, headcount and operation records; administrators receive organization scope. Every mutation rechecks active membership and permission in a transaction, requires an expected revision and idempotency key, and writes audit evidence. A numerical headcount cannot resolve an individual. Final resolution requires every person to be reconciled, and any use of offline records requires a different active administrator to complete the second review. Direct client writes are denied. Emergency notification fan-out is not claimed or simulated until delivery infrastructure is implemented and verified.

## Production launch gates

Do not place real family or child data in the system until all of the following pass:

- independent Firebase projects are provisioned and IAM reviewed;
- administrator MFA and account recovery are tested;
- App Check enforcement metrics show legitimate clients are covered;
- Firestore and Storage rules tests run against the exact deployed rules;
- pickup issue, verify, revoke, partial-sibling, restriction, replay, and manual-exception scenarios pass in staging;
- printer and kiosk identities are enrolled and revocable;
- backup export and restore are tested;
- retention, privacy, incident response, consent, photography, and custody policies receive leadership/legal approval;
- accessibility testing includes keyboard, screen reader, zoom, reduced motion, contrast, phone, and tablet workflows;
- a safeguarding lead performs an operational tabletop exercise.

## Incident response

1. Protect children first; use the emergency procedure if physical safety may be affected.
2. Revoke affected user/device membership and pickup credentials.
3. Preserve audit metadata and Cloud Logging without copying personal content into tickets or chat.
4. Rotate relevant secrets and invalidate sessions.
5. Determine organizations, records, and time window affected.
6. Notify the designated safeguarding, privacy, and church leadership contacts.
7. Follow legal notification requirements and document decisions.
8. Correct the control, test it in staging, and conduct a blameless review.

Never delete audit or incident evidence during response. Restrict it under a legal hold instead.

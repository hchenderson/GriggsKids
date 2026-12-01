# Phase II handoff

Last updated: 2026-11-30. This handoff includes the attendance correction milestone on `phase-ii/attendance-corrections`. It is not a production-readiness declaration.

## Repository

| Item | Current state |
| --- | --- |
| GitHub | `https://github.com/hchenderson/GriggsKids` |
| Ownership / visibility | `hchenderson/GriggsKids`, private, current operator has administrator access |
| Default branch | `main` |
| Verified baseline | `7dd9801fae6f150f0977f2f0dfe2f1cb29a492b9` |
| Baseline release | `v0.1.0-foundation` |
| Active milestone branch | `phase-ii/attendance-corrections` |
| Current verified main | `9430bd284389f97b925449395924943f5af65942` |
| Latest release | `v0.2.1-integration` |
| Pull requests | [#10](https://github.com/hchenderson/GriggsKids/pull/10), [#11](https://github.com/hchenderson/GriggsKids/pull/11) and [#12](https://github.com/hchenderson/GriggsKids/pull/12) are merged; [#13](https://github.com/hchenderson/GriggsKids/pull/13) is the attendance correction milestone |
| Branch enforcement | GitHub returned HTTP 403: private-repository rules require a paid plan; procedural PR gates are in use |
| CodeQL | Analysis supported; native SARIF upload/code-scanning UI blocked by private-plan GitHub Code Security. Workflow retains private seven-day SARIF artifacts. |

Do not merge a milestone until quality, security-rules, callable-integration, browser and artifact-only CodeQL pass. Dependabot pull requests are independent and must not be merged without changelog, compatibility and full-suite review.

## Application milestone

Implemented in this branch:

- Non-enumerating parent family registration with a safe unconfigured preview and verified-Auth submission path.
- Live authorized registration queue and explicit child-by-child administrative grant review.
- Independent legal guardian, record view, check-in, pickup, consent and emergency-contact grants with effective/expiry/version fields.
- Transactional approval/rejection, inbox notice and audit, including monotonic permission versions when an account is re-approved.
- Checkout receiving-adult evidence and immutable release records.
- Pickup restriction rechecks at issue, verification, lost-pass replacement and final release.
- Failed pickup-token attempts that persist to a rate window before generic denial, and verification idempotency bound to credential/child/staff.
- Retry-safe lost credential replacement and old-credential revocation.
- Capacity/revision-aware classroom transfer with separate transfer history.
- Narrower assigned-classroom Firestore reads, kiosk enumeration denial, inbox isolation and private-media revocation controls.
- Direct community and profile photo uploads denied until a consent-aware metadata-removal/compression processor exists.
- Responsive mobile drawer focus management, safe-area navigation, active navigation state and resolved dashboard contrast defects.
- Auth/Functions/Firestore emulator harness using an explicit synthetic local-only pickup pepper and non-existent Firebase project ID.
- Callable submit/approve registration verification, failed-token rate persistence, post-scan restriction enforcement, revoked-token denial, single-release checkout concurrency, final-seat transfer concurrency and cross-organization denial.
- Two-person attendance correction proposal/review with expected-revision aborts, immutable before/after history, coherent corrected timestamps, direct-write denial and no checkout bypass.
- Live-config-aware correction center, navigation, desktop/mobile synthetic screenshots and axe coverage; every mutation remains disabled in unconfigured preview mode.

The authoritative completion matrix is [`requirements-traceability.md`](requirements-traceability.md); module summaries are in [`module-status.md`](module-status.md). Major unfinished modules include live attendance UI integration, kiosk/device identity, emergency/incident/assistance operations, volunteer scheduling, community mutation/media processing, communications delivery, events, curriculum, forms, authoritative reporting, branding administration, Planning Center migration, printing agent and system health.

## Verification evidence

| Check | Result |
| --- | --- |
| Formatting/diff integrity | `git diff --check` passed |
| ESLint | Passed with zero warnings |
| Strict TypeScript | Passed |
| Unit tests | 15 passed |
| Callable integration | 4 synthetic end-to-end workflows passed against Auth, Functions and Firestore emulators |
| Firebase Functions build | Passed |
| Production Next.js build | Passed; 19 static routes generated |
| Firestore rules | 15 passed |
| Storage rules | 5 passed |
| Browser/accessibility | 24 passed across Chromium desktop and iPhone-sized Chromium emulation |
| Dependency audit | 0 known vulnerabilities at `high` threshold and above; npm reported 0 total |
| CodeQL | Artifact-only security-extended analysis passed; downloaded SARIF contained 0 results |
| Secret/source scan | No matching private key, GitHub token, Firebase Admin key or committed pickup pepper found |
| Safari / physical devices | Not performed |

Responsive synthetic-data screenshots and review evidence are in [`ui-ux-review.md`](ui-ux-review.md). The structured security analysis and unresolved launch risks are in [`threat-model.md`](threat-model.md).

## Firebase

| Item | Current state |
| --- | --- |
| Candidate project | `griggskids-abe36` |
| Observed plan | Spark |
| Current access | Owner |
| Staging configuration | Not provisioned; candidate inspected only |
| App Hosting | Not enabled; requires explicitly approved Blaze billing |
| Staging deployment / URL | None |
| Production project | None; must be distinct from staging |
| Required server secret | `PICKUP_TOKEN_PEPPER`, unique per environment, not created |
| Required client values | Firebase web config plus reCAPTCHA Enterprise App Check site key |

No unrelated Firebase project was modified. No cloud API, project, billing link, secret or rollout was created. See [`deployment.md`](deployment.md) for the approved sequence after billing authorization.

## External dependency checklist

### Software implementation

- Extend callable coverage to check-in, credential replacement/replay and emergency reconciliation before treating the complete safeguarding workflow as operationally verified.
- Complete every remaining item in [`development-checklist.md`](development-checklist.md), preserving the status classifications in the traceability matrix.
- Continue inspecting artifact-only CodeQL SARIF on every milestone; PR #12's final artifact contained zero results after its file-race finding was corrected.

### Firebase configuration

- Explicitly approve or decline a Blaze billing account for staging.
- Decide whether `griggskids-abe36` is the staging project or authorize creation of a distinct staging project.
- Approve required services, region, budget amount/recipients, backup retention and production-project timing.
- After approval, configure Auth providers, App Check, Firestore, Storage, Functions v2, Scheduler, Secret Manager, FCM, monitoring and App Hosting using [`deployment.md`](deployment.md).

### GitHub permissions

- Upgrade the repository/account plan if enforced private branch rules, GitHub Code Security SARIF ingestion or additional secret-scanning features are required.
- Do not make the repository public as a workaround.

### Hardware

- Provide exact kiosk/tablet models, local-agent host, printers, drivers and label stock dimensions.
- Perform controlled label, retry, offline and uncertain-output tests before claiming hardware compatibility.

### Brand assets

- Provide approved horizontal, vertical and standalone logos; light/dark variants; favicon/PWA sources; and print/email usage guidance.
- Current marks are clearly temporary and must not be represented as an approved logo redesign.

### Planning Center data

- Provide synthetic or redacted format samples first, then actual exports/API credentials only with separate explicit import authorization.
- A real import must not begin until dry run, access-grant review, rollback/reconciliation and the dual-run checklist are approved.

### Church policy decisions

- Approve custody/restriction/manual release, temporary caregiver, incident/attachment, photography, consent, retention/legal hold, backup, emergency, outreach, quiet-hours and notification policies.
- Define who may perform exceptional access and whether dual approval is required for custody and release changes.

### Physical-device testing

- Test VoiceOver and current Safari on physical iPhone/iPad.
- Test the selected kiosk in portrait/landscape, idle reset, autofill/history/cache protection, camera scanning and supervised-access mode.
- Conduct a Sunday operations pilot and emergency/offline tabletop with synthetic records before real data is entered.

## Production-readiness statement

Griggs Kids is **not production-ready**. The current branch materially improves safeguarding, authorization, accessibility, traceability and callable verification, but critical live workflows, the remaining concurrency matrix, staging infrastructure, physical-device/hardware evidence and church policy approvals remain incomplete.

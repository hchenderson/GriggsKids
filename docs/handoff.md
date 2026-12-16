# Phase III handoff

## Autonomous final-acceptance preparation — 2026-12-16

Public-safe tooling added on top of `v0.11.2-final-security-release` provides a credential-safe headed staging role runner (`npm run verify:staging-roles`) and a fail-closed plan-only production architecture helper (`npm run plan:production`). The runner pauses for normal owner sign-in in an isolated browser context and never handles credentials or tokens. No production resources were created, no live notifications were sent, and no restricted incident material was published. See [automated acceptance](automated-acceptance-v0.11.2.md) and [production architecture plan](production-architecture-plan.md).

## Final security release — 2026-12-16

PR #84 was squash-merged through protected `main` as `121d511d8aa4e95faa5415db277f9ba58b79adf3` and tagged `v0.11.2-final-security-release`. All required CI and CodeQL checks passed. The SR-20 correction now returns the one-time staff invitation token only from the original successful response; idempotency replays and operation/status records are token-free, and terminal accepted, cancelled, and expired invitations delete the private token-hash record. The workflow action references are pinned to reviewed immutable SHAs without changing triggers or permissions.

Synthetic staging deployment completed: Firestore indexes/rules, Storage rules, and Functions deployed successfully; App Hosting rollout `build-2026-12-16-001` is terminal `SUCCEEDED` with `reconciling: false`, and Cloud Run serves `griggskids-build-2026-12-16-001` at 100% traffic. The rollout was created from the exact merged application commit. A non-sensitive `/sign-in` probe returned HTTP 200. These results do not close authenticated role, normal App Check telemetry, physical pickup, FCM, MFA/recovery, backup restoration, policy, or SR-22 provider gates.

Exact next task: begin guided owner acceptance group 1 with the synthetic Owner role at `https://griggskids--griggskids-abe36.us-east4.hosted.app/sign-in`. The owner must enter credentials manually through the normal authentication flow. Record only role label, device/browser, route, UTC timestamp, pass/fail, and sanitized evidence identifiers; never record credentials, tokens, QR contents, medical details, or family data.

## Phase VI software closure checkpoint — 2026-12-15

Branch `fix/sr20-invitation-retention` is based on the public-safe merged baseline after Phase V. It contains a narrow SR-20 correction: the original staff-invitation response is the only path that receives the one-time token; the idempotency record and replay/status path contain only sanitized invitation metadata. Accepted, cancelled, and expired invitations delete their private token-hash document. The connected interface does not auto-retry or display a missing token and directs an administrator to cancel and reissue through the approved private channel.

The same branch pins the existing checkout, setup-node, setup-java, upload-artifact, and CodeQL actions to reviewed immutable commit SHAs without changing workflow triggers or permissions. Local evidence is 81 unit tests, 47 callable emulator workflows on isolated loopback ports, typecheck, lint, and Functions packaging. A default-port integration attempt was stopped before execution because an existing Firestore emulator occupied 8080; the existing process was not terminated. The isolated-port rerun passed 47/47.

No application merge or deployment was performed for this slice. Exact next task: review the focused PR and its required CI/security checks; after owner approval, merge if checks remain green. App Check telemetry correlation, deployed role acceptance, physical pickup, FCM, MFA/recovery, backup restoration, policy approval, and the original SR-22 provider disposition remain open.

## Phase V staging release — 2026-12-15

PR #81 was squash-merged as `e883405c08373f80c9fd33196b44f1be31d0b0e2` after CI, CodeQL, source/secret scan, rules, callable integration, browser, and live-browser checks passed. The reviewed public-safe changes are deployed to synthetic staging: App Hosting rollout `build-2026-12-15-001` is `SUCCEEDED`/`READY`, source correspondence is the exact merged SHA, and Cloud Run serves `griggskids-build-2026-12-15-001` at 100% traffic. Firebase Functions deployment completed, including `acceptStaffInvitation` and `getOperationStatus`; transient Cloud Functions mutation-quota retries resolved successfully.

The public staging URL remains `https://griggskids--griggskids-abe36.us-east4.hosted.app`. A non-authenticated health probe redirected to `/dashboard`; this is availability evidence only and does not establish authenticated role acceptance, App Check telemetry correlation, or physical acceptance. The original SR-22 provider incident remains open. Exact next task: owner-run deployed synthetic role acceptance and the two-device classroom/pickup rehearsal, with App Check log correlation performed read-only in Cloud Console.

## Phase IV final integration and acceptance — 2026-12-15

The Phase IV review remains on `staging-acceptance-readiness` at `8d13fa2` plus the local recovery-adoption changes. The App Check behavioral harness remains passed; Cloud Logging correlation is still open because both the named rotation configuration and the default gcloud configuration return the sanitized `APP_CHECK_LOG_QUERY_PERMISSION_DENIED` classification for the staging project. Neither configuration uses the disabled rotation service account. No IAM, deployment, credential, or restricted incident-document action was performed.

The common client outcome-recovery helper was adopted in the connected organization settings, staff membership, staff invitation create/accept/cancel, and restricted incident create/update paths. New invitation acceptance requests bind organization, actor, command, canonical payload, and a stable operation key; unknown outcomes preserve that key, do not submit a replacement request, and do not display an invitation token. Legacy invitation callers remain accepted without recovery metadata. Existing recovery evidence remains valid for attendance, pickup, emergency, forms, volunteer, migration, reporting, and service lifecycle workflows.

Focused verification after this change: 80 unit tests, typecheck, lint, and production build passed. Existing Phase III evidence remains 47 callable workflows, 41 security-rules tests, and 179/179 synthetic-document restoration. No merge or deployment was performed. Exact next task: owner/operator decision on temporary project-scoped Logging read access, followed by the consolidated deployed-role and two-device physical acceptance session.

## Consolidated production-readiness Phase II — 2026-12-15

The clean public-safe integration branch is `staging-acceptance-readiness`, currently six commits ahead of `origin/main` (`99ae29a`) and based on the reconciled public-safe rotation/App Check history. The branch adds a sanitized App Check diagnostic failure classifier and expands [owner-action-register.md](owner-action-register.md) into the single owner/operator checklist. Restricted incident records, credentials, protected manifests, and cloud deployment changes remain outside this branch.

Bounded App Check investigation: the named `griggskids-rotation` configuration resolves the intended staging project, while sanitized Logging API metadata and a bounded `logging read` both exit with `APP_CHECK_LOG_QUERY_PERMISSION_DENIED`. This is a permissions limitation, not an empty successful query, CLI syntax failure, or evidence that App Check enforcement is absent. No raw stderr, logs, tokens, or credentials were printed. Firebase operator read-only logging review remains required.

Phase II autonomous evidence remains: 80 unit tests, rotation runtime smoke, restore unit tests, typecheck, lint, Functions packaging, production build, 47 callable emulator workflows, 41 Firestore/Storage rules tests, and the synthetic 179-document restore rehearsal. The post-classifier rerun passed 80 unit tests, 47 callable workflows on isolated ports 9720–9723, 41 rules tests on the exact synthetic rules project, typecheck, lint, packaging, and production build. Existing callable evidence covers notification lifecycle/simulated delivery and synthetic Planning Center preview, resumable execution, status recovery, reconciliation, and compensating rollback. Physical FCM, provider-backed restore, MFA/recovery, deployed role acceptance, physical release, and production policy gates remain open.

Exact next task: complete the public-safe local checks, publish only this reviewed branch, open a PR for the pinned CI/Gitleaks/Semgrep/CodeQL/regression checks, and do not merge or deploy. If GitHub authentication or runner provisioning remains unavailable, preserve the local checkpoint and report that external blocker.

## Consolidated production-readiness worktree — 2026-12-14

Local branch `staging-acceptance-readiness` is based on the public-safe rotation branch and the verified App Check harness. It contains no restricted incident records, credentials, protected manifests, or cloud deployment changes. The branch adds a sanitized multi-resource App Check log diagnostic, a disposable Firestore backup/restore exercise, and a public-safe owner action register.

Verification: 79 unit tests, rotation runtime smoke, restore unit tests, typecheck, lint, Functions packaging, production build, 47 callable emulator workflows, 41 Firestore/Storage rules tests, and the synthetic 179-document restore rehearsal passed. The restore rehearsal resumed an interrupted batch, replayed idempotently, matched checksums, preserved synthetic audit evidence, and removed its temporary namespaces. The repository’s pinned Gitleaks/semgrep scan remains CI-owned; the local npm audit endpoint was unavailable because the registry could not be reached. The rules suite passed after the runner was aligned to its exact synthetic `griggs-kids-rules-test` project ID; no rules or application code were changed.

App Check telemetry diagnostics tried Cloud Functions and Cloud Run resource types, callable-verification labels, App Check fields, verification-object fields, and the available seven-day window. The later bounded classification returned `APP_CHECK_LOG_QUERY_PERMISSION_DENIED` for all six variants after both a Logging API metadata check and a safe one-entry read failed with the same permission class. No raw logs were printed. This leaves the telemetry correlation finding open without blocking unrelated synthetic development. Browser App Check results remain as previously recorded.

Exact next task: run the pinned source/secret scan and standard rules workflow in CI when authorized, then have the Firebase operator review the sanitized App Check logging query failure with the explicit named configuration. Do not push, merge, deploy, modify IAM, access protected credentials, or activate production.

## Synthetic staging App Check harness — local checkpoint

A local-only headed-browser harness is available at `scripts/staging-app-check-acceptance.mjs` with the command `npm run verify:staging-app-check`. It is fixed to project `griggskids-abe36`, region `us-central1`, and the read-only `getReportingContext` callable. It requires explicit synthetic-staging confirmation, rejects emulator environments, uses manual browser authentication, and never captures or prints credentials, ID tokens, App Check tokens, request bodies, or raw logs.

Read-only deployed metadata confirms `projects/griggskids-abe36/locations/us-central1/functions/getReportingContext`, revision `getreportingcontext-00012-wav`, callable deployment labels, and update time `2026-12-12T13:51:21Z`. The harness uses Firebase’s documented `resource.type="cloud_function"`, function/region, and `labels.firebase-log-type="callable-request-verification"` filter. A sanitized query from `2026-12-13T00:00:00Z` through the checkpoint returned zero entries; the positive browser call therefore still requires a fresh operator run and log propagation before App Check acceptance can close. The earlier Cloud Run/text-field query was not the documented callable-verification filter.

The harness runs a valid client-SDK report call, then two authenticated negative cases by removing or replacing only the App Check header at the browser network boundary. It checks authenticated-session continuity, generic callable rejection, zero allowlisted business-mutation requests, and sanitized Cloud Logging classifications from the official `callable-request-verification` filter. It reports `app_check_validated` or `app_check_rejection_verified` only when matching `VALID`, `MISSING`, or `INVALID` evidence is available; otherwise it leaves the result explicitly pending or inconclusive.

Focused harness tests: 6 passed. The owner command and safe Storage procedure are documented in [staging-app-check-harness.md](staging-app-check-harness.md). No App Check bypass, IAM change, credential rotation, push, merge, or deployment was performed.

## v0.11.0 unified design release — merged staging checkpoint — 2026-12-13

PR #74 merged through protected `main` as application commit `5b29a01494cffa9584c7a6f1c654ee97869150f1` and was tagged `v0.11.0-unified-design-system`. The approved hybrid design is now in the connected application: Companion family workflows, Desk administration/operations, and Gathering Place community surfaces share one token/component system. The merge also retains fail-closed dynamic emulator-port handling and live-browser endpoint propagation.

Fresh verification: 52 unit tests, 41 Firestore/Storage rules tests, 47 callable emulator workflows, 56 connected browser/accessibility tests, and 8 isolated live emulator browser tests passed; CodeQL, source/secret scan, quality, rules, callable, browser, and live-browser CI checks passed. A historical prose false positive was handled with a path- and phrase-specific Gitleaks allowlist; no credential value was exposed.

Staging rollout `build-2026-12-13-001` reached terminal `SUCCEEDED` with `reconciling: false`. Build metadata maps it to the exact merged SHA `5b29a01494cffa9584c7a6f1c654ee97869150f1`; Cloud Run reports `griggskids-build-2026-12-13-001` at 100% traffic. No authenticated deployed-role/App Check or physical acceptance is implied. Production remains inactive and synthetic-only staging data is unchanged.

Exact next task after terminal deployment evidence: owner-led authenticated staging and physical acceptance using [acceptance-testing.md](acceptance-testing.md) and [production-readiness-register.md](production-readiness-register.md). Do not add feature work until the owner records acceptance findings or approves the next milestone.

## Owner-reported iPhone parent acceptance — 2026-12-13

The owner reports that all ten categories of the deployed iPhone parent experience passed with no defects or additional observations: Safari sign-in, installed PWA launch, parent dashboard, family/child information, assigned forms and consent, mobile pre-check-in, digital pickup pass, community feed, notification permission request, and sign-out/account switching. This is recorded as owner-reported physical acceptance and does not require repetition without a demonstrated regression or material change.

The report establishes successful user-visible parent interaction only. It does not establish App Check token acquisition or enforcement evidence, FCM delivery, physical camera/QR scanning, receiving-adult identity verification, or staff-authorized child release. Classroom tablet acceptance, coordinated two-device pickup, supported-browser App Check evidence, and the remaining production gates remain open. The exact procedures and direct staging routes are in [acceptance-testing.md](acceptance-testing.md); the consolidated operator actions are in [production-readiness-register.md](production-readiness-register.md).

## Physical operational acceptance preparation — 2026-12-13

No new physical evidence was supplied in this checkpoint beyond the accepted iPhone parent result. The existing staging application remains the target for owner execution. The acceptance guide now contains the supported-browser App Check evidence procedure, direct role routes, classroom tablet scenario, two-device pickup sequence, negative credential/restriction cases, and synthetic Sunday rehearsal/reset instructions. The recovery matrix classifies remaining legacy administrative writes by consequence; no demonstrated child-release safety defect was found, but high-consequence incident, organization-setting, and staff-invitation writes remain production-gated until response-loss recovery is explicitly accepted.

Exact next owner action: run the sanitized supported-browser App Check procedure, then complete the classroom tablet and two-device pickup rehearsal with synthetic children. Record only device, role label, timestamp, sanitized outcome, and audit identifiers; do not record credentials, tokens, QR contents, medical details, or real family information.

## Unified design verification checkpoint — 2026-12-13

The isolated `unified-design-system` branch remains based on the functional-closure baseline. Verification compared the connected routes listed in [interface-inventory.md](interface-inventory.md) with [design-system-v0.11.md](design-system-v0.11.md), the shared shell, contextual surfaces, and the existing owner-review captures. No application control, Firebase boundary, or safeguarding regression was demonstrated. The only implementation correction was test-harness plumbing: callable integration now derives the Functions emulator endpoint from the selected local Firebase config, so alternate-port verification cannot silently connect to the default port.

Evidence at this checkpoint: 52 unit tests, 41 Firestore/Storage rules tests, 47 callable emulator workflows, and 56 connected desktop/mobile browser and accessibility tests pass. Typecheck, lint, Functions build/package, and production build pass. The rules suite used an alternate local Firestore/Storage port because unrelated Java process 71941 occupies port 8080; that process was not terminated. The callable suite passed against isolated Auth/Firestore/Functions/Storage emulators on the temporary 9710–9713 mapping. Screenshots were refreshed by the browser suite; they remain synthetic local review evidence.

Responsive evidence covers automated 390px mobile and 1280px desktop flows, plus owner-review captures at mobile, tablet, and desktop widths. Remaining owner review is visual/usability judgment across the requested viewport matrix, authenticated role navigation, and organization-specific branding. No merge or staging deployment was performed.

Direct local review routes (connected synthetic environment): `http://localhost:3002/design-studio`, `/sign-in`, `/dashboard`, `/check-in`, `/pickup`, `/operations`, `/classrooms`, `/volunteers`, `/community`, `/forms`, `/reports`, `/settings`, and `/migration`. Authentication remains required for protected routes; no credentials are recorded here.

Exact next task: owner review the unified application and refreshed screenshots, record any observation in [owner-acceptance-issues.md](owner-acceptance-issues.md), and explicitly approve or request focused corrections before merge. Keep the branch isolated and do not deploy.

## Unified design system — isolated local implementation checkpoint — 2026-12-13

Branch `unified-design-system` is an isolated worktree at `.worktrees/unified-design-system`, based on the verified functional-closure baseline. Commit `f6e6e24` establishes the shared hybrid design system and adds the approved Unified concept to the local design studio; checkpoint commit `4153216` adds the owner-review captures and documentation. `main`, the owner-acceptance worktree, and staging were not modified. The original Companion, Desk, and Gathering Place explorations remain available in `.worktrees/design-interactive-concepts` for comparison.

The connected application now uses shared Griggs Kids tokens, primitives, shell navigation, responsive table/status semantics, and contextual surfaces: Companion for parent workflows, Desk for administration and operations, and Gathering Place for community. Existing Firebase connections, authorization, persistence, safeguarding controls, and operation-recovery boundaries are unchanged. The unified local server is running with the isolated `demo-griggs-kids-local` project and explicit emulator ports 9509–9512; the fixture loaded 179 synthetic documents and eight synthetic roles. Routes `/design-studio`, `/sign-in`, `/dashboard`, and `/community` returned HTTP 200 from port 3002.

Verification at this checkpoint: typecheck, lint, and production build passed; the local Functions/Auth/Firestore/Storage emulators started successfully; no staging deployment or merge was performed. The Next build reports the existing multiple-lockfile root warning only. Owner review of authenticated role-specific screens, physical devices, App Check, and all existing production gates remains outstanding.

Exact next task: owner review the unified local design at `http://localhost:3002/design-studio` and connected application at `http://localhost:3002/sign-in`, comparing the original concepts before any merge or deployment. Record visual/usability defects in the owner issue register; do not begin unrelated feature work.

## Functional closure checkpoint — 2026-12-12

## Owner acceptance environment — prepared 2026-12-12

The next activity is owner-led design/usability and connected synthetic acceptance review. Use [owner-acceptance-launcher.md](owner-acceptance-launcher.md) with `npm run dev:local`; it starts the same application components against the isolated `demo-griggs-kids-local` Auth, Firestore, Functions, and Storage emulators and keeps the eight synthetic-account credentials in the ignored owner-only `.local-emulator-access.local` file. The launcher links to major modules, defines the 12 repeatable scenarios, records the desktop/tablet/mobile viewport matrix, and points to the empty [owner issue register](owner-acceptance-issues.md). No proposed design concepts are present in the repository yet; the current functional UI is the only reviewable concept, so no redesign or experiment was started.

Exact next task: open the printed `npm run dev:local` URL in Antigravity, verify the `Local Development · Emulator data only` indicator, and conduct owner review with synthetic accounts. Do not reset local data without warning, merge design experiments, deploy review changes, or begin another feature module before owner feedback identifies a concrete defect.

Source main is `48a9910`; latest application release is `v0.10.18-functional-closure`. App Hosting rollout `build-2026-12-12-004` is terminal `READY` and its build metadata maps to commit `48a991075cf0fe4a7683605e08cd232120fd6bfb`, confirming the exact merged application is serving.

The functional-closure release adds bounded historical report definitions (recorded no-shows, configurable absence threshold, first-time/returning household semantics, historical classroom assignments, incident follow-up aggregates), an idempotent six-hour scheduled reporting snapshot with freshness state, and actor/command/payload-bound outcome recovery for parent-registration approval. The recovery matrix is [docs/recovery-coverage-matrix.md](recovery-coverage-matrix.md).

Verification: 52 unit tests, 47 callable emulator workflows, 41 Firestore/Storage rules tests, 56 connected desktop/mobile browser and accessibility tests, typecheck, lint, Functions build/package, production build, diff checks, and all required PR #72 checks including CodeQL pass. The reporting workflow verifies scheduled snapshot replay and organization settings persistence; parent-registration approval verifies replay and changed-payload denial. Firebase backend deployment completed, and the terminal App Hosting build is `build-2026-12-12-004` from the exact merged SHA. The temporary synthetic integration secret artifact was moved to `/private/tmp/griggskids-integration-secret-recovery.local`; no credential value was read into output.

Exact next task: owner-led design and usability review using the interface inventory, screenshots, local Antigravity environment, and acceptance checklist. Do not begin another feature module until that review identifies a concrete defect. Preserve explicit limits for visitor-specific reporting, policy-defined outreach beyond incident follow-up, static/PWA branding, App Check role acceptance, physical acceptance, MFA/recovery, backup restoration, SR-22, and production activation.

## Branding asset propagation — merged/deployment checkpoint — 2026-12-12

PR #70 merged as application commit `9e941d3`, tagged `v0.10.17-branding-assets`. It adds a narrow authenticated asset path: active organization members may read only validated primary/horizontal/vertical/icon branding paths; writes remain denied and revocation is evaluated by Storage rules. The connected shell resolves the organization’s primary processed asset through Firebase Storage and falls back to the existing colored monogram when no asset exists or retrieval fails. Local emulator configuration now includes the Storage emulator for this client path.

Verification at that earlier checkpoint: 41 Firestore/Storage rules tests, 52 unit tests, 48 connected desktop/mobile/accessibility tests, typecheck, lint, production build, diff checks, and all required PR #70 checks including CodeQL passed. Storage rules deployment completed. App Hosting rollout creation succeeded from `9e941d3`; later build metadata verification superseded the then-stale rollout-list observation and confirmed `build-2026-12-12-003` is `READY` from the intended commit.

Exact next task: once the provider exposes the new rollout terminal state, record its identifier; then continue only with the remaining independently actionable gaps: full report definitions/scheduled aggregation, older outcome-recovery adoption, and operator/provider/physical acceptance gates. Preserve the explicit limitations for authentication-screen branding, static manifest/PWA identity, print/email/welcome surfaces, and all external/physical gates.

## Expanded reporting and branding propagation — merged/deployment checkpoint — 2026-12-12

PR #68 merged by squash as application commit `e4ba18b`, tagged `v0.10.16-reporting-brand-propagation`. This slice adds bounded family/child planning metrics to the authoritative report context: active children, bounded new-household and returning-family signals, upcoming birthdays, classroom promotion review, consent expiration, and annual family-verification completion/due counts. Report CSV/PDF output includes the configured organization display name and these aggregate metrics. The report UI labels the bounded/time-zone semantics instead of presenting them as complete historical analytics.

The app shell now exposes organization primary/accent/surface CSS tokens and the existing ocean button uses the configured primary color. Safety-critical status colors remain application-controlled. Secure organization-scoped logo-variant processing from the prior release remains intact; actual asset retrieval and authentication/PWA/report-wide image propagation are still open.

Verification at that earlier checkpoint: focused reporting callable workflow, full callable emulator regression (47/47), unit tests (52/52), Firestore/Storage rules (40/40), end-to-end desktop/mobile/accessibility tests (48/48), typecheck, lint, production build, diff checks, and required PR #68 checks including CodeQL passed. The rollout-list observation was superseded by the later build-metadata verification recorded above.

Exact next task: once the provider exposes the new rollout terminal state, record its identifier and continue only with the remaining independently actionable gaps: complete surface-by-surface asset propagation, absence/outreach and historical reporting definitions, remaining older recovery adoption, and provider/physical acceptance gates.

## Final functional integration — recoverable local checkpoint — 2026-12-11

Current base was `main` `6cdd35e` / `v0.10.14-reporting-pdf`. PR #66 merged this slice as `6f5b36b`, tagged `v0.10.15-unified-notification-branding`, and the working tree is now on `main`.

Firebase rules, indexes, Storage rules, and Functions deployed to `griggskids-abe36`; the large Functions update encountered transient mutation-quota 429 responses and completed after CLI retry. App Hosting rollout `build-2026-12-12-001` succeeded from the exact merged commit. Non-sensitive staging HTTP smoke returned 200 for `/sign-in`, `/community`, `/reports`, and `/settings`. This is route/build evidence only: authenticated staging role acceptance, normal App Check, physical notification delivery, and production activation remain open.

Implemented locally: admin-only transactional notification-job creation, recipient reauthorization and preference/device checks at dispatch, simulated in-app/FCM/email receipts, scheduled due-job processing, cancellation, bounded dedupe, delivery reporting, and operation-status locations. Report exports now use outcome recovery and report aggregate delivery metrics. Branding uploads are admin-only, validated through `sharp`, metadata-stripped/compressed to WebP, and persisted as private organization-scoped variant paths. The focused community callable workflow passed 4 selected/43 skipped after correcting a transaction read/write ordering defect; typecheck and Functions build/package pass.

Preserved restrictions: no external notification provider, no real family records, no protected Auth/SR-22 material, no privileged IAM/App Check changes, no provider connection, no physical acceptance, and no production activation. Planning Center official documentation was consulted only for public capability notes: REST/JSON:API, OAuth/PAT authentication, and developer-account sample data are documented at https://developer.planning.center/docs/.

The focused synthetic branding-upload integration test and provider-specific Planning Center mapping baseline are complete. The full callable regression passes 47/47 workflows, rules 40/40, connected browser/accessibility 48/48, and typecheck, lint, Functions build/package, production build, and diff checks pass. Exact next implementation task: continue the remaining functional completion backlog with broader reporting metrics and surface-by-surface branding propagation. Keep external FCM/email, App Check role acceptance, physical tests, provider connection, and production activation gated. Kiosk, printing, events, and curriculum remain deferred.

## Public transition and integration checkpoint — 2026-12-11

Repository `hchenderson/GriggsKids` is now public with main protection requiring pull requests, the six existing CI/Security checks, conversation resolution, and no force pushes or branch deletion. Vulnerability alerts, Dependabot security updates, secret scanning/push protection, and public CodeQL workflow are enabled. The intentional Firebase browser API-key alert was classified as a false positive without changing Firebase configuration. SR-22 remains open and no protected Auth material was accessed.

PR #58 merged as `3dbbc03`, PR #59 merged as `3a09d53`, and PR #60 merged as `beda3ab`; their required checks passed, including CodeQL on the public repository. Release `v0.10.11-community-media-consent` is tagged. Backend rules/indexes/Storage/Functions deployment completed; App Hosting rollout `build-2026-12-11-005` succeeded.

PR #62 is merged at `d92d9c5`, tagged `v0.10.12-community-polls-resources`, and deployed to Firebase staging. App Hosting rollout `build-2026-12-11-006` succeeded for the exact merged commit. Notification registration is merged at `e1ba283` / `v0.10.13-notification-registration`; backend deployment completed and rollout `build-2026-12-11-007` succeeded. Reporting PDF export is merged at `317e0a1` / `v0.10.14-reporting-pdf`; Functions deployment completed and App Hosting rollout `build-2026-12-11-008` is queued. Exact next task: continue broader reporting metrics and delivery abstraction. Keep real external delivery gated.

## Community polls and resource sharing — recoverable local checkpoint — 2026-12-11

PR #62 is merged at `d92d9c5`, tagged `v0.10.12-community-polls-resources`, and deployed to Firebase staging. The new callable operations provide private poll responses and aggregate projections, organization/classroom-aware external resource projections, administrator publication/archival, idempotency, audit records, and direct-write-denied Firestore boundaries. The connected `/community` interface supports poll creation/voting and safe external resource publication.

Verification: focused callable integration passed 1 selected workflow with 46 unrelated workflows skipped; 40 rules tests, lint, typecheck, Functions build/package, production build, and 26 desktop/mobile operations browser tests passed. The focused workflow ran against the isolated demo project with Auth, Firestore, Functions, and Storage emulators. No physical FCM delivery or provider acceptance is claimed.

## Public repository transition checkpoint — 2026-12-11

The focused publication audit is recorded in [public-release-audit.md](public-release-audit.md). Current branch is `feature/community-media-quarantine` at `a02c0a8`, with a clean working tree before this checkpoint. The audit found no tracked or retained-artifact credentials or real ministry records in the accessible surface; public Firebase browser identifiers and the public VAPID key are intentional. Contributor identity metadata in Git history is an owner-visible disclosure item, not a credential. SR-22 restrictions remain in force and its raw evidence was not inspected or published.

The local integration harness now fails closed unless the synthetic `demo-griggs-kids-integration-test` project and loopback Auth/Firestore/Storage endpoints are used. A prior omitted-Storage-emulator attempt was stopped before a successful external mutation; corrected focused tests pass. `.github/workflows/codeql.yml` adds public-repository CodeQL analysis with job-scoped permissions.

Exact next task: complete the authorized GitHub visibility transition, configure public-repository protections and security alerts, then rerun PR #58's required checks once. If green, merge/tag/deploy the scheduled publication slice; next review and release the forms branch, then the dependent media branch. Do not deploy or merge while required checks fail. Continue synthetic-only development; kiosk, printing, events, curriculum, real notifications, and production operations remain gated.

## Protected community media continuation — 2026-12-11

Current working branch: `feature/community-media-quarantine`, based on `feature/forms-revocation-family-verification` at `fac3693`. It adds a protected `uploadCommunityMedia` callable and connected administrator media panel. The command uses actor/command/payload-bound idempotency, requires active published photography consent, quarantines source bytes through Admin SDK, validates image signatures and dimensions, strips EXIF/metadata with `sharp`, creates compressed and thumbnail WebP derivatives, deletes the quarantine source, and records an auditable media projection. The final transaction rechecks the post and consent state. Firestore media metadata and Storage writes remain denied to clients; Storage reads recheck current membership, child access, approved post state, and consent.

Verification: 48 unit tests, 40 Firestore/Storage rules tests, focused media callable workflow passed (with 46 unrelated workflows skipped), lint, typecheck, Functions build/package, production build, and 26 operations desktop/mobile browser tests passed. The integration harness was corrected to start the Storage emulator and set `FIREBASE_STORAGE_EMULATOR_HOST`; no real bucket or ministry data was used. The first full run was stopped after it revealed the missing emulator isolation; the corrected focused run passed. This is local evidence only.

Pending dependency chain is recorded in [pending-release-register.md](pending-release-register.md). PR #58 remains open and CI-blocked before runner assignment; the forms branch and media branch are not merged or deployed. Do not rerun GitHub Actions until the owner confirms account-level billing/usage state. Do not deploy or merge this slice while required CI is unavailable.

Exact next task: review the media boundary and continue on a new child branch with community polls/resource sharing, then FCM registration lifecycle/preferences and controlled delivery receipts. Preserve SR-22 restrictions, current consent/access checks, synthetic-only data, and the no-real-bucket local harness.

## CI recovery and independent functional-completion checkpoint — 2026-12-11

PR #58 (`feature/community-scheduled-publication`) remains open at `70a119c`, with `81922b2` as its prior commit. CI and Security attempts, including one rerun after GitHub reported Actions operational, failed in 1–2 seconds before any step executed; job metadata had no runner ID/name and the repository Actions policy is enabled with all actions allowed. The account-level usage endpoint requires an unavailable `user` scope, so allowance or billing exhaustion is not inferred. No workflow or application change was made to bypass the required gate, and no further identical reruns are justified. The prior deployed checkpoint remains `v0.10.8-forms-review-integration` / `build-2026-12-11-003`.

Independent work is isolated on `feature/forms-revocation-family-verification` from `origin/main` at `6fdb94a`; it does not include the unmerged scheduled-publication commits. This branch adds consent revocation, expiration and renewal state, immutable response history, photography consent categorization, bounded in-app renewal reminders, configurable guardian-scoped family verification, completion history, reviewed contact/low-risk child requests through `familyChangeRequests`, and current child-grant-derived classroom community audiences. Medical, allergy, emergency-contact, guardian, custody, caregiver, pickup, and photography authority changes remain specialized or external.

Local evidence on the independent branch: 46 synthetic callable workflows, including classroom audience delivery and revocation, 48 unit tests, 39 rules tests, 48 desktop/mobile browser/accessibility tests, typecheck, lint, Functions build/package, and production build pass. No deployment, staging-role acceptance, App Check acceptance, provider delivery, or real records are claimed. Exact next task: keep PR #58 pending until an operator verifies the Actions provisioning/billing condition, then run its required checks once; separately review and merge the independent branch only through normal CI and release authorization.

## Functional completion phase — recovery and volunteer recurrence — 2026-12-11

Current checkpoint is `main` at `2a7f094`, merged through PR #55 and tagged `v0.10.7-recovery-volunteer-recurrence`. App Hosting rollout `build-2026-12-11-002` reached `SUCCEEDED`. The requirement-level gap register is [functional-completion-gap-register.md](functional-completion-gap-register.md).

Implemented and deployed: an allowlisted `getOperationStatus` callable that is organization/path/command bound and readable only by the original active actor or an authorized administrator; a reusable `executeWithOutcomeRecovery` client helper that reports `confirmed`, `unknown`, or `rejected`; and synthetic Planning Center rehearsal execution with bounded resumable batches, provenance, revision checkpoints, idempotent operation records, and compensating rollback. Rehearsal records explicitly carry `authorizationGranted: false`; no family or authentication authority is created.

Verification: 48 unit tests, 39 rules tests, 4 focused outcome-recovery tests, 45 callable emulator workflows, and 48 desktop/mobile browser/accessibility tests pass, with lint, typecheck, app build, Functions build, and all required CI checks green. The emulator suite covers recurrence generation, duplicate-safe replay, emergency/service-lifecycle recovery, and migration recovery. The new rollout was verified from the exact merged SHA with non-sensitive HTTP 200 smoke on `/sign-in`, `/volunteers`, and `/migration`. This is local source/emulator/browser plus deployed route/build evidence, not authenticated staging role, App Check, or physical acceptance.

This slice adopts stable outcome recovery in the highest-consequence connected operations, including emergency and service lifecycle actions, and adds duplicate-safe volunteer recurrence plus synthetic in-app reminders. Exact next task after this checkpoint: complete consent-aware community publication and forms/review linkage, then reporting and branding propagation. Preserve synthetic-only data and all SR-22 restrictions. Do not begin kiosk, printing, events, or curriculum.

## Forms review linkage — working slice

The next focused branch is `feature/community-consent-integration` after `2a7f094`. It adds an authorized administrator response-review projection to the immutable forms workflow and a responsive `/forms` review table. Parents continue to receive only their own response metadata; administrators receive bounded answers, target labels, respondent identifiers, form/version, and timestamps through `getFormsContext`, with no direct Firestore access. Evidence: 45 callable emulator workflows, 48 unit tests, lint, typecheck, Functions build, app build, and 48 desktop/mobile browser/accessibility tests pass. This slice is not yet merged or deployed. Exact next task after its checkpoint: implement the smallest consent-aware community publication boundary, then continue the remaining forms/revocation integration gaps. Preserve synthetic-only data and all SR-22 restrictions.

## Owner-approved Planning Center migration rehearsal release — 2026-12-10

The sixth approved slice is merged through PR #53 at `489cd1d` and tagged `v0.10.5-planning-center-migration-rehearsal`. It adds a synthetic-only `/migration` center with bounded normalized household/guardian/child preview validation, duplicate and relationship-reference errors, sensitive-content warnings, opaque source hashing, persisted migration history, administrator-only audited rehearsal approval, and an explicit no-import boundary. It does not connect to Planning Center or create access grants.

Release evidence: 44 unit tests, 39 rules tests, 45 callable emulator workflows, 26 connected desktop/mobile browser tests, typecheck, lint, production build, Functions build, and all six CI checks passed. Firebase rules/indexes, Storage rules, and Functions deployed successfully. App Hosting rollout `build-2026-12-10-004` reached `SUCCEEDED` from the exact merged commit; `/migration` returned a non-sensitive HTTP 200 smoke response.

Provider-specific API/CSV field mapping, credentials, resumable apply, reconciliation, compensating rollback, real data, and production cutover remain external or separately authorized gates. Do not begin kiosk, printing, events, or curriculum from this checkpoint.

## Owner-approved branding and customization release — 2026-12-10

The fifth approved slice is merged through PR #52 at `a5d85f0` and tagged `v0.10.4-branding-customization`. It extends the existing organization-settings command with a validated branding schema, persistent display/short names, primary/accent/surface colors, an optional approved Storage path, an administrator-only editor and contrast preview, and live shell propagation. Primary/white contrast must be at least 4.5:1 and accent/white contrast at least 3:1; mandatory safeguarding, emergency, audit, and child-release semantics remain application-controlled.

Release evidence: typecheck, lint, production build, Functions build, 44 unit tests, 38 rules tests, 44 callable emulator workflows including permission/persistence/contrast rejection, 26 desktop/mobile preview browser tests, and all six required CI checks passed. Firebase rules/indexes, Storage rules, and Functions deployed successfully. App Hosting rollout `build-2026-12-10-003` reached `SUCCEEDED` from the merged commit; `/settings` and `/volunteers` returned non-sensitive HTTP 200 smoke responses. Approved asset upload/crops, favicon/PWA/email/print propagation, normal App Check, deployed role acceptance, and physical acceptance remain open.

Exact next task after release checkpoint: document and implement the Planning Center migration capability/rehearsal slice using synthetic records only. Do not import real records or begin kiosk, printing, events, or curriculum.

## Owner-approved reporting and analytics release — 2026-12-10

The fourth approved slice is merged to `main` through PR #51 at `9da88b0` and tagged `v0.10.3-reporting-analytics`. It replaces the synthetic reports page with bounded, organization-scoped reporting for attendance/release reconciliation, volunteer fulfillment, form responses, and moderated community engagement. The backend uses live Firestore records, organization time-zone-aware date bounds, administrator-only authorization, bounded reads, aggregate projections without child-level export rows, formula-injection-safe CSV generation, idempotent export operation records, and audit history. Direct report-operation reads and writes remain denied.

Evidence: 44 unit tests, 38 rules tests, 44 callable emulator workflows, 26 preview browser/axe tests, 8 authenticated emulator browser tests, typecheck, lint, production build, Functions build, and all six PR checks passed. Firebase rules/indexes, Storage rules, and Functions deployed successfully, including `getReportingContext` and `exportReport`. App Hosting rollout `build-2026-12-10-002` succeeded from `9da88b0`; `/reports` returned a non-sensitive HTTP 200 smoke response. No authenticated staging role or App Check acceptance is implied.

The current report scope intentionally excludes child-level exports, event/visitor/absence/outreach definitions, birthday/promotion reporting, PDF generation, scheduled aggregation jobs, and provider delivery metrics. Exact next task is branding and customization; preserve synthetic-only data, SR-22 restrictions, App Check, and all physical/operator acceptance gates.

## Owner-approved digital forms and consent release — 2026-12-10

The third approved slice is merged to `main` through PR #50 at `c08bbeb` and tagged `v0.10.2-digital-forms-consent`. It adds immutable form versions, typed acknowledgment/text/boolean/date fields, server-authorized publication, child-consent and household-access checks, immutable submitted responses, retry binding, audit records, and a connected `/forms` route. Direct Firestore reads and writes for forms, responses, and operation records remain denied.

Release evidence: 44 unit tests, 37 rules tests, 43 callable emulator workflows, targeted Chromium/mobile forms preview coverage, typecheck, lint, production build, Functions build, and all six PR checks passed. Firebase rules/indexes, Storage rules, and Functions deployed successfully. App Hosting rollout `build-2026-12-10-001` succeeded from `c08bbeb`; non-sensitive HTTPS smoke returned HTTP 200 for `/forms`. A Firestore-only additive reconciler created two missing synthetic forms documents without reading Authentication users or printing credentials under SR-22 restrictions. Local/staging fixture totals are 179 synthetic documents.

The forms builder remains intentionally narrow: conditional branching, richer templates, response review/history UI, revocation/history reporting, event-specific forms, and provider/deployed-role acceptance remain open. Exact next task is the reporting and analytics slice; preserve synthetic-only data, SR-22 restrictions, App Check, and all physical/operator acceptance gates.

## Owner-approved community and communications milestone — 2026-12-09

The community/communications slice is merged to `main` through PR #49 at `4a1288a` and tagged `v0.10.1-community-communications`. It adds organization-scoped `getCommunityFeed`, parent post submission, administrator moderation, comments, reactions, and revisioned notification-preference persistence. Parent posts remain pending until an administrator approves them. Direct Firestore writes remain denied.

Focused evidence currently passes: 44 unit tests, 36 rules tests, 42 callable emulator workflows, 42 preview browser/axe tests plus the two-project community preview check, typecheck, lint, production build, 8 fixture tests, and all six PR checks. Firebase rules/indexes, Storage rules, and Functions are deployed; App Hosting rollout `build-2026-12-09-002` succeeded and `/community` returned a non-sensitive HTTP 200 smoke response. A Firestore-only additive reconciler created two missing synthetic community documents without reading Authentication users or printing credentials under SR-22 restrictions. Local fixtures totaled 177 synthetic documents at this release. Media quarantine/compression/EXIF removal, FCM/email delivery, scheduled notification delivery, and deployed role/App Check acceptance remain open. Exact next task is the forms/consent slice above; provider-dependent communications delivery remains open.

## Owner-approved volunteer milestone — 2026-12-09

The owner superseded the prior kiosk/printing next assignment. Active development order is volunteer management and scheduling, community and communications, digital forms and consent, reporting and analytics, branding/customization, and Planning Center migration. Kiosk, printing, events, and curriculum are deferred. This milestone is merged to `main` at `a06f744` through PR #48 and tagged `v0.10.0-volunteer-management-scheduling`.

The volunteer slice adds organization-scoped `getVolunteerOperations`, profile/availability/clearance/training/qualification persistence, recurring schedule templates, draft/published assignments, server-side clearance/training/room/service/availability/conflict checks, revisioned accept/reject responses, transactional substitute requests and single-winner acceptance, staffing projections, participation history, scoped schedule indexes, and a connected responsive `/volunteers` interface. Direct Firestore writes remain denied. Assignment reminders are explicitly deferred to the communications notification resolver; no external message is sent.

Final evidence: 44 unit tests, 35 Firestore/Storage rules tests, 41 callable emulator workflows, 42 preview browser/axe tests, 8 authenticated local-emulator browser tests, typecheck, lint, production build, Functions artifact checks, and diff checks passed. All six required CI checks passed. A timestamp-normalization defect found by the focused workflow was corrected: Firestore Timestamp assignment intervals are now normalized before overlap checks. Firebase rules/indexes, Storage rules, and Functions deployed successfully; App Hosting rollout `build-2026-12-09-001` succeeded from `a06f744`; `/sign-in` and `/volunteers` returned non-sensitive HTTP 200 smoke responses. The staging fixture reconciler created exactly three missing volunteer Firestore documents; existing Auth accounts were left untouched because the legacy account reconciler is not used under SR-22's Auth-export restriction. Local reset now provisions 177 synthetic documents after explicit `npm run reset:local -- --confirm`; no existing local or staging record is overwritten by the additive fixture reconciler.

Exact next task after merging this slice: complete the community and communications milestone. Preserve SR-22 restrictions, App Check and deployed-role/physical gates, synthetic-only data, and the existing independent Priority 1 verification evidence.

## Final Priority 1 independent verification checkpoint — 2026-12-08

The independent verification report is [security-verification-v0.9.9.md](security-verification-v0.9.9.md). It reviewed v0.9.9 application commit `d886b41`, documentation checkpoint `fdfac0a`, and the focused follow-up correction on branch `security/verification-v0.9.9`. SR-10, SR-11, SR-14, and SR-16 passed focused source, rules, callable, and browser verification at the software boundary. The only demonstrated new defect was a legacy attendance-correction idempotency gap; proposal actor/hash binding and transactional review operation records were added without changing historical attendance evidence.

Final checkpoint: application commit `28a5cd3`, PR #46, release tag `v0.9.10-priority1-independent-verification`, Firebase Functions deployed, and App Hosting rollout `build-2026-12-08-005` succeeded. Staging route smoke returned HTTP 200 for `/sign-in`, `/operations`, and `/families/changes`.

Verification after the correction: 44 unit tests, 34 rules tests, 40 callable emulator workflows, 42 preview browser/axe tests, typecheck, lint, production build, Functions build/package, and diff checks passed. The callable emulator reports `app: MISSING` by design; normal-provider App Check and authenticated staging role acceptance remain unverified. No physical testing or SR-22 provider action was performed.

Current findings remain accurately classified: SR-10/SR-11/SR-14/SR-16 are independently verified software boundaries but remain partial for deployed/physical acceptance; SR-12, SR-13, SR-18, SR-19, SR-20, and SR-22 remain external/operator/provider/policy gates. The legacy envelope migration is deferred as a non-destructive compatibility task. Exact-request server retries are safe, but a uniform client outcome-unknown/status-lookup workflow remains a live-operations requirement.

Kiosk and printing software development may proceed next under isolated synthetic local/emulator conditions; this review did not start it. Physical kiosk operation, production data, and live ministry operations remain prohibited. Exact next task: begin a separate kiosk/printing implementation slice only after preserving this verification checkpoint.

## Final Priority 1 software-remediation checkpoint — 2026-12-08

This checkpoint is application commit `d886b41`, merged by PR #44, tagged `v0.9.9-final-priority1-remediation`, and deployed as App Hosting rollout `build-2026-12-08-004` from the existing synthetic staging project. Firebase rules/indexes, Storage rules, and Functions deployed successfully from the same source. Non-sensitive smoke returned HTTP 200 for `/sign-in`, `/operations`, and `/families/changes`.

Implemented: minimal authorized classroom-directory callable and narrowed classroom reads; transfer synchronization and active-attendance archive guards; emergency-mode attendance coordination; session-boundary cleanup for auth/membership changes, bfcache/visibility, inactivity, and service-worker cache messages; recoverable scheduled activation after missed scheduler execution; shared service-time-zone age/late-arrival enforcement; and actor/command/canonical-payload retry binding across the updated consequential operation stores.

Verification completed before documentation: 44 unit, 34 rules, 40 callable emulator, and 42 preview browser/axe tests passed after the last assistance/incident idempotency changes. Typecheck, lint, production build, and Functions build/package passed. The existing live-emulator browser evidence remains synthetic and does not establish normal App Check or physical acceptance.

SR-22 remains open and its restrictions remain unchanged: no Auth hash configuration, Auth export, token, protected credential file, raw incident transcript, or unrestricted environment was read or printed; the drafted Firebase Support request was not submitted. External/operator findings and physical gates remain open. Exact next task is a separate independent verification review of this release; do not begin kiosk/printing automatically.

## Independent security verification — 2026-12-08

The independent verification report is [security-verification-v0.9.7.md](security-verification-v0.9.7.md). It reviewed baseline application commit `9ba1003` and documentation checkpoint `18bd20f`, beginning with the sanitized SR-22 incident disposition and continuing through authorization projections, shared-device cleanup, service lifecycle/retry behavior, and all original findings. The focused correction commit is `9b4a347`, merged by PR #43 as `cf343a6`, tagged `v0.9.8-security-verification`, and deployed as App Hosting rollout `build-2026-12-08-003`; it does not certify production.

The review independently passed the three demonstrated Critical fail-closed paths in source and synthetic emulator workflows. It found two residual projection defects in the baseline and corrected them in `9b4a347`: family context now removes unrelated household/classroom identifiers and minimizes private records; pickup context now enforces temporary-caregiver service scope. The classroom roster projection also checks service classroom configuration and active child status. The same release deployed Functions/rules/Storage and passed non-sensitive HTTP smoke; authenticated role/App Check and physical acceptance remain open.

Current local evidence is 44 unit, 34 rules, 40 callable emulator, 42 preview browser/axe, and 8 live-emulator browser cases, plus typecheck, lint, production build, Functions packaging, and synthetic diagnostic-redaction tests. Normal-provider deployed role/App Check acceptance, bfcache/history/refresh shared-device coverage, physical adult identity, MFA/recovery, service/DST/late policy, broad lost-response recovery, restoration, and SR-22 operator/provider disposition remain open. Kiosk/printing work must not begin automatically; real family records and live operations remain prohibited.

## Security remediation release — 2026-12-08

The verified release is `9ba1003`, merged through PR #39, tagged `v0.9.7-security-remediation`, and deployed to App Hosting rollout `build-2026-12-08-002`. It extends `v0.9.6-security-hardening` (`6b86819`, rollout `build-2026-12-08-001`). Firebase rules/indexes, Storage rules, and all 40 Functions also deployed successfully to the existing synthetic staging project.

The authoritative register is [security-remediation-register.md](security-remediation-register.md). SR-22 is partially contained but remains open: the documented incident category is Firebase Auth/Identity Platform hash-configuration metadata; no sensitive values are reproduced, and no individual hashes/salts/tokens/OAuth/service-account keys were found in the controlled local inspection. The safe metadata inspector and synthetic staging credential-rotation command are present, but the authorized provider path still rejects the rotation request after the existing Identity Toolkit API was enabled. Operator/provider follow-up is required; no staging password or protected local manifest was changed by that attempt.

The release includes server-authorized classroom roster projections, removal of broad direct child-profile reads for classroom staff, session-boundary cleanup on auth/membership changes, idempotent scheduled service activation, service-date transfer eligibility, stable staff-checkout operation keys, safe Auth inspection/rotation tooling, and the copied-pass/backup-restore runbooks. Local verification passed 42 unit, 34 rules, 39 callable integration, and 42 desktop/mobile Playwright/axe tests, plus typecheck, lint, production build, Functions artifact/App Check boundary tests, and CI. Non-sensitive staging route smoke returned HTTP 200 for `/sign-in`, `/operations`, and `/families/changes`.

Exact next task: conduct the separate independent verification review against [security-remediation-register.md](security-remediation-register.md), beginning with SR-22 operator disposition and deployed role/projection checks. Keep SR-12, SR-13, SR-18, SR-19, SR-20, SR-22 and physical acceptance gates open unless actual evidence changes their status. No kiosk/printing work should begin automatically.

Focused evidence now complete on the working tree: 42 unit tests, 34 Firestore/Storage rules tests, 39 callable integration workflows, 42 desktop/mobile Playwright and axe checks, typecheck, lint, production build, Functions build/package, and the isolated Functions artifact/App Check boundary suite. The first parallel browser attempt was discarded as a `.next` build race; the sequential single-worker rerun passed 42/42.

## Independent security review — 2026-12-07

Read [security-review-v0.9.5.md](security-review-v0.9.5.md) before using older checkpoint claims. Reviewed application `86c0438` and documentation `8a84032`; remote main had no subsequent application change. The review records 3 Critical, 11 High, 4 Medium, 1 Low and 3 Informational findings. Eight new callable exploit regressions failed while all 28 original workflows passed. Focused fixes address household disclosure/revocation, service-scoped caregivers, unsafe manual release, stale family approval, closed/late attendance transitions, multi-child revocation, headcount review and invitation authority. Detailed status, coverage and release evidence are in the review.

Application hardening is merged at `6b86819` through [PR #38](https://github.com/hchenderson/GriggsKids/pull/38), tagged `v0.9.6-security-hardening`; all six PR checks and post-merge CI/Security passed. Ten findings are fully remediated, including all three demonstrated Critical findings. Verification passes 42 unit, 39 callable, 34 rules, 42 preview browser/axe and 8 live-emulator browser cases. All 39 existing Functions and Firestore Rules deployed; App Hosting rollout `build-2026-12-08-001` succeeded on the exact tagged commit. Public route smoke passed and a request without Auth/App Check was rejected; normal-provider authenticated acceptance remains open. See the review release checkpoint for exact evidence.

Continue with **Priority 1 authorization projections and operational lifecycle**, not kiosk/printing. Remaining blockers include roster/private-data projection drift, shared-device session boundaries, future-service activation and transfer policy, retry recovery, connected family/operations route guards, MFA, copied-pass adult identity, backup/restore, normal-provider App Check and physical acceptance. Credential-free manual release is intentionally unavailable; old staff invitations need reissue, and old headcounts need a fresh observation before review. Real ministry operation remains prohibited.


## Attendance reconciliation and service-closure checkpoint — 2026-12-07

This verified milestone is application commit `86c0438`, merged through PR #37 and tagged `v0.9.5-attendance-reconciliation-service-closure`. It extends `be37b30` with a server-authoritative live operations projection, revisioned ordinary classroom headcounts, administrative headcount reconciliation, stronger service-closure gates, and a specialized family-change review command/queue. New callable endpoints are `getOperationalSnapshot`, `recordClassroomHeadcount`, `reconcileClassroomHeadcount`, and `reviewFamilyChangeRequest`. Headcounts preserve attendance state and history; discrepancies remain open until an authorized administrator resolves them. Service closure refuses active supervision, pending attendance corrections, unresolved headcounts, and active emergency operations.

The new `/operations` route distinguishes expected, pre-checked-in/awaiting-arrival, physically present, pickup-requested, and checked-out counts from bounded backend projections. `/families/changes` reviews only supported low-risk contact/child-profile changes; guardian, custody, pickup, caregiver, medical, and sensitive changes fail closed into their specialized workflows. Parent Family context now shows submitted-change status.

Verification: 42 unit tests, 32 rules tests, 28 callable integration workflows, 42 desktop/mobile browser and axe tests, typecheck, lint, Functions build/package, production build, and all required PR checks pass. Firestore rules/indexes and Functions deployed successfully to the existing synthetic-only staging project. The App Hosting rollout from `86c0438` completed, the backend reports `reconciling: false`, and non-sensitive HTTPS smoke returned HTTP 200 for `/sign-in`, `/operations`, and `/families/changes`. Supported-browser App Check role acceptance, deployed role workflows, physical iPhone/tablet, QR/camera, printer, FCM, and complete physical child-release evidence remain open. The owner-reported staging digital pickup-pass success remains partial acceptance evidence only.

Recoverable next action: retain `npm run dev:local` for isolated synthetic local review. The next required activity is a separate security and operational review of Priority 1; do not begin that review or the kiosk/printing milestone in this checkpoint. Physical and supported-browser acceptance gates must remain explicitly separate from automated and HTTP smoke evidence.

## Family, guardian, caregiver, and child administration checkpoint — 2026-12-07

This verified milestone is application commit `be37b30`, merged through PR #36 and tagged `v0.9.4-family-guardian-child-administration`. It deployed as App Hosting rollout `build-2026-12-07-002`; Firestore rules/indexes and all existing/new Functions were also deployed to the existing staging project. `saveHousehold` and `saveChildProfile` persist revisioned household/child records and restricted child-private records through audited owner/administrator callables. `updateChildAccessGrant` keeps household membership, guardian relationship, record view, information updates, sensitive access, check-in, pickup, consent, and emergency permissions separate. `createTemporaryCaregiver` and `revokeTemporaryCaregiver` issue narrowly scoped, time-limited grants and increment the existing pickup permission version on revocation. Pickup issuance, verification, replacement, and final release therefore continue to re-evaluate the current grant rather than trusting a prior credential.

The live `/families` directory now uses a bounded Firestore query, searchable authorized records, household creation, child-profile creation, explicit guardian assignment, and 24-hour pickup-only caregiver authorization. `/family` is a server-computed parent view that returns only active child grants with `recordViewAllowed`; sensitive records are returned only when `sensitiveInfoAllowed` is explicitly granted. Parent changes are submitted as audited review requests, not direct profile writes. Direct Firestore writes remain denied, and new family-change/caregiver records are rules-protected.

Verification for this checkpoint: 42 unit tests, 31 Firestore/Storage rules tests, 26 callable integration workflows, 42 desktop/mobile browser and axe checks, lint, typecheck, Functions build/package, and production Next build pass. The added callable workflow covers unauthorized household mutation, cross-household isolation, explicit sensitive access, caregiver creation/revocation, and parent change-request submission. This is synthetic emulator and browser evidence; staging role/App Check acceptance, physical release, camera/QR, tablet, printer, FCM, and complete physical rehearsal remain open. The owner-reported staging digital pickup-pass display remains partial physical acceptance evidence only.

Recoverable next action: deploy this family administration slice only after the focused PR checks pass, then continue with attendance reconciliation, headcounts, service closure, and remaining Priority 1 service-policy gaps. Do not claim full family acceptance until a supported staging browser and the physical operational rehearsal are completed.

## Organization settings and staff administration checkpoint — 2026-12-06

This verified checkpoint is application commit `c2a24c7` on `main`, merged through PR #35 and tagged `v0.9.3-organization-administration`. It deployed successfully as App Hosting rollout `build-2026-12-07-001` to the existing staging backend. It adds authoritative organization settings and feature controls through `saveOrganizationSettings`, with server-side validation, mandatory safeguarding-feature protection, audit history, and live `/settings` persistence. The same screen provides a searchable staff directory, effective role/permission summaries, classroom-scoped assignments, optimistic permission-version checks, protected-owner and last-owner safeguards, and secure single-use staff invitations whose raw token is returned only once and whose recipient email is checked at acceptance.

Classroom age eligibility is now enforced at the physical-arrival transition using the child date of birth and the service start date; grade, service availability, active-room, and capacity checks remain transactional. Organization feature flags drive navigation/route guards and are enforced in service, classroom, attendance, pickup, emergency, correction, and parent-registration callables. Legacy organizations without `featureFlagsConfigured` retain the prior enabled behavior until an administrator saves settings; this compatibility rule is documented and does not bypass authorization.

Verification: 42 unit tests, 31 Firestore/Storage security-rule tests, 25 callable integration workflows, 42 desktop/mobile browser and axe tests, typecheck, lint, Functions build/package, production build, and all six PR checks pass. Staging HTTPS smoke returned `/sign-in` and `/settings` HTTP 200 with the staging marker and Organization settings content. The first browser attempt was an environment startup race with `ERR_CONNECTION_REFUSED`; rerunning with the development server listening passed 42/42. Normal App Check role acceptance, physical release/camera/tablet/printer/FCM evidence remain open. The owner-reported staging digital pickup-pass display remains partial acceptance evidence only.

Recoverable next action: begin the family, guardian, temporary-caregiver, and child-profile administration milestone. Keep this release as the authoritative checkpoint; do not reopen the merged feature branch for unrelated work.

## Classroom administration and capacity checkpoint — 2026-12-06

This verified checkpoint is application commit `f330613` on `main`, merged through PR #34 and tagged `v0.9.2-classroom-administration`. It deployed successfully as App Hosting rollout `build-2026-12-06-006` to the existing staging backend. The `/classrooms` route now provides owner/administrator classroom create/edit operations through the audited `saveClassroom` callable, including status, location, age range, grade eligibility, capacity, minimum staffing, assigned staff, service availability, and recommendation metadata. Existing classroom settings are preserved when editing.

Physical-arrival attendance now rechecks classroom status, grade eligibility, and current occupancy transactionally. The concurrent final-seat integration test permits exactly one successful claim. Classroom writes remain organization-scoped, permission-checked, idempotent, and audit-logged; no direct client writes or safeguarding controls were weakened.

Verification: typecheck, lint, production build, 24 callable integration workflows, 42 desktop/mobile browser and axe tests, and all six PR checks pass. Deployed HTTPS smoke returned `/sign-in` HTTP 200 with the staging marker and `/classrooms` content includes the live classroom administration route. This is not supported-browser role/App Check or physical-device evidence.

Remaining Priority 1 software gaps: organization settings/roles, family/guardian/caregiver administration, child profile editing, complete attendance reconciliation/headcount/service-closure interface, and remaining service/classroom policy enforcement beyond the implemented slice. Exact next task: implement the organization administration vertical slice, beginning with authoritative organization settings and staff-role management. Physical release, camera/QR, tablet, printer, FCM, and normal App Check acceptance gates remain open.

## Service administration and local emulator coordination checkpoint — 2026-12-06

This verified checkpoint is application commit `6bf653e` on `main`, merged through PR #33 and tagged `v0.9.1-service-administration`, extending `d2a9e5f` / `v0.9.0-live-checkin-acceptance`. It deployed successfully as App Hosting rollout `build-2026-12-06-005`. The unrelated 9099 listener was identified as a Node/Firebase emulator from `/Users/carterhenderson/Documents/app/project`, scoped by `.firebaserc` to `ledgerly-pro`; it was not terminated. `npm run dev:local` now selects the next available port for Auth, Firestore, Functions, and Storage, writes the mapping to ignored `.local-emulator-ports.local`, generates a temporary repository-root Firebase config, and passes the same endpoints to the Firebase client, Functions, Admin SDK, and CLI. The startup path remains demo-project-only and seeds the bounded 172-document local fixture with eight synthetic accounts.

The live `/calendar` route is now a service administration slice for owners/administrators. `saveServiceDefinition` validates time zone, recurrence, exception dates, active classrooms, windows and late-arrival policy; it generates deterministic immutable future instances, preserves existing instances when definitions change, records audit history, and is idempotent. `cancelServiceInstance` and `closeServiceInstance` refuse action while active attendance or pending corrections remain. `transitionAttendance` now enforces configured pre-check-in, on-site, and pickup windows when the service snapshot supplies them. No direct Firestore writes or authorization controls were weakened.

Verification: typecheck, lint, 42 unit tests, Functions build/package, production Next build, 24 callable integration workflows, and the full 42-test desktop/mobile browser/axe suite pass. The first focused callable run exposed a transaction read-after-write defect and an exception-horizon expectation; both were corrected. Local connected startup reached all 22 callable definitions, Next `GET /calendar` returned 200, and a temporary 9099 listener produced the expected fallback to Auth 9100 with synchronized client/server endpoints. Deployed smoke returned `/sign-in` HTTP 200 with `data-environment="staging"`; `/calendar` includes the Services route. This is HTTPS/build smoke only, not supported-browser role/App Check or physical acceptance.

This service slice is superseded as the latest application checkpoint by the classroom administration release above.

## Live check-in and acceptance checkpoint — 2026-12-06

This working checkpoint extends the verified local-parity source at `1cae870` / application commit `6d9edc4`. It merged as `d2a9e5f` in PR #32, tagged `v0.9.0-live-checkin-acceptance`, and deployed successfully as App Hosting rollout `build-2026-12-06-004`. The connected `/check-in` route is now enabled and uses the existing authoritative Firestore service/classroom/attendance listeners plus the transactional `transitionAttendance` callable. It distinguishes pre-check-in, on-site check-in, pending physical handoff, physical arrival, pickup request, and completed/ignored states; it never writes attendance directly. The shell now filters operational navigation by signed-in membership permissions as a usability aid; Firebase Rules and callable authorization remain authoritative.

`npm run reset:local -- --confirm` is an explicit, demo-project-only reset that clears local Auth/Firestore/Storage emulator data and reseeds the bounded 172-document fixture. The confirmation flag is mandatory, staging has no equivalent reset, and the local credential manifest remains ignored/0600. `docs/acceptance-testing.md` contains role procedures, the Sunday synthetic rehearsal, evidence classification, and supported-browser App Check instructions. The owner's reported successful digital pickup-pass display on staging is recorded as partial physical acceptance only; complete physical release is still open.

Verification for this source: typecheck, lint, 42 unit tests, production Next build, and isolated Functions artifact build pass. The rules emulator retry was stopped while Firebase attempted to download its pinned binary under the current environment; the previously passing 31-rule suite remains the last verified rules evidence and no rules changed. The connected local stack could not be restarted because an unrelated process from `/Users/carterhenderson/Documents/app/project` holds port 9099; do not terminate it. No staging data or production resource changed.

Current unfinished work: supported non-headless deployed role/App Check acceptance; live attendance/reconciliation evidence in staging; organization/family/child/service/classroom administration commands and UIs; kiosk/printing and physical release gates. Exact next implementation task after this checkpoint: add the smallest authoritative administration vertical slice beginning with service-instance configuration/windows and its server-side enforcement, then verify it against the live check-in queue.

## Local development parity checkpoint — 2026-12-06

The local mismatch was configuration/runtime state, not an alternate application source. The clean `main` checkout was at `bd693c4`, while the existing App Hosting rollout still serves application commit `2d5c058`; the only source difference before this checkpoint was the later documentation commit. No local Next.js or emulator process was running during inspection, and the default `npm run dev` intentionally starts the unconfigured synthetic preview. That preview explains the different interface and disabled sign-in controls seen through Antigravity.

This checkpoint adds `npm run dev:local`, which builds the current Functions artifact, starts only local Auth/Firestore/Functions/Storage emulators under demo project `demo-griggs-kids-local`, seeds the remapped organization `synthetic-griggs-local` with 172 synthetic documents and eight role accounts, and starts the same Next.js components used by staging. The client-side guard rejects emulator mode for non-`demo-` projects and for staging/production. Local account passwords are generated into ignored `.local-emulator-access.local` with mode `0600`; no password or token is printed or committed. The global indicator now distinguishes Local Development, Staging, Production, Test, and Preview. The existing live classroom roster route is exposed in connected mode so teacher, volunteer, and administrator local interfaces can be exercised.

Local browser verification: all eight role accounts reached the expected route (seven active memberships to `/dashboard`, pending to `/onboarding`); owner sign-out followed by parent sign-in switched sessions; parent pickup context reached the local Functions emulator; teacher, volunteer, and administrator classroom pages loaded live Firestore rosters. Local and staging projects, organizations, Auth, databases, Functions, Storage, and App Check modes remain isolated. The physical user acceptance evidence is limited to the owner-reported successful digital pickup-pass display on Firebase-hosted staging; complete pickup and physical release remain unverified. Camera, iPhone, printer, FCM delivery, and physical release are not claimed.

Verified local regression for this checkpoint: 42 unit tests, 31 Firestore/Storage rules tests, 23 callable integration workflows, 42 desktop/mobile browser and axe checks, typecheck, lint, Functions build, and production build. The local emulator smoke used synthetic records only. The next task is to use `npm run dev:local` in Antigravity for representative role review and then continue the outstanding live attendance/release verification gates.

Release checkpoint: PR #31 merged by squash as `6d9edc4` after all six required checks passed. The exact commit is deployed to the existing App Hosting staging backend as rollout `build-2026-12-06-003`; non-sensitive HTTPS smoke confirms the staging environment marker on `/sign-in` and `/classrooms`. The repository remains private and `main` is the recoverable checkpoint. No Functions, rules, database, bucket, account, secret, or production resource was changed by this local-parity release.

## Live attendance integration checkpoint — 2026-12-06

PR #30 merged by squash as `2d5c058` and deployed to the existing App Hosting backend as rollout `build-2026-12-06-002`; the existing Functions deployment was then updated successfully. The milestone adds live classroom roster listeners, parent pre-check-in through the existing transactional attendance callable, classroom transfer command wiring, and a staff checkout panel with QR-camera progressive enhancement, manual full-credential fallback, verification states, administrative exception controls, and final release revalidation. The sign-in form now uses an explicit POST fallback so delayed hydration cannot place credentials in the URL.

The deployed authentication investigation is complete enough to isolate the prior smoke failure: current staging HTML and all referenced JavaScript chunks load successfully; a synthetic invalid-login browser test stays on `/sign-in` and shows the generic error without a query string; the real synthetic parent authenticates but the headless browser receives `App attestation failed` from the reCAPTCHA Enterprise exchange, so Firestore membership reads are denied by App Check and the app safely routes to `/onboarding`. This is a headless browser/App Check verification blocker, not evidence that Email/Password is disabled. Existing provider configuration and registered web-app identifiers match the deployed values. No App Check enforcement was weakened.

Current test evidence for this work: typecheck, lint, 41 unit tests, production build, 31 rules tests, 23 callable workflows including the added simultaneous pre-check-in/arrival test, and the full 42-test desktop/mobile browser/axe suite pass. PR #30 quality, security-rules, callable-integration, browser, live-browser, and source-and-secret-scan checks all passed. Deployed smoke confirms the POST form and invalid-login handling; all eight synthetic accounts return Auth HTTP 200 but headless App Check prevents membership reads. Emulator tests remain synthetic; camera, iPhone, FCM, printer, and physical handoff verification are not claimed.

## Current staging checkpoint — 2026-12-06

Current-source verification on `main` at merged commit `3e6f956`: 41 unit checks (including ten staging-fixture/operator safeguards), lint, strict types, Functions build, production Next.js build, 31 rules tests, 22 callable workflows, and the full six-gate PR suite pass. The isolated Functions artifact reports zero production vulnerabilities and verifies all 19 endpoints plus 18 callable attestation checks. Older entries below are milestone history, not current blockers.

The recovered operator correction is merged as PR #27. It adds an in-memory, exact-project OAuth operator for the `(default)` Firestore database, removes the prior ambient-credential/short-form service-account path, and adds fail-closed tests. Synthetic provisioning is complete in staging: 172 bounded documents and eight role accounts were created with no external messages. The private credential manifest remains local at `staging-access.local` with mode `0600`; no credential values belong in chat, screenshots or commits.

The first automated role smoke attempt fell back to a query-string form and did not authenticate; the affected synthetic credential was rotated immediately. No role workflow is claimed from that attempt.

Latest deployment evidence: all six deployed sign-in viewport checks (375/390/430/768/1024/1440) return 200 and zero axe violations, show the staging warning, and have updated screenshots in `docs/screenshots/staging-v0.8.1/`. Unauthenticated pickup is denied, unfinished check-in remains blocked, and the only shell-cache entries are `/offline` and `/icon.svg`. Genuine reCAPTCHA Enterprise → App Check exchange returned 200; this establishes provider-token acquisition, not callable consumption or physical-device verification.

The corrected Functions deployment is active: all 19 endpoints are deployed in `us-central1`; non-pickup endpoints use `griggs-functions@griggskids-abe36.iam.gserviceaccount.com`, pickup credential endpoints use `griggs-pickup@griggskids-abe36.iam.gserviceaccount.com`, and only those three bind Secret Manager version 1. No permission broadening or secret disclosure occurred.

Hosting rollout `build-2026-12-05-001` succeeded for `7ea6caa`, release `v0.8.1-deployment-hardening`; post-merge CI `47520270267` and Security `47520270219` passed. Backend runtime target is now Node 24, manual rollout policy preserved. Application Firestore rules/indexes and Storage rules deployed from that verified commit to `(default)` / the existing bucket. Named `default` is untouched. Deployed browser retest passed as described above.

At the earlier PR #25 checkpoint, the first Functions deployment stopped on the account-address issue described above. That issue is now corrected and verified. See [account procedure](staging-accounts.md); the fixture still does not pretend recurrence generation, external delivery or an operational check-in UI is complete.

PR #24 passed all six checks and merged as `7ea6caae596083bbffa5172c45ed34106979e68d`; its follow-up pins business/pickup identities and tests every endpoint's secret bindings. Both cloud identities now exist with only `(default)`-conditioned database access and App Check verification. Pickup pepper version 1 was generated directly in Secret Manager with a pickup-only accessor grant; no values exposed or local credential files created.

Restricted-runtime local verification: lint, strict types, 31 unit tests, 22 callable emulator tests, Functions build, isolated production install/audit and all 19 identity/secret/scaling assertions plus 54 attestation cases pass. Full remote regression remains the PR merge gate.

Owner-approved database correction completed: created Standard/Native `(default)` in `nam5` at 2026-12-05 12:27 UTC, with deletion protection. The original named `default` remains untouched. At that checkpoint `(default)` had the inspected deny-all baseline and no records; it now contains only the bounded synthetic staging fixture after verified rules/indexes deployment. API reports `freeTier: false`, so do not apply free database allowances to this additional database.

Release follow-up: PR #21 passed all six PR checks and merged as `d9f3a57`. Its post-merge quality gate then failed on newly reported dependency advisories; **no tag or rollout was made for that commit**. Corrective branch `fix/release-dependency-audit` removes the affected WebSocket/matcher versions and aligns all source/CI/runtime targets to Node 24.12+ in major 24, required by the existing Firebase SDK. Strict engine validation replaces the previous unsupported Node 22 install. Root/runtime audits are clean; full Node 24 regression/CI and the subsequent exact-commit rollout remain required. Existing staging below is unchanged until that rollout succeeds.

Corrective-source local verification passed on Node 24.18.0: strict clean install; lint/typecheck; 31 unit, 31 rules, 22 callable, 42 preview browser/axe and six production-build live-emulator browser tests; Functions/Next.js builds; isolated runtime install with no test/map/secret files, all 19 endpoint policies and 54 attestation cases; zero root/runtime audit findings. The first rules attempt timed out during emulator setup under concurrent local work; isolated full rerun passed unchanged assertions/timeouts. PR #27 then passed all six remote gates and merged as `3e6f956`. This is not physical-device evidence.

The verified staging foundation is accessible at **https://griggskids--griggskids-abe36.us-east4.hosted.app**. HTTPS `/sign-in` returns 200; the backend is active on Node 24 and synthetic staging accounts/records are provisioned. Visible staging warning, live Auth invalid-login rejection, unfinished check-in guard and the two-item nonsensitive service-worker cache were verified in deployed Chromium. Role-specific sign-in and end-to-end staging workflows remain to be verified. Do not enter real family information.

- `griggskids-abe36`: Blaze billing verified active. No new project created.
- Backend `griggskids`, `us-east4`, connected to private `hchenderson/GriggsKids`, root `/`, branch `main`. The current backend is active on Node 24 at the staging URL; the prior foundation rollout `build-2026-12-04-001` served **`9144a023bc949357b79aa46ed9bab53faf886a98`**, tagged **`v0.8.0-staging-foundation`**.
- Automatic rollouts disabled; runtime is Node 24; backend environment is `staging`. Future rollouts must name a verified commit after CI.
- Firestore now has both **`default`** and approved **`(default)`**, location `nam5`. The application and Storage authorization use `(default)`; the original named database is preserved. Application rules/indexes and Storage rules are deployed to the existing resources. Synthetic records/accounts are provisioned only in `synthetic-griggs-staging`.
- Existing bucket `griggskids-abe36.firebasestorage.app`, `us-east1`; locations preserved.
- Email/password and Google Auth enabled; App Hosting domain added. Actual sign-in/recovery delivery not yet verified.
- App Check/reCAPTCHA APIs were disabled and no site key existed. Enabled required APIs and connected a domain-restricted Enterprise score key, one-hour TTL, risk threshold 0.5. Valid-token/enforcement smoke tests pending; no debug credentials deployed.
- Existing project-scoped budget changed from $1 to authorized **$20/month**, alerts at current 25/50/75/100% and forecasted 100%. Recipients preserved; alerts do not cap charges.
- Supplied public VAPID key included in staging client configuration; project association and real FCM delivery remain unverified. No external notifications sent.
- Environment isolation validation, staging banner, unavailable-module guard and permitted security scanning replacement are deployed. Hosting max 3, minimum 0, concurrency 40, 1 CPU, 512 MiB. Current named Firestore and Storage rules were inspected and are deny-all, not test-mode public access.
- CodeQL license review corrects the historical claim below: artifact-only output does not authorize private-source analysis without a qualifying license. Replacement uses Gitleaks MIT and Semgrep CE LGPL with repository-authored rules. See [public release audit](public-release-audit.md).

Next: perform the role-specific organization/navigation and full synthetic attendance workflow from a supported non-headless browser or iPhone where the configured App Check provider can issue a valid attestation. No production, printer, FCM, or complete physical handoff verification is claimed.

### Next verified-source milestone in progress

Local verification: lint, strict TypeScript, 31 unit tests, 22 callable workflows, 31 rules tests, 42 preview browser/axe checks, six production-build live-emulator browser checks, isolated production install/audit and all 19 endpoint policies / 18 attestation boundaries pass. Functions and production Next.js builds pass; root/runtime audits report zero vulnerabilities. The first dev-browser attempt was disrupted by source hot reload; the entire frozen-source rerun passed, with no assertion disabled. Gitleaks staged scan and six Semgrep rules across 80 JS/TS files found zero findings. CI/release checks remain the merge gate.

Hosting IAM narrowed by removing unnecessary Admin SDK administrator access from the hosting compute identity; build/runtime/repository-read roles preserved. Existing default Compute/App Engine Editor grants are not suitable for business Functions; dedicated runtime identity and secret/IAM verification remain required. No cloud Functions or synthetic records deployed in this follow-up yet.

`feat/functions-deployment-artifact` packages compiled Functions and the local domain dependency into `deployment/functions`, with an independent runtime lockfile and clean-install test. The test exposed and fixes ESM initialization order so zero minimum / three maximum instances, concurrency 40, 512 MiB and 60-second timeout actually appear on endpoints (expiry worker maximum one). All 18 callables now explicitly reject already-consumed App Check attestations before any business operation; client commands request limited-use tokens. This is not yet a cloud Functions deployment. Runtime IAM must include the App Check token verifier role plus scoped Firestore access and only required secret access.

Deployed screenshots at `docs/screenshots/staging-v0.8.0/` cover 375/768/1440px. Axe found sign-in separator contrast and staging-banner landmark defects; fixes and sign-in regression coverage are part of this next milestone, not the current deployed version. App Check positive attestation, provider sign-in, recovery, role flows and push are not verified by an invalid-login check.

Review access: URL is available for visual inspection only until configured accounts are provisioned. On iPhone use Safari → Share → Add to Home Screen → open installed app. Notification enrollment is not implemented at this checkpoint. See [staging acceptance](staging-acceptance.md).

## Historical Phase II evidence

Last updated: 2026-12-03. This handoff covers pickup-release hardening merged through PR #18. It is not a production-readiness declaration. Subsequent documentation-only commits do not change the application release identity below.

## Repository

| Item | Current state |
| --- | --- |
| GitHub | `https://github.com/hchenderson/GriggsKids` |
| Ownership / visibility | `hchenderson/GriggsKids`, private, current operator has administrator access |
| Default branch | `main` |
| Verified baseline | `7dd9801fae6f150f0977f2f0dfe2f1cb29a492b9` |
| Baseline release | `v0.1.0-foundation` |
| Application branch | `main` |
| Application milestone commit | `ad72b547c75b6170c9c207cf5323ee4b493f966c` |
| Previous release | `v0.6.0-emergency-operations` |
| Release tag | `v0.7.0-pickup-release-hardening`; resolve its application commit with `git rev-parse v0.7.0-pickup-release-hardening^{commit}` |
| Pull requests | [#10](https://github.com/hchenderson/GriggsKids/pull/10) through [#18](https://github.com/hchenderson/GriggsKids/pull/18) are merged |
| Hardening review | [PR #18](https://github.com/hchenderson/GriggsKids/pull/18) merged only after all six final-head checks passed; its final-head CodeQL artifact contained 0 results |
| Branch enforcement | GitHub returned HTTP 403: private-repository rules require a paid plan; procedural PR gates are in use |
| CodeQL | Historical runs succeeded technically; later license review found ordinary private Free-plan use is not authorized. See current checkpoint. |

Do not merge a milestone until quality, security-rules, callable-integration, browser, live-browser and the permitted source-and-secret security scan pass. Dependabot pull requests need independent compatibility/full-suite review.

## Application milestone

Implemented in this application milestone:

- Final checkout transaction revalidates the credential, current guardian membership, explicit effective/unexpired grant, permission versions and child status; a replaced pass or revoked guardian cannot reuse an earlier scan.
- Verification binds actual assigned room, physical attendance, staff identity/version and attendance revision. Room changes require a dedicated transfer; attendance retries bind actor and full release evidence.
- Organization-bound structured secret derivation, fixed per-guardian overlap lock, no implicit admin guardianship, and staff replacement that preserves the original guardian.
- Genuine Firebase sign-out, full-navigation state disposal, pickup session/service/offline/expiry clearing, and rejection of stale responses after revocation.
- A production-build browser harness against local Auth/Firestore/Functions emulators with forced demo-only configuration, real callable mutations and a dedicated CI gate.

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
- Parent-assistance creation limited to an open service, a physically present child and the caller's assigned classroom, with active authorized guardian resolution inside the transaction.
- Dedicated assistance permissions, assigned-room teacher/volunteer roster reads, and continued denial of volunteer access to restricted medical records.
- Neutral operational inbox payloads that exclude child name, category, details and classroom; revoked members immediately lose operational inbox access.
- Revision- and idempotency-protected guardian acknowledgment, staff escalation and staff resolution with inbox status updates and organization audit evidence.
- Live-config-aware staff/guardian assistance center, direct classroom navigation, production-build mobile/desktop screenshots and axe coverage; synthetic mutations remain disabled.
- Assigned-room incident submission with authoritative physical-attendance evidence for child-specific reports and a classroom-only safety-event path.
- Restricted administrator-only incident content, one-time review initiation, optimistic revisions, retry-safe operations, append-only amendments and direct-write denial.
- Category-driven guardian-notification requirements, current active-recipient resolution, neutral inbox payloads, explicit no-recipient state and resolution gates.
- Live-config-aware incident reporter/reviewer interface with synthetic-disabled controls; direct incident evidence uploads are closed until inspected ingestion exists.
- Emergency activation over an open service that snapshots only `present` and `pickup_requested` children, excludes pre-check-ins, and records expected assigned staff separately.
- Assigned-room child/staff reconciliation, independent numerical headcounts, optimistic revisions, idempotency records, direct-write denial and organization audit history.
- Resolution blocked until every snapshotted person is reconciled; use of paper/offline records requires a different active organization administrator to complete review.
- Live-config-aware emergency center with physical-attendance/stale-data warnings, disabled synthetic mutations, mobile/desktop production screenshots, and an explicit statement that parent broadcast is not yet implemented or simulated.
- Parent-scoped pickup context that resolves only current explicit pickup grants and authoritative attendance states without allowing client directory enumeration.
- Retry-safe credential issuance with atomic overlap prevention, typed operation records, audit evidence and a secure pepper-derived opaque secret that is never persisted in plaintext.
- Genuine QR pickup-pass interface with service context, partial-sibling selection, explicit short-code limitations and disabled synthetic mutations.
- Concurrent lost-pass replacement verification proving exactly one winner, safe retry, old-token replay denial and independent release of both siblings.

The authoritative completion matrix is [`requirements-traceability.md`](requirements-traceability.md); module summaries are in [`module-status.md`](module-status.md). Major unfinished modules include live attendance UI integration, kiosk/device identity, emergency notification delivery/large-snapshot partitioning, inspected incident attachments, volunteer scheduling, community mutation/media processing, general communications delivery, events, curriculum, forms, authoritative reporting, branding administration, Planning Center migration, printing agent and system health.

## Verification evidence

| Check | Result |
| --- | --- |
| Formatting/diff integrity | `git diff --check` passed |
| ESLint | Passed with zero warnings |
| Strict TypeScript | Passed |
| Unit tests | 25 passed |
| Callable integration | 22 synthetic workflows passed against Auth, Functions and Firestore emulators, including 11 post-scan authorization changes |
| Firebase Functions build | Passed |
| Production Next.js build | Passed; 23 static routes generated |
| Firestore rules | 24 passed, including server-only credential/lock/verification boundaries and authorized read-only release evidence |
| Storage rules | 7 passed, including future/expired/revoked guardian photo grants |
| Browser/accessibility | 40 preview tests plus 4 production-build live-emulator tests passed across desktop and iPhone-sized Chromium; axe reported no violations in the tested flows |
| Dependency audit | 0 known vulnerabilities at `high` threshold and above; npm reported 0 total |
| GitHub CI | Final PR-head run [47065105089](https://github.com/hchenderson/GriggsKids/actions/runs/47065105089) and post-merge run [47206412432](https://github.com/hchenderson/GriggsKids/actions/runs/47206412432) passed quality, security-rules, callable-integration, browser and live-browser on Node 22 |
| CodeQL | Final PR-head run [47065105001](https://github.com/hchenderson/GriggsKids/actions/runs/47065105001) and post-merge run [47206412134](https://github.com/hchenderson/GriggsKids/actions/runs/47206412134) passed; both downloaded SARIF artifacts contained 0 results |
| Secret/source scan | No matching private key, GitHub token, Firebase Admin key or deployable pickup pepper found; the harness contains only its explicitly labeled synthetic emulator value |
| Safari / physical devices | Not performed |

Responsive synthetic-data screenshots and review evidence are in [`ui-ux-review.md`](ui-ux-review.md). The structured security analysis and unresolved launch risks are in [`threat-model.md`](threat-model.md).

The documentation follow-up refreshes [cost estimates](cost-estimates.md) with explicit pre-allowance arithmetic, a high-engagement stress case, current official prices and unconfigured cost controls. It adds five [Sunday rehearsal checklists](sunday-operations.md) and a [Planning Center transition guide](planning-center-transition.md). Neither guide authorizes real-data imports, live child operations, billing changes or production activation. The application tag remains at the tested PR #18 commit; subsequent documentation commits run the same CI gates without moving that tag.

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

- The parent pass now has real-emulator frontend/backend evidence, but the staff scanner, live checkout confirmation, printed credentials and receiving-adult verification UI remain unfinished. Do not use a backend-only release command as a production release station.
- Legacy test passes lacking version evidence fail closed; replace and rescan instead of backfilling authority.

- Extend callable coverage to two-client check-in; pickup issuance, replacement, replay, rate threshold and partial-sibling release now pass locally but still require staging/physical-device verification.
- Build incident attachment inspection, audit, retention/legal-hold controls and a restricted viewer before enabling evidence uploads.
- Exercise parent assistance against staging roles and devices; define automatic escalation/no-recipient policy and verify actual neutral FCM/email delivery before claiming external notification delivery.
- Implement genuine emergency parent notification fan-out/delivery tracking, a partitioned snapshot path above 440 subjects, and staging reconnect/failure verification before operational use.
- Complete every remaining item in [`development-checklist.md`](development-checklist.md), preserving the status classifications in the traceability matrix.
- Continue inspecting artifact-only CodeQL SARIF on every milestone; PR #12's final artifact contained zero results after its file-race finding was corrected.
- Review the outstanding Dependabot Actions upgrades against official compatibility guidance: the current green workflows emit Node 20 action-runtime/setup-java v4 deprecation warnings. No dependency upgrade or test bypass was included in this release.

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

Griggs Kids is **not production-ready**. The current branch materially improves safeguarding, authorization, assistance operations, accessibility, traceability and callable verification, but critical live workflows, the remaining concurrency matrix, staging infrastructure, external notification delivery, physical-device/hardware evidence and church policy approvals remain incomplete.

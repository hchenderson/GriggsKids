# Phase II development checklist

## Deployment follow-up — 2026-12-04

- [x] `v0.8.1-deployment-hardening` hosting rollout succeeded after PR24/merged CI; application rules/indexes deployed.
- [x] PR25 restricted-runtime head and merged CI passed; first cloud Functions deployment started.
- [x] Build exact-project, create-only synthetic provisioning and private 0600 credential procedure; seven fixture safety tests pass, including disabled-account preservation and unknown-user rejection.
- [ ] Verify provisioning CI, apply synthetic fixture, perform role/browser/backend smoke tests and update access instructions.

- [x] PR #24 merged as `7ea6caa` after six checks; record post-merge CI before rollout.
- [x] Provision separate keyless business/pickup identities, database-conditioned IAM and directly generated pickup pepper; assert endpoint identity and secret boundaries.
- [ ] Merge runtime-identity source after CI; deploy backend and verify actual IAM/App Check behavior.

- [x] Merge PR #21 after six passing checks, then stop release when merged-commit audit reports new advisories.
- [x] Patch WebSocket/matcher lock entries; establish Node 24.12+ engine requirements and strict install validation.
- [ ] Complete final Node 24 regression, corrective PR/merged CI, verified tag and manual `nodejs24` hosting rollout; repeat deployed accessibility smoke test.

- [x] Merge PR #20 after six passing checks; verify merged CI/Security; tag `v0.8.0-staging-foundation` at `9144a02`.
- [x] Manual rollout `build-2026-12-04-001`; verify banner, invalid-login rejection, disabled check-in controls and nonsensitive cache.
- [x] Inspect cloud rules: named database and bucket deny all; no open test mode.
- [x] Prepare isolated Functions upload/runtime lockfile; clean-install outside workspace; verify all 19 endpoints and effective scaling policy.
- [x] Reject consumed App Check attestations in all 18 callables; request limited-use client attestations; test missing/invalid/replayed cases.
- [ ] Merge/release follow-up after full regression and CI; redeploy accessibility/client changes and repeat smoke test.
- [x] Owner approved; created `(default)` in existing project/nam5 with deletion protection and deny-all baseline, preserving empty named `default` (2026-12-05). Additional database reports `freeTier: false`.
- [ ] Restricted IAM/pepper/rules/indexes/Functions, synthetic accounts and end-to-end verification.
- [ ] Genuine FCM FID registration/delivery with one service worker; supplied public VAPID association remains unverified.

## Phase III checkpoint — 2026-12-04

- [x] Reinspect clean main `89fc33c`, preserve release and private repository.
- [x] Verify active Blaze, existing backend/web app/providers/database/bucket and empty Auth/database inventory.
- [x] Configure Node 22, staging environment, manual verified-commit rollouts and Auth domain.
- [x] Enable missing App Check/reCAPTCHA supporting APIs and connect domain-restricted Enterprise provider.
- [x] Update existing project budget to $20 with 25/50/75/100% and forecast alerts; no shutdown.
- [x] Restrict public browser API key to staging origins/required client APIs.
- [x] Resolve named `default` versus required `(default)` database with explicit owner approval; preserve existing database.
- [ ] Merge/deploy verified staging configuration; create Secret Manager pepper and least-privilege runtime identity, deploy rules/indexes/functions, seed synthetic roles and verify remotely.
- [ ] Verify VAPID project association and implement FCM FID registration/delivery using installed SDK APIs and one PWA worker.
- [ ] Finish public-release audit including remote logs/artifacts/PRs and licensing/asset decisions; remain private.

Historical billing-authorization blockers below are superseded: authorization received and Blaze verified. No production approval is implied.

Update this file at every verified milestone. A checked item means the stated evidence exists; it does not broaden the production-readiness claim in `requirements-traceability.md`.

## Repository and baseline

- [x] Verify clean baseline at `7dd9801`.
- [x] Run baseline lint, strict typecheck, unit tests, Functions build, production build, Firestore rules, Playwright and dependency audit.
- [x] Confirm tracked source has no detected credential or child-data fixture.
- [x] Create private `hchenderson/GriggsKids`, configure `origin`, push `main`.
- [x] Create and push `v0.1.0-foundation`.
- [x] Enable CI, CodeQL and Dependabot workflows.
- [x] Record GitHub private branch-rule limitation (GitHub Pro required; repository must remain private).
- [x] Verify pull requests #10–#18 and each post-merge main run; the latest downloaded CodeQL SARIF contained 0 results. Dependabot pull requests remain independent and unmerged.
- [x] Create and push verified milestone tags through `v0.7.0-pickup-release-hardening`.
- [ ] Review Dependabot Actions upgrades and resolve runtime/setup-java deprecations through the full existing CI gate.

## Infrastructure

- [x] Inventory Firebase CLI, gcloud CLI, authenticated account and accessible projects without modifying unrelated projects.
- [x] Identify `griggskids-abe36` as the existing Griggs Kids candidate and confirm owner access.
- [x] Confirm App Hosting is blocked until explicit Blaze/billing authorization.
- [ ] Receive explicit billing authorization.
- [ ] Confirm environment project naming and provision isolated staging/production.
- [ ] Enable/configure Auth, Firestore, Storage, Functions v2, App Check, FCM, Scheduler, Secret Manager, Monitoring and budgets in staging.
- [ ] Deploy rules/indexes/functions/App Hosting to staging.
- [ ] Seed synthetic demonstration organization and complete deployed smoke test.
- [ ] Keep production disabled until all launch gates pass.

## Priority 1 — safeguarding and live operations

- [x] Model independent guardianship/view/check-in/pickup/consent/emergency grants with expiry.
- [x] Implement transactional registration approval/rejection without household enumeration or self-review.
- [x] Require receiving-adult and verification method on every checkout.
- [x] Recheck pickup restrictions during issue, verification, replacement and final checkout.
- [x] Implement idempotent lost-credential replacement that revokes the old credential.
- [x] Implement retry-safe non-overlapping pickup-pass issuance, parent-scoped context, partial-sibling QR passes, rate-threshold denial and concurrent replacement/replay integration coverage.
- [x] Revalidate current credential and versioned guardian authority at final checkout; bind staff, actual room, attendance revision and idempotent release evidence; preserve guardian identity on staff replacement.
- [x] Clear parent pickup state at session/service/connectivity boundaries and wire genuine Firebase sign-out.
- [x] Verify pickup-release-hardening implementation `72c8721` through all local gates, new production-build live-emulator browser workflows, PR CI `47064384172` and zero-result CodeQL `47064384115`.
- [x] Merge PR #18 after final checks, verify post-merge CI `47206412432` and zero-result CodeQL `47206412134`, and push `v0.7.0-pickup-release-hardening` at `ad72b547c75b6170c9c207cf5323ee4b493f966c`.
- [x] Pass local hardening gates: lint, strict types, 25 unit tests, 22 callable workflows, 31 rule tests, 40 preview browser tests, 4 production-build live-emulator browser/axe tests, builds and zero-vulnerability audit.
- [x] Implement revision- and capacity-aware room transfer without changing lifecycle state.
- [x] Tighten assigned-classroom child/attendance rules.
- [x] Add Firestore critical-boundary tests and Storage private-media/revocation/effective-date tests (31 passing on the current branch).
- [x] Add callable emulator integration harness for Auth + Functions + Firestore with synthetic-only secret override.
- [x] Build registration review UI and live Firebase adapter with an explicit synthetic disabled state.
- [ ] Wire parent pre-check-in, on-site check-in, handoff and release UI to callable commands.
- [ ] Implement signed on-site QR challenge and replay/rate-limit tests.
- [ ] Implement kiosk enrollment, privacy-preserving lookup, idle reset and print status.
- [ ] Implement staff guest registration and audited eligibility exceptions.
- [x] Implement two-person attendance correction proposals, review, expected-revision conflicts, immutable amendments and audit evidence.
- [x] Implement physically-present, assigned-room parent assistance with neutral in-app notices, current-recipient resolution, acknowledgment, escalation, resolution, audit, stale-revision and revocation coverage.
- [x] Implement incident create/amend/review/parent-notice workflow with resolution gates, neutral inbox payloads and audit evidence.
- [ ] Implement inspected incident attachment ingestion, retention/legal-hold controls and restricted attachment viewer.
- [x] Implement emergency activation from physical attendance, room-scoped child/staff rosters, revisioned headcounts, resolution gates and two-administrator offline reconciliation.
- [ ] Complete concurrency coverage: room capacity, pickup checkout/replacement, stale correction/assistance/incident updates and emergency headcount now pass; check-in remains.
- [ ] Implement genuine emergency parent-notification fan-out/delivery tracking and partitioned activation above 440 snapshot subjects; verify reconnect behavior and complete a physical tabletop.

## Priority 2 — volunteers and schedules

- [x] Implement eligibility evaluator (clearance, training, status, room approval, expiry) for published assignments; broaden qualification-policy tests with approved ministry rules.
- [x] Implement volunteer profile administration, availability and blackout dates.
- [ ] Implement recurrence/rotation engine with time-zone tests; recurring templates are persisted, instance generation remains next slice.
- [x] Implement draft/version/publish schedule backend.
- [ ] Build desktop scheduling editor plus keyboard alternative; responsive editor is live, keyboard drag/drop review remains.
- [x] Build mobile assignment accept/decline experience.
- [x] Implement conflicts, staffing requirements, and participation history; reminders await communications delivery.
- [x] Implement transactional substitute workflow and simultaneous acceptance test.

## Priority 3 — community and communications

- [x] Deny direct community media uploads until protected processing exists.
- [x] Enforce approved/author/admin private-media reads and revocation.
- [ ] Implement post drafts/submission/moderation/scheduling/archive/history.
- [ ] Implement comments, reactions, polls, reports and configurable comment approval.
- [ ] Implement consent-aware image quarantine, EXIF removal and compression.
- [ ] Build moderation queue/history and classroom/org feeds.
- [ ] Build notification recipient resolver and preview.
- [ ] Build inbox UI, preferences, quiet hours and acknowledgments.
- [ ] Implement FCM token lifecycle and neutral push delivery.
- [ ] Implement fake/test email provider plus external provider interface.
- [ ] Implement scheduled notifications/digests and delivery reporting.
- [ ] Implement ministry-only support inbox.

## Priorities 4–5 — program content and administration

- [ ] Implement service recurrence and immutable instance snapshots.
- [ ] Implement unified live ministry calendar.
- [ ] Implement event eligibility/capacity/waitlist/consent/check-in.
- [ ] Implement curriculum series/lessons/resources/publication/recaps.
- [ ] Implement versioned conditional form builder and typed acknowledgments.
- [ ] Implement annual family verification and reminders.
- [ ] Implement reconciled attendance/visitor/absence/outreach reports.
- [ ] Implement volunteer/community/form/notification reports.
- [ ] Implement safe CSV and access-controlled PDF exports.
- [ ] Implement audit viewer, system health dashboard and retention dry runs.
- [ ] Implement complete branding schema/editor/preview and contrast checks.
- [ ] Implement Planning Center migration center and synthetic fixtures.
- [ ] Implement label renderer, print queue/leasing, simulator and restricted local agent.

## Quality, UX and launch gates

- [x] Complete the structured threat model and record residual risks; unresolved launch risks remain backlog items.
- [x] Complete Chromium UI/UX review at 375, 390, 430, 768, 1024 and 1440 px plus compact landscape.
- [x] Add axe-core automation and mobile-drawer focus tests; manual screen-reader and physical-device review remains open.
- [x] Capture synthetic-data screenshots.
- [ ] Complete PWA cache/update/push/shared-device tests.
- [ ] Complete Chromium/Safari-compatible emulation and label it accurately.
- [ ] Complete physical iPhone/iPad and church kiosk/printer testing.
- [x] Refresh sourced cost estimates with reproducible pre-allowance scenarios and a high-engagement stress case; no billing configuration is implied.
- [x] Create five Sunday rehearsal checklists and a controlled Planning Center transition guide that explicitly prohibit unapproved live use/imports.
- [ ] Complete module-specific operational guides as their software is implemented; obtain policy approval and verify the live editions during a controlled pilot.
- [ ] Test backup export and restore.
- [ ] Complete safeguarding tabletop exercise and leadership/legal policy approvals.
- [ ] Run full final verification suite and dependency audit.
- [ ] Merge only a green reviewed PR, tag the milestone, deploy staging if authorized, update handoff.

## Current external blockers

- Firebase: explicit Blaze/billing authorization and environment project decisions.
- GitHub: private repository rules/branch protection require plan upgrade; never make the repository public as a workaround.
- Hardware: exact printer models, drivers, label stock, kiosk/tablet and local agent host.
- Brand: approved horizontal/vertical/standalone/light/dark logo assets and icons.
- Planning Center: official exports/API credentials and separate authorization for a real import.
- Policy: custody/manual exception, photography, consent, incident, retention, backup, notification and outreach decisions.
- Physical devices: iPhone, iPad, kiosk and printer verification.

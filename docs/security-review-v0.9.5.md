# Independent security and operational readiness review — v0.9.5

## Executive summary

**Live ministry activation is blocked. Continue software development only on Priority 1 security and operational completion; do not start kiosk or printing yet.** The original application has credible unauthorized-release and cross-household disclosure paths despite a green existing suite. Focused remediation closes the demonstrated paths without changing the core Firebase architecture. This is a bounded independent review, not production certification or exhaustive penetration testing.

Reviewed application: `86c0438`; initial documentation/HEAD: `8a84032` (also includes `81a8837`). Remote `main` was fetched and remained `8a84032`; no subsequent application change was found. Review date: 2026-12-07. Working branch: `security/v0.9.5-independent-review`. Release evidence is recorded in the checkpoint below.

**Findings: 3 Critical, 11 High, 4 Medium, 1 Low, 3 Informational (22 total).** Severity describes the original risk, not the residual risk after mitigation. Critical findings SR-01/03/04 are remediated. Ten findings are fully remediated in this change (SR-01–09 and SR-15); SR-11 has a narrow family-view mitigation but remains open. Remaining findings are explicitly distinguished from demonstrated vulnerabilities.

## Scope, threat model, and limitations

Inspected repository instructions (no AGENTS.md found in the repository or applicable ancestor directories), handoff, module status, requirement traceability, security/threat model, acceptance and Sunday operations guidance. Traced authentication/provider/recovery UI, current membership authorization, registration review, staff delegation/invitations, family/grant/caregiver commands, pickup issue/verify/replace/final release, attendance transitions/transfers/corrections, headcounts/closure, emergency and notification recipient boundaries, Firestore/Storage rules, client persistence/listeners, Functions packaging, deployment settings and CI.

Threat actors include unauthenticated users, pending parents, unrelated households, revoked/restricted guardians, expired caregivers, volunteers, compromised staff, non-owner administrators, multi-organization users and stolen/shared-device holders. Operational threats include copied passes, concurrent commands, uncertain network outcomes, stale clients, schedule boundaries, administrative errors and emergency interruption. Unauthorized release and disclosure of protected family information receive highest priority.

All mutation testing used synthetic `demo-griggs-kids-integration-test`/rules emulators. Staging inspection was configuration-only; no destructive cloud test or ministry record import occurred. No new project, paid subscription, visibility change, App Check bypass, production activation or physical testing was performed. No multi-agent delegation was used.

Coverage is focused, not exhaustive: not every callable/role combination, identifier fuzz case, provider recovery flow, concurrency interleaving, browser cache state or IAM permission was dynamically exercised. Exact remaining review/test areas appear below. Source findings are not represented as emulator reproductions when no such test ran.

## Verification methods and evidence

- New tests ran against the original packaged application: **8 new callable workflows failed; all 28 existing workflows passed**. Failures demonstrated household projection leakage, ignored caregiver service scope, credential-free release, closed-service arrival, late-pickup denial, stale family approval, unrelated-household submission and multi-child caregiver transaction failure.
- Corrected callable suite: **39/39 workflows passed**, including 11 new review regressions. The additional cases cover stale invitation authority, independent/current headcount review and Timestamp birth dates.
- Rules before/after, browser, package, build and CI outcomes are listed in the release checkpoint. A first rules attempt had a missing test fixture; it was corrected, not waived.
- Transactions were checked for authorization reads inside the final operation, read-before-write ordering, revision checks and audit effects. Firebase documents [read-before-write transaction constraints](https://firebase.google.com/docs/firestore/manage-data/transactions) and [serializable isolation](https://firebase.google.com/docs/firestore/transaction-data-contention).
- Source-only findings, observed cloud settings, existing historical evidence and unperformed physical tests remain separate. Route HTTP 200 is only deployment smoke. Preview Chromium/axe tests do not establish authenticated workflows or iPhone behavior.

## Findings by severity

For the entries below, “development” means unrelated feature development; security remediation itself is always permitted. “Production” means activation with real families. Line references identify the reviewed implementation or its correction in this branch; original behavior is recoverable with `git show 86c0438:<path>`.

### SR-01 — Critical: Cross-household and expired-grant family disclosure

- **Component/source:** `functions/src/callable/family-administration.ts:351`.
- **Status/reproduction:** Confirmed; remediated.
- **Description:** A parent with access to one child shared by separate households receives every associated household contact/emergency-contact projection. getFamilyContext also omitted effective/expiry checks. Admin SDK bypasses Rules, so the frontend cannot hide the returned data.
- **Preconditions:** An active member with one record-view grant; another household linked to that child, or an expired/future grant.
- **Evidence:** Original regression returned both households; current regression returns only the explicitly accessible household and no children for an expired grant.
- **Impact:** Protected household contact disclosure; continued child/private access beyond authorization.
- **Remediation:** Use current explicit grants for each household and child, canonical organization paths, and a transactionally consistent membership/grant/data snapshot. Implemented using the existing deployed access composite index; incomplete legacy grants without an explicit pickupAllowed boolean are omitted until reviewed. No new index resource is required.
- **Required regression:** Multi-household, expired/future grants, sensitive-data denial and concurrent revocation; implemented test covers multi-household and expiry.
- **Blocks development:** No after correction. **Blocks production:** Yes until verified rollout.

### SR-02 — High: Revoked document grants retain household/assistance reads

- **Component/source:** `firestore.rules:75; firestore.rules:159; firestore.rules:270`.
- **Status/reproduction:** Confirmed; remediated.
- **Description:** Household reads tested access-document existence only; assistance reads trusted a historical recipient list while membership remained active. Revoking child/household authority did not close those reads.
- **Preconditions:** Active organization membership and an old household access or assistance recipient entry.
- **Evidence:** Rules source; two new negative/positive rules workflows test revoked, denied, expired/future household grants and revoked assistance authority.
- **Impact:** Contact and sensitive assistance disclosure after relationship revocation.
- **Remediation:** Check active, effective, unexpired explicit permission at read time. Household grant writers now propagate validity dates. Implemented.
- **Required regression:** Retain membership but revoke relationship; household and assistance get must fail while authorized reads succeed.
- **Blocks development:** No after correction. **Blocks production:** Yes until verified rollout.

### SR-03 — Critical: Temporary caregiver service scope is not enforced

- **Component/source:** `functions/src/core/current-access.ts:12; functions/src/core/pickup-authorization.ts:38; functions/src/callable/transition-attendance.ts:152`.
- **Status/reproduction:** Confirmed; remediated.
- **Description:** serviceInstanceIds were stored only on the authorization record; pickup relied solely on the child grant. A service-limited caregiver could obtain and use a pass at a different service.
- **Preconditions:** Active caregiver account and grant; target service outside approved scope.
- **Evidence:** Original issuance-denial regression unexpectedly succeeded. New helper reads the authorization, child/user/service binding, status and validity at issue, verify, replacement, check-in and final release. Final-release regression revokes the source authorization after verification.
- **Impact:** Unauthorized child release outside the approved temporary scope.
- **Remediation:** Read current authorization in the same transaction, in addition to grant/membership versions; empty service list explicitly means all services within the validity period. Implemented. Guardian-consent provenance still requires policy/workflow design.
- **Required regression:** Wrong service and post-verification revocation implemented; expand all four stages to future/expired/replaced authorizations.
- **Blocks development:** No after correction. **Blocks production:** Yes until verified rollout and caregiver policy approval.

### SR-04 — Critical: Credential-free administrative checkout bypasses guardian authority

- **Component/source:** `functions/src/callable/transition-attendance.ts:215; src/components/pickup/staff-checkout-center.tsx:220`.
- **Status/reproduction:** Confirmed; remediated by disabling unsafe path.
- **Description:** An administrator could supply any adult name and reason with manual_exception. No guardian identity, grant or current guardian membership was checked, although global releaseBlocked was checked.
- **Preconditions:** Active administrator or attendance.override permission, physically present child without global block.
- **Evidence:** Original regression created a release for an unverified adult; corrected callable refuses it and creates no release. UI no longer offers the path.
- **Impact:** Compromised staff or administrative error can release to an unauthorized adult.
- **Remediation:** Fail closed until a current guardian-identity, separately reviewed exception workflow and church policy exist. Full-credential manual entry remains available.
- **Required regression:** Credential-free exception must fail even for an administrator; valid digital/printed credential paths and restrictions must still hold.
- **Blocks development:** No after correction. **Blocks production:** Yes until rollout; exception policy remains a launch gate.

### SR-05 — High: Family-change target authority and stale approval gaps

- **Component/source:** `functions/src/callable/family-administration.ts:250; functions/src/callable/family-administration.ts:278`.
- **Status/reproduction:** Confirmed; remediated.
- **Description:** Contact requests accepted arbitrary household IDs. Approval did not capture/check target revision or recheck requester authority. Generic child approval also accepted photography consent without consent-specific authority.
- **Preconditions:** Approved parent; guessed unrelated target or delayed request after later edits/revocation. Administrator approves the queued request.
- **Evidence:** Original unrelated-target and stale-approval regressions succeeded unexpectedly. Corrected submission/approval checks target authority, revision, grant version and current membership; generic consent changes fail closed.
- **Impact:** Overwritten contact/child data or restoration of declined photography consent; misleading review queue. No generic restoration of pickup/legal authority was found.
- **Remediation:** Capture target/grant revision at submission, recheck on approval, validate contact shapes and exclude consent from generic review. Legacy requests without revision must be resubmitted.
- **Required regression:** Unrelated household submission, changed target and revoked requester implemented; add explicit consent-negative and malformed-contact cases.
- **Blocks development:** No after correction. **Blocks production:** Yes until rollout.

### SR-06 — High: Closed-service transitions and unsafe pickup closing boundary

- **Component/source:** `functions/src/callable/transition-attendance.ts:41; functions/src/callable/transition-attendance.ts:113; functions/src/callable/attendance-corrections.ts:262`.
- **Status/reproduction:** Confirmed; remediated for demonstrated transitions.
- **Description:** Only checkout required an open service; other attendance transitions could mutate a closed service. pickupClosesAt blocked even a fully authorized release of a child still supervised. Historical corrections could restore active supervision in closed services.
- **Preconditions:** Closed service with awaiting-arrival record, or present child after configured pickup close.
- **Evidence:** Original closed-service arrival and late-release regressions failed; corrected regressions pass. Correction approval now refuses restoration of active supervision in closed/cancelled services.
- **Impact:** Contradictory closed/live attendance and stranded supervised children.
- **Remediation:** Reject closed/cancelled transitions; preserve safe authorized release after scheduled ending; prevent correction-based reopening. Implemented. Scheduled-service activation is separately open in SR-14.
- **Required regression:** Closed arrival and late authorized release implemented; add closure-vs-arrival/correction interleavings and historical reactivation assertion.
- **Blocks development:** No after correction. **Blocks production:** Yes until rollout and remaining service policy complete.

### SR-07 — High: Multi-child caregiver revocation is not atomic/executable

- **Component/source:** `functions/src/callable/family-administration.ts:209; functions/src/callable/family-administration.ts:240`.
- **Status/reproduction:** Confirmed; remediated.
- **Description:** Both caregiver loops read the next child after writing the previous child. Firestore rejects read-after-write transactions; sibling creation/revocation fails.
- **Preconditions:** Authorization covers more than one child.
- **Evidence:** Original two-child workflow failed; corrected workflow creates and revokes both grants atomically.
- **Impact:** Operator believes revocation should work but existing authority may remain valid after failed command.
- **Remediation:** Read all affected grants before any write; retain permission-version increments. Revocation remains available even when the optional families feature is disabled. Implemented.
- **Required regression:** Create and revoke two children; assert both grant statuses after completion and no partial result.
- **Blocks development:** No after correction. **Blocks production:** Yes until rollout.

### SR-08 — High: Headcount discrepancy can be cleared without current independent review

- **Component/source:** `functions/src/callable/attendance-operations.ts:26; functions/src/callable/attendance-operations.ts:112; src/components/attendance/live-operations-center.tsx:48`.
- **Status/reproduction:** Confirmed by source; remediated.
- **Description:** A matching recount automatically overwrote an unresolved discrepancy as resolved. Review checked headcount revision but neither current roster nor different reviewer. UI prefilled observed IDs from expected attendance. Bounded projections silently truncated totals.
- **Preconditions:** Staff can record headcounts; administrator resolves a stale/self-recorded discrepancy or service exceeds projection caps.
- **Evidence:** New regression retains submitted state after matching recount, denies self-review and aborts after attendance revision changes. Source shows finite projection queries.
- **Impact:** Missing-person discrepancy disappears; misleading numerical certainty and closure evidence.
- **Remediation:** Carry unresolved status into recount; bind review to sorted child/revision roster and distinct reviewer; start observed list empty; reject oversized projections rather than return partial totals. Use mandatory check_in feature for reconciliation/corrections. Implemented.
- **Required regression:** Recount, self-review and stale-roster cases implemented; add >250 projection, feature-disable and concurrent closure cases.
- **Blocks development:** No after correction. **Blocks production:** Yes until rollout and physical reconciliation rehearsal.

### SR-09 — High: Invitation can outlive the authority that issued it

- **Component/source:** `functions/src/callable/organization-administration.ts:182; functions/src/callable/organization-administration.ts:269`.
- **Status/reproduction:** Confirmed by source; remediated.
- **Description:** Acceptance did not recheck active organization or current inviter authority/version. It combined current Auth email with only token-level historical email verification.
- **Preconditions:** Pending privileged invitation; inviter subsequently demoted/revoked, or account email verification changes.
- **Evidence:** New regression denies owner invitation after inviter demotion. Current Auth record must be verified and enabled; issuer permission version is stored and checked.
- **Impact:** Delayed privilege elevation after owner authority was withdrawn; stale identity assurance.
- **Remediation:** Recheck issuer permission/version, organization status and current account verification. Old invitations missing issuer version must be replaced.
- **Required regression:** Demoted issuer implemented; add current unverified email, disabled account, issuer-version change and expired invitation variants.
- **Blocks development:** No after correction. **Blocks production:** Yes until rollout.

### SR-10 — High: Operational roster projections and archival do not track physical attendance

- **Component/source:** `firestore.rules:90; storage.rules:39; functions/src/callable/transfer-attendance.ts:117; functions/src/callable/family-administration.ts:103; functions/src/callable/emergency-operations.ts:83`.
- **Status/reproduction:** Confirmed source defect; open architectural milestone.
- **Description:** Rules/private medical/photo access use child.activeClassroomId, but attendance arrival/transfer/checkout writes do not maintain it. Child editing can set it independently. Archival checks this field rather than all supervised attendance; household archive inspects only one associated child. Basic readable child documents include birth date, legal name, all household IDs and free-text placementException. Emergency activation takes a static attendance snapshot while ordinary later arrivals/transfers/releases have no emergency coordination check; emergency roster drift remains a related projection concern.
- **Preconditions:** Transferred child, cleared/stale activeClassroomId, multiple household children or placement notes containing sensitive facts.
- **Evidence:** Source traced across Rules, profile save and transfer write. No dynamic exploit performed in this review.
- **Impact:** Old room retains child/medical access, new room lacks needed records; archived present child cannot pass release checks; excessive volunteer disclosure.
- **Remediation:** Implement per-service minimal roster projections and private detail authorization derived from current supervised attendance; authoritative archive guard across active attendance; prohibit custody/medical text in readable placement fields. Multi-service and active-emergency transition semantics need a separate design, not an ad hoc single-field update.
- **Required regression:** Transfer child A→B then test both teachers/volunteers, concurrent services, checkout, active-child archival, sibling archive ordering and arrival/transfer/release after emergency activation.
- **Blocks development:** Yes for kiosk/printing; security work may proceed. **Blocks production:** Yes.

### SR-11 — High: Shared-device persistence and stale client/private state

- **Component/source:** `src/lib/firebase/client.ts:67; src/components/layout/app-shell.tsx:182; src/components/families/parent-family-center.tsx:20; src/components/attendance/live-operations-center.tsx:43`.
- **Status/reproduction:** Confirmed source weakness; partially mitigated.
- **Description:** Auth uses default persistent sessions with no inactivity lock. Several screens retain fetched records after listener errors, account changes or late responses. Operations refresh failure retains a green authoritative snapshot and can mix old observed input with a new service. Family view now clears on auth/membership changes and ignores late requests, but no complete cross-module boundary exists.
- **Preconditions:** Shared/stolen authenticated device, remote revocation, network interruption or account/service switch while a request is pending.
- **Evidence:** Source review; existing live tests cover pickup clearing only. Firebase documents [browser Auth default local persistence](https://firebase.google.com/docs/auth/web/auth-state-persistence). No all-module device test performed.
- **Impact:** Continued on-screen disclosure and stale operational decisions even though new backend writes deny revoked users.
- **Remediation:** Define shared-device session/idle policy; central session generation boundary, clear sensitive state on identity/grant/errors, stale timestamp display and service-bound async results. Do not equate sign-out full navigation with remote-revocation cleanup.
- **Required regression:** Every live module: logout/back/reopen, cross-tab account switch, revoked role/grant, delayed response and offline reconnect.
- **Blocks development:** Yes for shared-device features. **Blocks production:** Yes.

### SR-12 — High: Administrative MFA and recovery remain unmet

- **Component/source:** `functions/src/core/authz.ts:52; src/components/auth/sign-in-form.tsx:63; docs/security.md:24`.
- **Status/reproduction:** Observed staging configuration; open launch requirement.
- **Description:** Read-only Identity Platform inspection returned MFA DISABLED. Backend enforces verified email and current membership, not second factor. Recovery/provider binding, session invalidation after compromise and identifier-change safeguarding have no current end-to-end acceptance evidence.
- **Preconditions:** Compromised staff password/provider account or recovery channel.
- **Evidence:** Live configuration observed 2026-12-07; email enumeration protection enabled. UID-based grants avoid automatic email matching, but that is not recovery assurance.
- **Impact:** Compromised privileged account can exercise broad ministry/guardian powers.
- **Remediation:** Plan supported MFA enrollment/enforcement and recovery/session-revocation policy with owner access preserved; test provider/email changes. No untested authentication lockout imposed during review.
- **Required regression:** Owner/admin MFA positive/negative, verified-email changes, reset, provider linking, disabled/revoked session tests.
- **Blocks development:** No for isolated development. **Blocks production:** Yes.

### SR-13 — High: Copied digital credential requires an explicit adult-identity procedure

- **Component/source:** `functions/src/callable/transition-attendance.ts:215; src/components/pickup/staff-checkout-center.tsx:222`.
- **Status/reproduction:** Confirmed bearer-token design; physical exploit unverified.
- **Description:** Current credential/grant checks bind release to issuedTo, but receivingAdultName is free text. Possessing a copied still-current QR plus a convincing name can satisfy the software; the application cannot establish the physical adult identity.
- **Preconditions:** Copied valid pass before consumption/replacement; staff does not independently establish identity.
- **Evidence:** Source review; no physical impersonation or camera test. Single-use release and revocation protect reuse, not the first presenter of a copy.
- **Impact:** Wrong adult receives a child despite a valid current digital grant.
- **Remediation:** Require safeguarding-approved identity comparison/known-adult confirmation and appropriate guardian display at release; review whether challenge/dual-control is needed. Do not claim copied-pass resistance solely from cryptographic strength.
- **Required regression:** Supervised synthetic copied-QR, mismatched adult, restricted guardian and unfamiliar caregiver rehearsal.
- **Blocks development:** No for security development. **Blocks production:** Yes.

### SR-14 — High: Service/time and transfer policy incomplete

- **Component/source:** `functions/src/callable/service-administration.ts:65; functions/src/callable/transfer-attendance.ts:100; functions/src/callable/transition-attendance.ts:31`.
- **Status/reproduction:** Confirmed source gaps; open.
- **Description:** Future instances are generated scheduled with no implemented automatic opening command/job. Arrival permits scheduled status while credential pickup requires open. Transfers check room status/capacity but not arrival age/grade/service constraints. Age uses UTC service date; DST gap/overlap, late-arrival and configured exception policies are not fully enforced.
- **Preconditions:** Future generated instance, boundary birthday/time zone, transfer to ineligible room or configured exception.
- **Evidence:** Source traced; existing arrival tests do not prove policy parity across entry points.
- **Impact:** A scheduled service can admit a child but cannot issue/verify/release using the open-service pickup gate. This materially affects safe operations, so the finding is High; DST and transfer-policy subissues also remain open.
- **Remediation:** Prioritize explicit service activation lifecycle, common time/eligibility policy and documented safe late release; test DST and exceptions before routine use.
- **Required regression:** Generated future service reaches check-in and pickup; DST fold/gap; local-date birthdays; transfer policy parity.
- **Blocks development:** Yes before unrelated milestone. **Blocks production:** Yes.

### SR-15 — Medium: Profile writer and age reader disagree on birth-date type

- **Component/source:** `functions/src/callable/family-administration.ts:119; functions/src/callable/transition-attendance.ts:31`.
- **Status/reproduction:** Confirmed; remediated.
- **Description:** Profile save writes a Firestore Timestamp while age evaluation previously accepted only ISO strings. Registration-created string fixtures hid the mismatch.
- **Preconditions:** Child created/edited through saveChildProfile; age-bounded classroom.
- **Evidence:** New regression admits an eligible Timestamp birth-date child.
- **Impact:** Legitimate physical arrival blocked; workaround pressure on staff.
- **Remediation:** Accept both existing representations for age evaluation. Date-only normalization/local service date still belongs to SR-14.
- **Required regression:** Timestamp and legacy string birth dates at age boundaries.
- **Blocks development:** No. **Blocks production:** No independently after correction.

### SR-16 — Medium: Idempotency evidence and uncertain client retries are inconsistent

- **Component/source:** `functions/src/callable/family-administration.ts:48; functions/src/callable/organization-administration.ts:86; functions/src/callable/attendance-operations.ts:63; src/components/pickup/staff-checkout-center.tsx:228`.
- **Status/reproduction:** Confirmed source weakness; open.
- **Description:** Several operation stores return prior results without binding actor, command and payload; attendance/headcounts share a collection. UI typically generates a new UUID per retry, losing the original request identity if the response disappears. Pickup and transition implementations have stronger binding.
- **Preconditions:** Reused operation key or successful commit followed by lost response and a new submission.
- **Evidence:** Source review; no broad idempotency abuse test performed.
- **Impact:** Misleading success, duplicated administrative records or inability to recover the actual outcome. Existing final-release state checks still prevent a second release.
- **Remediation:** Use uniform actor/operation/payload hashes and client-retained in-flight keys with authoritative outcome recovery.
- **Required regression:** Same key/different command/actor/payload; commit-with-lost-response for create, arrival, headcount and release.
- **Blocks development:** No for focused development. **Blocks production:** Yes for operational recovery acceptance.

### SR-17 — Medium: Claimed live family/operations routes are still guarded; generic request UI cannot approve

- **Component/source:** `src/components/layout/app-shell.tsx:165; src/components/families/parent-family-center.tsx:38`.
- **Status/reproduction:** Confirmed source defect; open.
- **Description:** AppShell liveRoutes omits /families, /family, /families/changes and /operations, so connected pages render the unfinished guard. Parent form emits requestedChange free text, which the narrow approval handler correctly rejects. HTTP 200 and preview page tests did not verify these authenticated paths.
- **Preconditions:** Configured Firebase environment, visiting those routes; parent submits through current component.
- **Evidence:** Source route/component trace. No supported-browser acceptance of these modules exists.
- **Impact:** Recent milestone documentation overstates usable interfaces; administrators cannot execute documented end-to-end workflows.
- **Remediation:** Wire these routes only with role/session/privacy guards and structured safe change fields; add real connected browser workflows. Kept as explicit next milestone rather than silently enabling reviewed-but-incomplete screens.
- **Required regression:** Connected owner/parent/teacher route tests and parent submit→review→approved display.
- **Blocks development:** Yes before claiming milestone completion. **Blocks production:** Yes.

### SR-18 — Medium: Recovery, IAM, logging and abuse readiness incomplete

- **Component/source:** `functions/src/core/runtime.ts:14; functions/src/scheduled/maintenance.ts:12; .github/workflows/ci.yml:8; docs/security.md:66`.
- **Status/reproduction:** Observed configuration plus unverified operations; open.
- **Description:** Default/legacy service identities retain Editor; application identities have database-conditioned datastore.user and App Check verifier. PITR is disabled; restore/retention/log review and command-wide rate limits are not demonstrated. Max instances and budget alerts are not hard spending caps.
- **Preconditions:** Compromised legacy identity, accidental deletion, abuse traffic or operational incident.
- **Evidence:** Read-only project IAM/database inventory; 39 active Functions use explicit business/pickup identities. The pickup secret policy grants secretAccessor only to the pickup runtime. Logging buckets report 30-day and locked 400-day retention; application-specific redaction/access/restore testing remains open. Dependency audit returned zero vulnerabilities. Google sign-in is enabled; normal-provider sign-in/recovery was not exercised. The revised family query plan was verified with analyze:false against the existing deployed composite index without executing the query or reading records. No destructive restore or load test performed.
- **Impact:** Recovery delay, excess cost or broader infrastructure blast radius.
- **Remediation:** Inventory identity dependencies before narrowing legacy grants; approve backup/restore and retention, audit access/alerts, generalized abuse limits and load envelope. No infrastructure purchase/resource created.
- **Required regression:** Isolated restore rehearsal, alert delivery, retention/access review, peak synthetic load and abuse throttling.
- **Blocks development:** No for isolated development. **Blocks production:** Yes.

### SR-19 — Informational: App Check enforcement is not normal-browser acceptance

- **Component/source:** `src/lib/firebase/client.ts:88; functions/src/core/authz.ts:57; docs/acceptance-testing.md:90`.
- **Status/reproduction:** Observed enforcement; acceptance incomplete.
- **Description:** Firestore and Storage report ENFORCED. Callables enforce and consume attestations outside emulators; package tests reject missing/invalid/replayed attestations. Auth enforcement was not returned in the inspected App Check service list. Normal supported-browser role workflows remain blocked/unverified in historical evidence.
- **Preconditions:** Deployed client using normal provider; physical browser/device variability.
- **Evidence:** Cloud enforcement configuration and package tests; no new positive supported-browser attestation workflow performed.
- **Impact:** A secure setting may reject legitimate operators; debug success cannot prove normal browser readiness.
- **Remediation:** Record separately: enforcement, debug-provider verification, normal supported browser, physical iPhone/tablet. Preserve enforcement.
- **Required regression:** Positive/negative deployed role workflows with normal provider; physical devices.
- **Blocks development:** No. **Blocks production:** Yes.

### SR-20 — Low: Invitation plaintext retention and CI pinning hygiene

- **Component/source:** `functions/src/callable/organization-administration.ts:206; .github/workflows/ci.yml:19`.
- **Status/reproduction:** Confirmed source observations; open.
- **Description:** Invitation operation.result stores the raw invitation token for retry, contradicting a strict returned-once claim. Direct client access is denied. Actions are version-tagged rather than commit-pinned.
- **Preconditions:** Privileged database/log access or compromised upstream action tag.
- **Evidence:** Source inspection; no token value collected for this finding.
- **Impact:** Defense-in-depth and documentation discrepancy, not demonstrated parent token access.
- **Remediation:** Store invitation hash only with explicit retry/reissue semantics or document bounded secret retention; pin reviewed action SHAs.
- **Required regression:** Verify revised token retention/reissue semantics, no raw token in logs, and artifact/dependency workflow checks.
- **Blocks development:** No. **Blocks production:** No independently.

### SR-21 — Informational: Verification and Priority 1 documentation overclaims

- **Component/source:** `docs/module-status.md:5; docs/requirements-traceability.md:12; docs/threat-model.md:126`.
- **Status/reproduction:** Confirmed documentation discrepancy; corrected by review override.
- **Description:** Historical counts, obsolete open-risk statements and later checkpoint narratives coexist. Independent headcount review, service policy breadth and live route readiness were overstated. Reported 42 browser/axe tests are preview tests; four live emulator browser workflows (eight desktop/mobile cases) are a separate suite.
- **Preconditions:** Reader treats summary counts or HTTP smoke as comprehensive assurance.
- **Evidence:** Original 28 workflows all passed while eight focused exploit regressions failed. AppShell omissions confirmed.
- **Impact:** False confidence and premature production/kiosk milestone.
- **Remediation:** Use this review and the amended traceability/handoff as the current evidence boundary. Preserve historical checkpoints as historical, not current certification.
- **Required regression:** Release evidence must name commit/environment/test type and unmet gates.
- **Blocks development:** No. **Blocks production:** Yes until launch evidence is actually complete.

### SR-22 — Informational: Sensitive configuration returned during this review

- **Component/source:** `Review tool transcript, 2026-12-07 Auth configuration inspection`.
- **Status/reproduction:** Observed review-handling incident; operator follow-up required.
- **Description:** An overly broad signIn projection returned password-hash configuration in tool output. It was not copied into repository files, review prose, GitHub or ordinary test logs; this statement does not remove the transcript exposure.
- **Preconditions:** Operator-authenticated read of Identity Platform configuration.
- **Evidence:** Observed tool output; sensitive values intentionally omitted here.
- **Impact:** Review transcript access must be treated as sensitive; a hash configuration key is not a user password or pickup pepper but must not be published.
- **Remediation:** Restrict transcript/evidence access; operator assesses supported rotation and log/access implications. Future config inspections must allowlist leaf fields before output. No automatic Auth-key change was attempted.
- **Required regression:** Safe inspection output allowlist excludes hashConfig, tokens and secret values.
- **Blocks development:** No. **Blocks production:** Operator incident disposition required.

## Confirmed, remediated and remaining defects

Confirmed defects are SR-01–11 and SR-14–17/20; SR-12/18/19 include observed configuration or unverified launch requirements; SR-13 is a confirmed bearer-design limitation with an unperformed physical exploit; SR-21/22 are evidence-handling observations. No cross-organization privilege bypass was demonstrated in the inspected canonical command paths. Absence of a demonstrated bypass is not exhaustive assurance.

Fully remediated: SR-01–09 and SR-15. SR-11 has only a family-component cleanup mitigation. Open software milestone: SR-10/11/14/16/17, with SR-13 identity UX/policy and SR-12 account security. Infrastructure/operational work: SR-18/19. Hygiene/evidence follow-up: SR-20–22.

## Missing coverage and exact remaining review areas

1. Full callable × actor matrix (anonymous, pending, unrelated household, multiple organizations, revoked/expired grants, ordinary volunteer/admin) for all 38 callables. Do not infer it from 39 workflow totals.
2. Guardian delegation provenance, named/effective custody restrictions beyond global releaseBlocked, shared child households, grants spanning services, sensitive roster projections and archival under concurrent supervision.
3. Every caregiver lifecycle stage with expiry/revocation/service changes; invitation current-email/provider/linking/recovery changes and legacy invitation invalidation; manual exception replacement design.
4. Closure versus arrival/correction/emergency/headcount races, correction versus release, revocation versus release under deployed latency, transfer versus pickup, and duplicate/uncertain client outcomes. Existing transaction checks and tests are useful but not the complete matrix.
5. Historical correction audit policy, explicit closure checklist and controlled reopening. There is **no dedicated reopening operation**; closed-service reactivation through ordinary transitions is now denied, and correction restoration is denied. A future reopen requires reason/review/revision/audit, never silent historical rewriting.
6. Future service activation, DST/nonexistent/ambiguous local times, service-date birthdays, common transfer/arrival eligibility, staffing/exception policies and feature-disable effects across all safeguarding commands.
7. All-module auth/grant/service switching, error-state cleanup, cache inventory, browser back/refresh, screen capture/QR handling and idle/shared-device policy. Firestore persistent disk cache is not enabled; service worker caches only static offline assets. Auth persistence and in-memory component state still matter.
8. Supported-browser deployed Auth/App Check/role workflows, real recovery delivery, provider controls, FCM/no-recipient escalation, quotas, current key inventory, hosting IAM scope, backup/restore, logging retention/alerts and synthetic load. No real data should be introduced for any of these checks.

## Priority 1 traceability discrepancies

FAM-001/CHD requirements must include per-household permissions, effective grants and current target revisions; a shared child is not authorization to another household. PICK-005 cannot claim safe administrative exceptions; that path is now unavailable. ATT reconciliation cannot claim independent/current headcount review based on the old implementation. CLS eligibility and service policy remain partial. Family/operations pages are implemented components but still blocked by the configured AppShell allowlist. SEC/OPS/PWA rows remain partial, especially MFA, copied-pass identity, shared devices, restore and App Check acceptance. Historical unit/rules/browser counts remain historical evidence only.

## Operational readiness and physical acceptance

Authentication alone does not confer household authority: verified-email membership plus explicit grants remain required. Current transactions, versions, restrictions, two-minute single-use verifications, HMAC-derived service/organization-scoped passes, immutable release evidence and deny-direct-write Rules provide useful controls. Replaced/expired/revoked passes cannot be made valid by merely displaying an earlier verification. Short codes are not accepted as release authority. No pickup pepper was found in the frontend packaging path; only the three credential Functions bind the secret.

The outage guide correctly forbids treating disconnected actions as completed and retains the existing approved ministry process. It is not a complete, approved paper-release system. Leadership must approve custody-sensitive paper access, adult identity, two-person reconciliation, no-recipient escalation, incident handling, retention, stop-work authority and recovery from a lost response/device. Rehearse these with invented people before any live pilot.

Physical gates remain: iPhone/iPad Safari/PWA, camera/QR/manual full-token entry, copied/expired/revoked pass and partial siblings, accessible tablet/VoiceOver, physical classroom handoff/headcounts/evacuation, printer/label selection and hardware output, shared-device cleanup, reconnect, FCM delivery and complete Sunday rehearsal. The owner's previous successful digital-pass display is partial evidence only.

## Recommended remediation sequence and determinations

1. Land and deploy the verified focused hardening with old invitations requiring reissue and old headcounts requiring fresh observation before review.
2. Complete **Priority 1 authorization projections and operational lifecycle**: SR-10/11/14/16/17; current child/household permissions, physical roster projection, service lifecycle, archive guards, coherent retries and connected role tests. Include the remaining safeguarding test matrix.
3. Complete privileged-account security, adult identity/exception policy, backup/restore/monitoring and normal-provider staging acceptance.
4. Run supervised synthetic device/physical drills and resolve resulting findings. Only then evaluate a separate kiosk/printing milestone with enrolled/revocable station identities and protected job assignment.

| Activity | Determination |
| --- | --- |
| Continued software development | **Yes**, focused on the explicit Priority 1 remediation milestone. This is a recoverable hardening checkpoint, not completed Priority 1 acceptance. |
| Kiosk and printing development | **Defer** until current authorization projections, session boundaries and service lifecycle are corrected and connected workflows verified. No work on those features started here. |
| Controlled synthetic staging rehearsal | **Conditional yes** after verified rollout, known limitations/stop conditions and normal App Check acceptance; no claim that guarded family/operations routes work. |
| Live children's ministry operation | **No**. Outstanding High findings, missing account/restore controls, policy and physical gates block activation. |

## Release checkpoint

Local verification before PR: 42 unit tests, 39 callable workflows, 34 Firestore/Storage rules tests and 42 preview Chromium/axe tests pass. The original Rules fail both newly added grant-revocation tests (32 original tests still pass); corrected Rules pass all 34. Functions artifact verification loads all 39 endpoints and passes 38 callable replay/missing/invalid attestation checks. Lint, typecheck, Functions build and a production Next build passed during review; final CI validates the committed tree. npm audit reports zero vulnerabilities. Four existing live-emulator production-build browser workflows passed on both desktop/mobile projects: 8 cases, separate from the 42 preview cases.

Released application commit: `6b868197e1716c572dceaa74f6679f63ae89d069`, merged via [PR #38](https://github.com/hchenderson/GriggsKids/pull/38), tagged `v0.9.6-security-hardening`. The merged tree exactly matches the PR-tested tree (`ef07667`). All six PR checks passed: quality, security-rules, callable-integration, browser, live-browser and source-and-secret-scan. Post-merge [CI](https://github.com/hchenderson/GriggsKids/actions/runs/47966924590) and [Security](https://github.com/hchenderson/GriggsKids/actions/runs/47966924581) both succeeded on the released commit. Repository visibility remains PRIVATE; no subscription change was made.

Firestore Rules and all 39 existing Functions deployed successfully to `griggskids-abe36`. Existing indexes, runtime identities and pickup secret bindings are reused; no additional infrastructure resource was created. A non-mutating request to issuePickupCredential with empty data and no authentication/App Check was rejected HTTP 401 / UNAUTHENTICATED. This combined negative case is not positive normal-provider workflow acceptance. App Hosting rollout `build-2026-12-08-001` **SUCCEEDED** at 2026-12-08T02:08:54Z, with the build source verified as `6b868197e1716c572dceaa74f6679f63ae89d069` and backend reconciling=false. Post-rollout HTTPS checks returned HTTP 200 and the Staging marker for /sign-in, /pickup, /operations and /families/changes. These are route-delivery checks only; they do not establish authenticated workflow correctness or remove the SR-17 route guards. Deployment evidence uses UTC identifiers (2026-12-08) while this review's local date is 2026-12-07 America/New_York.

Final documentation corrections promote SR-14 to High because the scheduled/open lifecycle mismatch can prevent authorized pickup; this changes the severity distribution, not the 22-finding total or application code. The final documentation checkpoint also records emergency snapshot drift under SR-10 and the completed live-emulator browser results. These documentation-only changes do not require another application rollout.

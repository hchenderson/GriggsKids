# Independent security verification — v0.9.9

Review date: 2026-12-08

Reviewed application baseline: `d886b41` (`v0.9.9-final-priority1-remediation`, PR #44), with documentation checkpoint `fdfac0a` (PR #45). A focused follow-up correction was made during this review to bind attendance-correction proposal/review retries to the actor, command, and canonical request hash. This report covers that change as well as the deployed v0.9.9 source and emulator evidence. It does not constitute production certification.

Final reviewed application commit: `28a5cd3`, merged by PR #46 and tagged `v0.9.10-priority1-independent-verification`. Firebase Functions deployed from this commit, and App Hosting rollout `build-2026-12-08-005` completed successfully. Non-sensitive staging smoke for `/sign-in`, `/operations`, and `/families/changes` returned HTTP 200.

## Scope and limitations

The review used the original finding definitions and acceptance criteria in `security-review-v0.9.5.md`, the independent v0.9.7 report, the remediation register, handoff, acceptance procedures, relevant Firestore/Storage rules, Functions, client session code, and targeted tests. No password-hashing configuration, Auth export, token, protected credential file, raw incident transcript, unrestricted environment, real family record, or privileged cloud configuration was accessed. No destructive staging operation was performed.

Evidence available for this checkpoint:

- 44 unit tests passed.
- 34 Firestore/Storage rules tests passed.
- 40 callable emulator workflows passed after the correction-idempotency fix.
- 42 desktop/mobile preview browser and axe tests passed.
- Typecheck, lint, production build, Functions build/package, and diff checks passed.
- The emulator callable logs showed `auth: VALID` and intentionally `app: MISSING`; this is not normal-provider App Check evidence.
- Staging `/sign-in`, `/operations`, and `/families/changes` returned HTTP 200 after rollout `build-2026-12-08-005`. This is deployment smoke only, not authenticated role acceptance.

## Independent dispositions

| Finding | Independent disposition | Evidence | Remaining limitation |
|---|---|---|---|
| SR-10 | Software boundary independently verified; remains partially remediated for acceptance purposes | Authorized classroom projection, classroom rule narrowing, assignment checks, transfer synchronization, active-attendance archive guard, emergency attendance guard, cross-household/cross-organization and caregiver-scope callable regressions | Supported deployed roles, normal App Check, physical emergency operation, and broader multi-service projection acceptance remain open |
| SR-11 | Source and synthetic browser boundary independently verified; remains partially remediated | Central session generation/remount boundary, auth/membership cleanup, inactivity sign-out, bfcache/visibility handling, service-worker private-cache message, delayed-response cleanup, 42 browser/axe cases | Full deployed supported-browser, cross-tab, browser-history, refresh, physical shared-device and future-module coverage remains open |
| SR-14 | Consequential server rules independently verified; remains partially remediated | Timezone-aware service-date age, shared arrival/transfer eligibility, late-arrival policy, safe late pickup release, recoverable scheduled activation and transaction duplicate prevention | Direct DST boundary breadth and deployed scheduler execution/recovery evidence remain open; the Pub/Sub scheduler was not emulated in the callable suite |
| SR-16 | Server replay protection independently verified after one focused correction; remains partially remediated | Canonical actor/command/payload hashing across current stores, legacy emergency field binding, new attendance-correction operation binding, concurrent callable workflows, pickup/checkout and release regression cases | Client-side bounded status lookup and explicit outcome-unknown UX are not implemented across all consequential commands; legacy records are not bulk-migrated |

### SR-10 evidence

`getAuthorizedClassrooms` and `getClassroomRoster` return bounded, role-aware projections. Classroom Firestore reads are limited to organization administrators or assigned roster staff. Transfer transactions update the service attendance record and the legacy child classroom summary together; archive checks query active supervised attendance rather than trusting a single child field. Emergency coordination rejects ordinary physical attendance changes while the service emergency remains unresolved, and permits release only after the child is explicitly accounted for or evacuated. The 34 rules and 40 callable workflows include exact returned-object and denial assertions for cross-organization, cross-household, classroom-scope, caregiver-service-scope, revoked-access, credential-required release, and related paths.

No deployed authenticated role or physical emergency drill was performed. Those remain acceptance gates, not source-level defects found in this review.

### SR-11 evidence

`SessionBoundary` remounts mounted modules on an authorization boundary. Auth changes, membership revocation, inactivity, bfcache restoration, discarded-page restoration, and visibility restoration advance the generation; private local/session keys and non-shell service-worker caches are cleared. The shell remains cacheable, while authenticated data and operational pages are not cached by the worker. The browser suite confirms sign-out/account-boundary cleanup for the tested flows and the delayed-response pickup path does not restore stale private state.

The review did not claim physical shared-device or normal supported-browser evidence. A future live module must subscribe to the boundary or otherwise clear its own private state.

### SR-14 evidence

Age is calculated against the service start calendar date in the service timezone and is used consistently for arrival and transfer. Late arrival policies are enforced server-side, while authorized pickup after a scheduled closing time remains possible when the child is still supervised. Scheduled maintenance activates due services based on server time even when the scheduler is late, records late activation, and uses a transaction/status check to prevent duplicate activation.

No evidence demonstrates a harmful DST transition or a permanently missed activation. DST breadth and deployed scheduler execution remain acceptance work.

### SR-16 evidence

The current idempotency utility canonicalizes object-key order and hashes actor, command, and payload while excluding only the idempotency key itself. Updated stores compare the actor, command, and hash inside transactions. During this review, attendance-correction proposals were found to lack actor binding on replay and correction reviews accepted an idempotency key without recording it. The fix adds actor/command/hash fields to proposal records, checks the proposing actor, adds `attendanceCorrectionOperations`, and stores/replays review results transactionally. The integration regression verifies cross-actor reuse and reuse of a completed review key against another correction are rejected.

Emergency operations retain their older field-bound records. Their command, actor, target, and operation-specific fields are checked transactionally; they are compatible with existing records but are not yet represented by the common hash envelope.

## Limitation assessment

| Limitation | Classification | Security impact | Operational impact | Kiosk blocker? | Required follow-up |
|---|---|---|---|---|---|
| Legacy emergency operation records use field binding rather than the common hash envelope | Compatibility/maintainability deficiency | No demonstrated bypass; actor, command, target, and operation fields are checked in the transaction | Future command evolution requires deliberate field updates and regression coverage | No | Add an additive versioned envelope only after a migration design and compatibility tests |
| Legacy attendance-correction records lack the new review-operation envelope | Compatibility/maintainability deficiency; current review gap corrected for new requests | No demonstrated historical-record bypass; new review keys are now bound and old records remain protected by correction state/revision checks | Old completed reviews cannot be reconstructed as operation records; new retry status is safe | No | Preserve old records; use dual-read/additive writes if a later migration is approved |
| Uniform-envelope migration | Production acceptance/maintainability requirement, not an emergency migration | Do not rewrite or delete historical audit evidence; migration must fail closed | Requires versioning, dual-read/write, replay-key collision handling, interrupted-run recovery, and rollback planning | No | Design a non-destructive migration with immutable history and explicit legacy-version handling |
| Client-side uncertain-outcome recovery | Consequential operational reliability deficiency | No release is reported successful solely from a lost response in the tested UI; the server remains transactional | No common status lookup or pending/unknown/intervention state exists across all commands | No for software development; yes for live operations | Add a bounded status lookup and explicit outcome state before live ministry activation |

Any future migration must preserve existing records and audit evidence, accept both legacy and versioned operation records during deployment compatibility, bind previously issued keys to their original actor/command/payload, resume safely after interruption, and avoid rollback that could make a committed operation appear uncommitted.

## Client recovery coverage matrix

| Operation | Server retry safety | Client status lookup / outcome-unknown state | Independent disposition |
|---|---|---|---|
| Parent pre-check-in and physical arrival | Same-key replay returns the committed attendance result or rejects a changed request; transaction state machine prevents duplicate transition | Not implemented as a common bounded lookup; UI retry is not a durable pending workflow | Server-safe; client recovery remains open |
| Classroom transfer | Same-key replay returns the committed revision; stale revisions and capacity are transactional | No common status lookup | Server-safe; client recovery remains open |
| Pickup request | Same-key replay is bound to actor/command/payload and attendance state | No common status lookup | Server-safe; client recovery remains open |
| Credential replacement | Same-key replay returns the existing credential result without a second replacement | No common status lookup; the user must refresh/review current context after an uncertain error | Server-safe; client recovery remains open |
| Pickup verification | Same-key replay is bound to staff, credential, child, current permission version, and attendance revision; stale verification cannot be used for release | No common status lookup; rescan is the safe operational recovery | Server-safe; release remains fail-closed |
| Final release | Transactional release and immutable evidence prevent duplicate checkout; state and current authorization are rechecked | No common status lookup or explicit unknown state; the UI only treats a resolved callable response as success | Server-safe; live operational acceptance remains open |
| Classroom headcount | Same-key replay returns the recorded result; revision checks prevent stale writes | No common status lookup | Server-safe; client recovery remains open |
| Emergency reconciliation | Field-bound actor/command/target records prevent duplicate subject/headcount/update effects | No common status lookup | Server-safe; uniform envelope remains a maintainability item |
| Attendance correction proposal/review | Proposal actor/hash binding and review operation records reject changed actor/target/payload reuse; correction revision checks prevent stale approval | No common status lookup | Server-safe after focused fix; client recovery remains open |
| Family approval and service closure | Updated operation records and transactions bind retries; revision and closure gates prevent contradictory outcomes | No common status lookup | Server-safe; client recovery remains open |

The matrix does not claim automatic recovery when a response is lost. It establishes that retrying the exact same request is safe at the server boundary and that final release is never confirmed from an uncertain client response. A later milestone should add bounded status retrieval and consistent `pending`, `failed`, `outcome unknown`, `confirmed`, `rejected`, and `administrative intervention required` states.

## Previously verified safeguards

Focused regression verification continued to pass for cross-household isolation, caregiver service scope, and credential-required release. The 40 callable workflows also retain organization isolation, revocation, concurrent capacity/transfer behavior, stale family approval, service closure, emergency coordination, and immutable attendance/release evidence checks. No previously verified Critical safeguard regressed.

## Deployed and physical verification

The current staging rollout is `build-2026-12-08-004` from `d886b41`. Non-sensitive HTTP smoke is evidence that routes are deployed only. No authenticated staging role workflow, normal supported-browser App Check attestation, iPhone/tablet test, camera/QR test, physical adult identity exercise, printer test, FCM delivery test, or physical emergency drill was performed by this review. The owner-reported digital pickup-pass display remains partial acceptance evidence only.

## External acceptance requirements

SR-12, SR-13, SR-18, SR-19, SR-20, and SR-22 remain operator/provider/policy assignments. SR-22 remains partially contained and open; no protected Auth configuration, Auth export, token, raw incident transcript, or drafted support request was accessed or submitted. These findings block production activation, not synthetic local development or kiosk software implementation. Their responsible parties and exact evidence requirements remain in [security-remediation-register.md](security-remediation-register.md).

## Kiosk development readiness

No consequential technical defect found in this focused review blocks synthetic kiosk software development. Kiosk work may proceed in the isolated emulator with synthetic records after this checkpoint. Physical kiosk operation, printer compatibility, camera behavior, normal App Check, real family records, and live ministry operations remain blocked by their separate operator, policy, provider, and physical acceptance gates. Kiosk implementation was not started by this review.

## Conclusion

SR-10, SR-11, SR-14, and SR-16 are independently verified at the source and synthetic emulator boundaries, with the focused SR-16 correction regression-tested. They remain partially remediated for release governance because deployed authenticated/App Check and physical/operator evidence is outstanding. The next assignment may be kiosk and printing software under synthetic-only conditions; it must not be treated as authorization to activate live operations.

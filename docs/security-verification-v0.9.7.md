# Independent security verification — v0.9.7

Review date: 2026-12-08

Baseline application reviewed: `9ba1003` (`v0.9.7-security-remediation`, PR #39, staging rollout `build-2026-12-08-002`). Documentation checkpoint reviewed: `18bd20f`. The focused corrections described below are committed in follow-up application commit `9b4a347`, merged by PR #43 as `cf343a6`, tagged `v0.9.8-security-verification`, and deployed to synthetic staging as rollout `build-2026-12-08-003`.

## Determination

The three originally demonstrated Critical paths are fail-closed in the reviewed source and emulator workflows. Independent testing found two additional projection defects during this review: unrelated household identifiers/private-record fields were returned by `getFamilyContext`, and `getPickupContext` did not apply temporary-caregiver service scope. Both were corrected with focused regression coverage and deployed in the follow-up release. No credential, Auth export, raw authentication response, or privileged cloud configuration was retrieved or changed.

This is an independent source/emulator/browser verification review, not production certification. Live ministry operations remain **not ready**. The strongest remaining blockers are SR-10 roster/attendance projection drift, SR-11 incomplete shared-device lifecycle coverage, SR-12 MFA/recovery, SR-13 physical adult identity, SR-14 service lifecycle/time policy, SR-16 broad retry/idempotency recovery, SR-18 restoration/IAM/monitoring, SR-19 normal-browser App Check acceptance, SR-20 invitation retention/CI hygiene, and SR-22 operator/provider disposition.

## Scope and limitations

The authoritative scope was `docs/security-review-v0.9.5.md`, `docs/security-remediation-register.md`, the sanitized SR-22 material, `docs/handoff.md`, `docs/module-status.md`, `docs/requirements-traceability.md`, `docs/staging-acceptance.md`, `docs/acceptance-testing.md`, and `docs/backup-restore-runbook.md`.

Methods were focused source inspection, Firestore/Storage rules tests, callable emulator workflows, synthetic browser tests, exact returned-object assertions, lifecycle/concurrency review, and safe diagnostic redaction tests. No production data, real family records, raw incident transcript, password-hashing configuration, Auth export, access token, credential file, or provider authentication response was retrieved. No cloud configuration was modified, no privileged identity was created or rotated, and no destructive staging action was performed.

Current local evidence:

- `npm test`: 44 unit tests passed, including synthetic-canary failure and exception-path redaction tests.
- `npm run test:rules`: 34 Firestore/Storage rules tests passed.
- `npm run test:integration`: 40 callable emulator workflows passed.
- `npm run test:e2e`: 42 desktop/mobile preview and accessibility tests passed.
- `npm run test:e2e:live`: 8 desktop/mobile live-emulator browser cases passed, including issuance, replacement, offline hiding, sign-out cleanup, and delayed-response revocation.
- Typecheck, lint, production build, and Functions build/package passed.

The emulator reports `app: MISSING` for callable requests by design. That is emulator behavior, not deployed App Check acceptance. The live browser cases use isolated synthetic emulators and do not establish normal-provider attestation, a physical device, camera hardware, printer behavior, or physical adult identity.

## SR-22 sanitized disposition

The sanitized evidence establishes these categories, and no more:

| Question | Independent determination | Evidence status |
|---|---|---|
| Categories exposed | Firebase Authentication/Identity Platform project-level hashing-configuration metadata; a short-lived operator access-token category emitted during a failed containment attempt; and one generated synthetic replacement-password category emitted in an exception. | Established by the sanitized incident summary; values intentionally not reproduced. |
| Affected identities | The summary identifies an authorized operator context and eight synthetic staging users as the intended rotation population. It does not establish that any generated password was assigned, nor does it identify a successful user update. | Password assignment remains unproven. |
| Affected environments | Synthetic staging project `griggskids-abe36`. The local `demo-griggs-kids-local` emulator is isolated and not implicated by the documented provider attempt. | Established. |
| Password assignment | Not established. The provider rejected the update path before evidence showed a successful Auth user mutation; the local manifest was unchanged. | Operator/provider confirmation required. |
| Token expiry or revocation | Not established. The token category is described as short-lived, but expiry must not be inferred and revocation was not documented as confirmed. | Open operator action. |
| Repository/artifact exposure | The controlled inspection found no values in the inspected repository, local access files, or ordinary logs, and no value is in this report. The raw transcript and any unreviewed local diagnostic artifacts remain sensitive and are not ruled out by repository cleanliness. | Limited negative evidence; transcript handling remains open. |
| Suspicious cloud activity | No documented IAM, audit-log, or access review establishes whether suspicious cloud activity occurred. | Open operator/provider action. |
| Provider intervention | Remains necessary or must be explicitly declined by the provider/owner with a supported rationale because the attempted Admin SDK path was rejected and project-level hashing metadata is not an application setting. | Open; request drafted below, not submitted. |

Do not infer successful containment from the failed rotation attempt. Ordinary password changes do not establish rotation of project-level hashing parameters.

### Operator action register

| Required action | Responsible person | Reason | Verification evidence required | Status |
|---|---|---|---|---|
| Restrict the raw incident transcript and any diagnostic artifacts under the incident-retention policy. | Project owner / incident lead | The transcript is the exposure surface even though no value is reproduced here. | Access list, retention decision, and sanitized evidence index; no raw content in GitHub or review notes. | Open |
| Verify the provider rejected the containment update without assuming no user mutation. | Firebase operator with provider support if needed | A failed client command does not prove the remote write was not accepted. | Provider-supported audit/result evidence recorded only as sanitized counts/status. | Open |
| Assess the short-lived operator-token category under incident policy; revoke/re-authenticate only through the operator-controlled process if required. | Project owner / authorized operator | Expiry is not confirmed by this review. | Policy decision and sanitized revocation or expiry evidence; no token value. | Open |
| Confirm whether any generated synthetic password was accepted and, if necessary, reset the eight synthetic staging users through the supported Console/user-management path. | Firebase operator | The evidence does not establish assignment. | Sanitized count/status and refresh-token revocation evidence; no passwords or user export. | Open |
| Review IAM/audit activity for hash-configuration access and suspicious activity. | Project owner / Firebase operator | No cloud activity investigation is documented. | Sanitized actor/time/action outcome and any provider case reference. | Open |
| Keep hash-configuration permissions restricted and do not grant hash-specific access to application operators. | Project owner | Prevents recurrence and preserves least privilege. | IAM review showing no custom hash-config binding. | Open |
| Obtain provider-supported guidance for the project-level hashing metadata exposure. | Project owner / Firebase Support | The Admin SDK path was rejected; application password changes are not equivalent. | Provider response and approved containment procedure. | Open |
| Decide whether SR-22 can close. | Project owner plus provider disposition | The finding is not closed by local repository inspection. | Written operator/provider disposition addressing every row above. | Open |

### Sanitized Firebase Support request — draft only

Do not submit automatically. Do not attach raw transcripts, tokens, passwords, authentication exports, or raw configuration.

> Subject: Request for supported containment guidance for project-level Auth hashing configuration exposure (synthetic staging)
>
> Project: `griggskids-abe36`
>
> We are reviewing a synthetic-only staging project. A prior overly broad metadata inspection exposed project-level password-hashing configuration metadata in review evidence. A subsequent authorized Admin SDK attempt to rotate eight synthetic staging users was rejected before our evidence established any user update; sanitized incident evidence also includes a short-lived operator-token category and a generated-password category emitted in an exception. No password hash/salt, user export, OAuth credential, service-account key, or pickup secret is included in this request.
>
> Please advise the supported way to assess or rotate project-level hashing metadata, confirm whether the attempted user updates were accepted, recommend token/session revocation and audit review, and state whether provider intervention is required. We will not provide raw transcripts, tokens, hash fields, or verbose authentication logs. Please respond with supported API/Console procedures and evidence fields that can be recorded without secrets.

## Independent verification of the demonstrated Critical findings

| Finding | Independent result | Evidence and remaining boundary |
|---|---|---|
| SR-01 cross-household disclosure | **Corrected in the review working tree; emulator regression passes.** `getFamilyContext` now derives household selection from current child grants, omits internal household/classroom identifiers from the child projection, allowlists private medical/accommodation fields, and omits emergency contacts unless explicitly permitted. Multi-household and expired-grant assertions pass. | Direct rules deny unrelated reads, and the callable is organization-scoped. Broader multi-service archival/emergency projection work remains SR-10. |
| SR-03 caregiver service scope | **Corrected in the review working tree; emulator regression passes.** Issue, verify, replace, and final release use the current caregiver authorization. `getPickupContext` now filters each candidate through the same child/user/service/effective/expiry check. Wrong-service context returns no child; post-revocation release is denied. | Future-effective, expired, and replaced-authority coverage across every stage still needs a dedicated matrix. |
| SR-04 credential-free release | **Pass for the demonstrated fail-closed path.** An administrator’s manual exception without a current credential/guardian path is rejected and creates no release. Final authorization is checked transactionally against current attendance, restriction, grant, credential, version, and verification state. | This does not solve physical adult identity (SR-13) or justify a new manual bypass. |

These results are independent of the earlier audit’s passing claims: existing tests were supplemented with hidden-field, wrong-service, wrong-classroom, organization/role, revoked-staff, late-response, concurrent-release, and redaction assertions.

## Authorization projections

The new classroom roster callable is transactionally organization-scoped, checks active membership and `attendance.read`, requires assigned classroom access for non-admin staff, checks service classroom configuration, and returns only `childId`, `preferredName`, `classroomId`, `state`, and `revision`. The new regression inspected the actual returned object, rejects a parent, rejects an assigned-but-not-configured classroom, and rejects a revoked staff member.

Family and pickup callable projections were inspected for route/query/payload manipulation. Organization IDs are validated and membership/grants are re-read server-side; no caller-supplied filter can expand the returned set. Direct Firestore rules continue to deny teacher/volunteer child-profile access and scope attendance reads by assigned classroom. Callable invocation cannot bypass those checks.

Residual projection defects remain:

- Direct `/classrooms/{classroomId}` reads are broader than the server roster projection for active members, exposing classroom metadata to members who may not be assigned to that classroom. Luna must narrow classroom metadata rules or replace the read with an explicitly minimal, assigned projection.
- `transferAttendance` updates the attendance classroom but not `child.activeClassroomId`. Rules, storage, archival, and emergency code still consult that independent field. This is a confirmed SR-10 architectural defect, not fixed by filtering the roster callable.
- Emergency contact, medical minimization, archive guards, household sibling ordering, concurrent services, and active-emergency transitions require the SR-10 design/test assignment below.

## Shared-device protection

The review confirmed a central session generation boundary, cleanup of application-scoped local/session keys, remounting of portal content on boundary changes, auth/membership revocation cleanup, late-response suppression in the family/pickup flows, camera stream cleanup on unmount, and live classroom roster clearing after membership revocation. The 42 preview browser tests and 8 live-emulator browser cases passed; the live cases specifically proved sign-out pickup cleanup, offline credential hiding, and a delayed credential response cannot restore revoked private state.

Not established: parent→administrator or administrator→parent switching across every module, organization switching, bfcache/history navigation, refresh with stale React state, outstanding requests in every screen, all Firestore subscriptions, idle timeout/lock, service-worker behavior after authorization change, and physical shared-device behavior. The current service worker caches only the offline shell/icon and does not cache operational API data, but that source observation is not a browser persistence test. SR-11 remains High/partial.

## Service lifecycle and retry recovery

Scheduled activation is transactionally idempotent for duplicate executions and uses bounded instance processing. Closure blocks active attendance and pending correction states. Transfer checks service date/age/classroom eligibility in the current callable path, and stable staff checkout keys plus final state checks protect the demonstrated release path.

The following remain confirmed or unverified:

- A missed scheduler execution after a service’s close boundary can leave a scheduled instance unactivated; activation needs an explicit missed-window policy.
- DST gap/fold behavior, local service-date birthday boundaries, late-arrival policy enforcement, and transfer-policy parity across every entry point are not independently demonstrated.
- Service cancellation and closure races need a broader concurrent state-machine test.
- Most operation stores still do not uniformly bind actor, command, and payload hash. A successful commit followed by a lost response can lead a client that generates a new UUID to lose the authoritative outcome. Pickup/final release is stronger, but SR-16 remains partial.
- No result was treated as proof of transaction success or failure; all consequential outcomes require durable record inspection in the proposed follow-up tests.

## Finding-by-finding independent determination

Original descriptions and acceptance criteria were taken from `docs/security-review-v0.9.5.md`; severity is preserved.

| ID | Severity | Independent determination | Remaining requirement |
|---|---|---|---|
| SR-01 | Critical | Original disclosure is reproducible in the old behavior; focused projection correction and emulator regression now pass. | Release the correction and retain multi-household/future/expiry/concurrent coverage. |
| SR-02 | High | Current rules require current relationship authority for household/assistance reads; existing rules suite passes. | Add any missing cross-module revocation matrix to the next rules checkpoint. |
| SR-03 | Critical | Wrong-service caregiver context was a newly confirmed residual and is corrected; issue/verify/replace/final release recheck current scope. | Expand expiry/future/replacement tests and obtain caregiver policy acceptance. |
| SR-04 | Critical | Credential-free administrative release remains fail-closed in source and emulator tests. | Keep manual bypass disabled until a separately approved policy/workflow exists. |
| SR-05 | High | Target authority, stale revision, grant version, and generic consent boundaries are enforced in current source/tests. | Add explicit malformed-contact and consent-negative tests. |
| SR-06 | High | Demonstrated closed-service and authorized-late-release paths pass. | Add closure/arrival/correction interleavings and retain SR-14 lifecycle gate. |
| SR-07 | High | Multi-child caregiver creation/revocation reads before writes and passes integration coverage. | Preserve atomicity regression in CI. |
| SR-08 | High | Current headcount review binds independent reviewer/revision and rejects partial projections in tested paths. | Test oversized, feature-disabled, and closure-concurrent cases. |
| SR-09 | High | Issuer authority/version and current account checks are present; demoted issuer case is covered. | Add disabled/unverified/expired invitation variants. |
| SR-10 | High | Residual stale `activeClassroomId`, direct classroom metadata overread, archive/emergency projection drift remain reproducible by source inspection. | Luna architecture/remediation assignment; blocks kiosk and production. |
| SR-11 | High | Session-boundary mitigation is real and live pickup revocation cleanup passes, but coverage is not module-complete. | Complete shared-device/browser lifecycle and idle policy verification. |
| SR-12 | High | MFA/recovery protections are not independently proven and require provider/operator decision. | Owner/provider design, enrollment/recovery test, and session invalidation evidence. |
| SR-13 | High | Bearer credential limitation remains; software cannot establish physical adult identity. | Safeguarding policy and supervised physical rehearsal. |
| SR-14 | High | Scheduled/transfer changes are partial; missed activation, DST, late policy, and parity gaps remain. | Luna lifecycle assignment plus deployed scheduler evidence. |
| SR-15 | Medium | Birth-date type mismatch is corrected and covered by existing tests. | Preserve both supported legacy representations until migration. |
| SR-16 | Medium | Staff checkout binding is stronger, but operation-key coverage is inconsistent across consequential commands. | Common idempotency envelope and lost-response matrix. |
| SR-17 | Medium | Route guard/source issue is corrected in current source, but connected role acceptance is still unperformed. | Supported-browser role workflow and structured family-change acceptance. |
| SR-18 | Medium | Recovery runbook exists but no restoration, IAM, monitoring, retention, or abuse exercise was performed. | Isolated restore/recovery exercise and operator infrastructure review. |
| SR-19 | Informational | App Check enforcement and emulator/package negative behavior are evidenced; normal supported-browser attestation is not. | Operator-run deployed positive/negative role acceptance. |
| SR-20 | Low | Invitation token retention and CI action pinning remain source-level hygiene gaps. | Hash/retention decision and commit pinning. |
| SR-21 | Informational | This report separates preview, emulator, deployed, App Check, and physical evidence; older claims remain historical. | Keep release documentation synchronized. |
| SR-22 | Informational | Incident categories are documented and sanitized, but containment, expiry/revocation, cloud activity, and provider disposition are not established. | Complete operator/provider register; do not close from this review. |

## Newly identified defects and focused corrections

1. `getFamilyContext` returned all child `householdIds` and `activeClassroomId`, and returned private-document fields without an emergency-contact permission check. The callable now retains internal household IDs only for server-side household filtering, returns an allowlist, and hides emergency contacts without explicit permission.
2. `getPickupContext` returned a temporary caregiver’s child whenever the child grant was current, even when the caregiver authorization excluded the selected service. The projection now applies `requireCaregiverScope` and preserves unexpected transaction errors.
3. The classroom roster projection accepted an assigned classroom without checking the service’s configured classroom list and could include inactive children. It now fails closed when the service configuration is missing, checks both constraints, and returns a minimal schema.
4. The pickup camera stream lacked guaranteed component-unmount cleanup. It now stops animation frames and media tracks on unmount.
5. The live classroom roster retained state after membership revocation. It now stops subscriptions and clears roles, rooms, service, names, rows, and errors.

These are focused application corrections, not an architectural resolution of SR-10 or SR-11.

## Diagnostic safety

The safe diagnostic failure helper is tested with synthetic canary strings in provider-failure and unknown-exception paths. It emits only a generic status/code, explicitly reports `secretsPrinted: false`, and never serializes the supplied error/message/request. The safe Auth inspector remains field-allowlisted and was not executed against the provider during this review because the assignment forbids retrieving access tokens.

## Deployed role and App Check acceptance

The exact merged follow-up release is deployed as App Hosting rollout `build-2026-12-08-003`; Functions, Firestore rules/indexes, and Storage rules were deployed from the same release checkpoint. Non-sensitive HTTP smoke returned 200 for `/sign-in`, `/operations`, and `/families/changes`. This confirms delivery only.

Performed: non-sensitive staging route smoke from the prior checkpoint and isolated emulator/browser role workflows. Those establish HTTP reachability and emulator behavior only.

Not performed: authenticated deployed role verification through a normal supported browser, positive deployed App Check attestation, negative/replay App Check checks on the deployed callable surface, or physical-device acceptance. No debug App Check token was created or used, and enforcement was not disabled. No reusable credential was brought into model context or ordinary terminal output.

Operator acceptance procedure:

1. Use the existing protected synthetic-account procedure from an authorized operator workstation; do not paste or record passwords in chat, terminal output, screenshots, or tickets.
2. Use a supported non-headless browser and a fresh private profile for each role. Record only role, browser/device, commit/rollout, route, and pass/fail.
3. Verify owner/admin, teacher, volunteer, parent, caregiver, restricted, and pending navigation against the expected acceptance matrix. Parent/caregiver must see only authorized children; staff must see only assigned rooms/services; revoked membership must lose access.
4. Exercise only synthetic callable workflows with explicit stop conditions: issue/replace/revoke pickup, denied wrong-service/wrong-room access, final release recheck, and no credential-free release.
5. Verify normal-provider App Check success and denied/missing/replayed behavior through the supported client path. Do not use debug bypasses. Stop and escalate any authentication or App Check error rather than collecting raw responses.
6. Perform the physical/policy steps separately: receiving-adult identity, printed/copied credential, camera, tablet, printer, and recovery procedure.

## MFA, recovery, and restoration

Existing protections are verified email, UID-based membership/grant checks, current membership/grant versions, revocation checks, App Check enforcement outside emulators, and fail-closed recovery in the callable paths. Missing controls are privileged MFA enrollment/enforcement, recovery-channel ownership and compromise response, provider/email-linking change handling, documented session invalidation, and a complete operator recovery drill.

Firebase/provider configuration decisions remain external: which owner/admin roles require MFA, what recovery fallback is allowed, who can reset or restore, and whether provider MFA/reCAPTCHA/SMS usage introduces additional service or usage cost. No cost or configuration change is assumed by this review.

Recovery failure scenarios include loss of the last owner, compromised recovery email, disabled provider account, stale sessions after recovery, failed email delivery, partial Firestore/Storage restore, stale guardian/caregiver versions, and service state restored without corresponding release evidence.

The backup/restore runbook correctly requires isolated restore first, rules/index deployment before reads, membership/grant reconciliation, credential/session invalidation, and preservation of release/audit evidence. It remains documentation-only. No isolated restoration exercise was performed in this checkpoint, no staging records were overwritten, and no additional billable infrastructure was created. A synthetic emulator restore comparison is still required before restoration readiness can be claimed.

## Readiness determinations

| Scope | Determination | Basis and blockers |
|---|---|---|
| Continued synthetic development | **Allowed, security-focused only.** | Local/emulator tests, rules, callable, preview/live browser checks, builds, and redaction tests pass. Keep synthetic data and preserve App Check/authorization controls. |
| Controlled synthetic staging rehearsal | **Conditionally allowed, not yet accepted.** | Use only existing synthetic accounts and operator-controlled browser procedure. Deployed role/App Check, lifecycle, recovery, and physical evidence remain outstanding. |
| Kiosk and printing development | **Deferred/not approved.** | No new Critical finding is not sufficient. SR-10 projection drift, SR-11 shared-device gaps, SR-14 lifecycle gaps, SR-16 retry recovery, SR-13 physical identity, and physical acceptance remain open. No kiosk/printing work was started. |
| Introduction of real family records | **Not approved.** | SR-12, SR-13, SR-18, SR-19, SR-20, SR-22, physical acceptance, and restoration readiness remain open. |
| Live children’s ministry operations | **Not ready.** | The review is not production certification; provider/operator incident disposition, normal App Check roles, MFA/recovery, service lifecycle, shared-device, physical release, monitoring, and restore evidence are incomplete. |

## Exact remediation assignments and priorities

1. **Luna — SR-10 High, first priority.** Design per-service minimal roster/private projections; remove direct classroom metadata overread; make archive guards inspect all active attendance; reconcile `activeClassroomId` or retire it as an authority source; define emergency arrival/transfer/release semantics; add multi-service, concurrent transfer, emergency, archive, sensitive-record, medical-minimization, and direct-rule/callable tests.
2. **Luna — SR-11 High, first priority.** Complete one session-boundary service for every live module, bfcache/history/refresh handling, subscription teardown, delayed-request invalidation, organization switching, idle lock, service-worker review, and cross-role shared-device tests.
3. **Luna — SR-14 High.** Implement an explicit scheduled-service activation state machine with missed-run policy, DST/local-date rules, late-arrival policy, cancellation/closure races, and transfer-entry-point parity; add deployed scheduler evidence without destructive staging actions.
4. **Luna — SR-16 Medium.** Introduce a common actor/command/payload-hash operation envelope, durable client retry keys, authoritative outcome lookup, same-key mismatch rejection, and commit-with-lost-response tests for every consequential callable.
5. **Project owner/Firebase operator — SR-22 and SR-12.** Complete the action register, obtain provider guidance, decide MFA/recovery policy, and retain sanitized evidence. Do not use the failed rotation as containment evidence.
6. **Project owner/operations — SR-13/SR-18/SR-19/SR-20.** Approve adult identity and exception policy, perform isolated restore/IAM/monitoring review, complete normal-browser App Check acceptance, and resolve invitation retention/CI pinning.
7. **Release management.** Commit the focused corrections only after the verification checks are retained, open a focused PR, merge under existing authorization, tag a meaningful follow-up release, and deploy Functions/rules only if the release is required for staging verification. Do not change privileged cloud configuration.

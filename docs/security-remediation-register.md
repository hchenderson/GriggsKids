# Security remediation register

## Final security release checkpoint — 2026-12-16

The SR-20 invitation-token retention correction is merged in `121d511d8aa4e95faa5415db277f9ba58b79adf3`, deployed in `v0.11.2-final-security-release`, and regression-tested. CI action references are pinned to immutable SHAs. This does not close any operator, provider, physical, or policy acceptance gate. SR-22 remains the separate original provider incident and must not be conflated with the contained synthetic-password event.

## Phase VI software-closure slice — 2026-12-15

The focused SR-20 remediation is prepared on branch `fix/sr20-invitation-retention` from the public-safe merged baseline. Staff invitation creation now returns the one-time token only in the original response; the idempotency record stores no token, replay/status recovery cannot rediscover it, and the interface instructs an administrator to cancel and reissue when the token is unavailable. Acceptance, cancellation, and expiry delete the invitation secret document. The callable integration regression asserts token-free operation records and terminal secret deletion. Existing CI actions are pinned to reviewed immutable SHAs with version comments; no workflow trigger, permission scope, deployment secret, or deployment behavior was broadened.

Local evidence for this slice: 81 unit tests, 47 callable emulator workflows on isolated ports, typecheck, lint, and Functions packaging passed. The first integration attempt was blocked before test execution by the already-running emulator on port 8080; no unrelated process was stopped. The rerun used isolated loopback ports and passed 47/47. CI and independent review remain required before changing the finding to remediated.

Updated 2026-12-08 for the final Priority 1 software-remediation checkpoint. The source review is [security-review-v0.9.5.md](security-review-v0.9.5.md); this register records the current implementation status without treating automated evidence or HTTP smoke as physical or deployed role acceptance.

## Independent verification checkpoint — v0.9.9 — 2026-12-08

The focused independent review is recorded in [security-verification-v0.9.9.md](security-verification-v0.9.9.md). Source and synthetic emulator verification independently confirmed the software boundaries for SR-10, SR-11, SR-14, and SR-16. A concrete legacy attendance-correction idempotency gap was corrected during review: proposal replays now bind the actor and canonical request hash, and review operations now persist an actor/command/hash-bound operation record. The corrected callable suite passed 40/40. No Critical safeguard regressed. Normal supported-browser App Check, authenticated staging roles, physical devices/release/emergency procedures, operator/provider findings, and SR-22 remain separate open gates.

The reviewed correction is merged in application commit `28a5cd3` by PR #46, tagged `v0.9.10-priority1-independent-verification`, with Firebase Functions deployed and App Hosting rollout `build-2026-12-08-005` succeeded. Staging route smoke returned HTTP 200; this does not close authenticated role or App Check acceptance.

The documented legacy emergency and attendance-correction field-bound records are compatibility/maintainability limitations, not demonstrated authorization bypasses. A non-destructive versioned migration is deferred; no historical records were rewritten. The client recovery matrix confirms server-safe exact-request retries but records the absence of a common bounded status lookup and explicit outcome-unknown UI. This blocks live operational acceptance, not synthetic kiosk software development.

## Final Priority 1 software-remediation checkpoint — 2026-12-08

Application commit `d886b41` is merged by PR #44, tagged `v0.9.9-final-priority1-remediation`, and deployed as App Hosting rollout `build-2026-12-08-004`. Firebase rules/indexes, Storage rules, and Functions deployed from the same source. This slice addresses the independently actionable portions of SR-10, SR-11, SR-14, and SR-16: classroom reads now use a minimal authorized callable projection; transfer and archive operations track authoritative physical attendance; emergency mode blocks ordinary physical attendance changes until each child is accounted for; session boundaries clear private client state across auth, membership, bfcache, inactivity, and service-worker cleanup; missed scheduled activation is recoverable and server-authoritative; service-date age and late-arrival rules are shared by arrival and transfer; and consequential retry records bind actor, command, and canonical payload hashes across the updated operation stores.

Final evidence for this slice: 44 unit, 34 rules, 40 callable emulator, and 42 preview browser/axe tests, all six CI checks, typecheck, lint, production build, Functions packaging, and non-sensitive staging smoke. Staging App Check, deployed role acceptance, physical devices, and operator/provider items remain separate gates.

## Independent verification checkpoint — 2026-12-08

The independent review is recorded in [security-verification-v0.9.7.md](security-verification-v0.9.7.md). Baseline source review was performed against application commit `9ba1003` and documentation checkpoint `18bd20f`; focused corrections are committed as follow-up application commit `9b4a347`, merged by PR #43 as `cf343a6`, tagged `v0.9.8-security-verification`, and deployed as rollout `build-2026-12-08-003`. The review found and corrected two projection residuals: `getFamilyContext` no longer returns unrelated household/classroom identifiers or unpermitted private fields, and `getPickupContext` now enforces temporary-caregiver service scope. A minimal roster projection also gained service-classroom and active-child checks.

Current independent evidence is 44 unit, 34 rules, 40 callable emulator, 42 preview browser/axe, and 8 live-emulator browser cases, plus typecheck, lint, production build, Functions packaging, and synthetic diagnostic-redaction tests. SR-10, SR-11, SR-14, and SR-16 remain partial; SR-12, SR-18, and SR-20 remain open; SR-13 and SR-19 remain external acceptance items; SR-22 remains open pending operator/provider disposition. No credential, raw authentication evidence, or privileged cloud configuration was accessed or changed.

## SR-22 — sensitive authentication configuration in review evidence

Status: **Partially contained; awaiting operator/provider intervention.** This finding is not resolved merely because the repository is clean.

Controlled local inspection found protected local access manifests and an ignored emulator log, all inspected by metadata and allowlisted field-name checks only. The original review incident exposed Firebase Authentication/Identity Platform `hashConfig` metadata. During containment, the first Admin SDK rotation attempt also emitted a short-lived operator access-token category and one newly generated synthetic replacement-password category in a raw exception before the provider rejected the update. The attempted update failed before any Auth user or local manifest changed; no individual password hash or salt, OAuth credential, service-account key, or pickup secret was found in the inspected repository, local access files, or ordinary logs, and no values are reproduced here. The affected scope is the synthetic staging project `griggskids-abe36`; `demo-griggs-kids-local` is isolated.

Containment completed:

- Added `npm run inspect:auth-safe -- --project=griggskids-abe36`, which requests only an allowlisted provider-metadata field set and emits no credentials.
- Added `npm run rotate:staging-test-credentials -- --project=griggskids-abe36 --confirm`, which requires the protected synthetic staging manifest, generates replacement passwords in memory, revokes refresh tokens, and reports counts only.
- Enabled the existing Identity Toolkit API for the authorized staging project. The provider still rejects the current Admin SDK update path; no staging password or local manifest was changed by the failed attempt.
- Sanitized the rotation command's failure path so provider exceptions cannot print request headers or credential material.
- Treat the failed command output as sensitive incident evidence. The printed access token was short-lived and the generated password was never accepted by Auth; neither was committed or uploaded. The command now emits only a generic provider error.
- No transcript was uploaded, no authentication export was requested, and no hash configuration was changed.

Operator/provider follow-up:

1. From an authorized local shell, verify that Identity Toolkit is enabled for `griggskids-abe36` and that the operator identity has ordinary Firebase Authentication user-management permission. Do not grant `firebaseauth.configs.getHashConfig` or request password-hash fields.
2. Retry the rotation command from the protected checkout. Inspect counts only; do not enable verbose HTTP or SDK debugging.
3. If the provider continues to reject the Admin SDK update, reset the eight synthetic staging passwords in Firebase Console Authentication and revoke their refresh tokens using the supported user-management path. Do not export users or authentication configuration.
4. Treat the original review transcript and any local diagnostic artifacts as sensitive evidence. Restrict access and retention under the project owner's incident policy; do not upload them to another service.
5. Confirm that no custom IAM binding grants access to Firebase password-hash configuration. Keep the project on supported provider behavior.
6. Because the containment command output included a short-lived operator access-token category, allow it to expire and, if incident policy requires, revoke/re-authenticate the local `gcloud` user credential. Do not expose or paste the token while doing so.

The provider-supported guidance is to limit hash-configuration access to tightly controlled identities and to revoke refresh tokens when user credentials may be affected. Firebase-managed hash parameters are not a supported application setting. SR-22 blocks production activation and remains an operator/provider item; it does not block focused synthetic staging development.

## External, policy, and physical acceptance register

| Finding | Required operator action / responsible party | Prerequisite and acceptance evidence | Blocks kiosk? | Blocks production? |
|---|---|---|---|---|
| SR-12 | Project owner and Firebase operator decide on Firebase-supported MFA/recovery configuration for owners and consequential staff; document lost-device and compromised-account recovery. | Provider-supported capability/cost confirmation, enrolled synthetic admin test, recovery test that does not transfer authority, and sanitized evidence. | No | Yes |
| SR-13 | Church safeguarding owner approves receiving-adult identity and exceptional-release procedure; ministry staff perform the supervised rehearsal. | Approved procedure, physical adult-identity exercise, copied/forwarded-pass test, and release audit evidence. | No | Yes |
| SR-18 | Project owner verifies backups, IAM, monitoring, retention, and performs the documented isolated restoration rehearsal. | Backup inventory, restore order/results, post-restore authorization and attendance/pickup integrity checks; no staging overwrite. | No | Yes |
| SR-19 | Firebase operator completes normal supported-browser App Check role acceptance. | Supported browser/device attestation, authenticated role workflow, and denial evidence for missing/invalid/replayed attestation. | No | Yes |
| SR-20 | Project owner completes invitation-token retention and CI-action pinning review. | Sanitized retention/configuration evidence and green CI/security checks. | No | Yes |
| SR-22 | Project owner / Firebase Support handle the contained Auth configuration incident; do not submit the drafted request automatically. | Operator/provider disposition addressing access, token category, synthetic-account rotation, audit review, and artifact retention without exposing values. | No | Yes |

These items do not prevent kiosk software design or emulator development, but they do prevent production activation. Physical printer, camera, tablet, FCM, and supervised-release evidence are separate acceptance gates.

## Finding status

| ID | Severity | Current status | Remediation commit | Verification evidence | Remaining limitation / external dependency | Blocks kiosk? | Blocks production? |
|---|---|---|---|---|---|---|---|
| SR-01–SR-09 | Critical/High | Prior remediations verified; SR-01/SR-03 focused projection corrections deployed | `6b86819` plus `cf343a6` | Current 44/34/40/42/8 synthetic regression suites and rollout `build-2026-12-08-003` | Broader lifecycle coverage remains | No | Yes until review gates close |
| SR-10 | High | Independently verified software boundary; partially remediated for acceptance | `d886b41` plus v0.9.9 focused review correction | Authorized classroom projection, narrowed classroom rules, transfer/archival guards, emergency attendance guard, 34 rules and 40 callable workflows | Deployed role/physical emergency acceptance and broader operational projection review remain | No | Yes |
| SR-11 | High | Independently verified synthetic boundary; partially remediated for acceptance | `d886b41` | Session generation, bfcache/visibility boundary, inactivity lock, private-state cleanup, service-worker cache message, 42 browser/axe tests | Supported-browser and physical shared-device verification remains; every future live module must use the boundary | No | Yes |
| SR-12 | High | Open; awaiting provider/operator decision | — | Provider capability reviewed; no unsafe recovery bypass added | MFA/recovery configuration and physical enrollment/recovery procedure require operator/provider decision | No | Yes |
| SR-13 | High | Awaiting physical acceptance/policy | `9ba1003` | Software requires full credential plus receiving-adult confirmation; procedure documented | Church must approve adult identity and exceptional-release procedure; physical rehearsal outstanding | No | Yes |
| SR-14 | High | Independently verified server boundary; partially remediated for acceptance | `d886b41` | Recoverable due-service activation, shared service-date eligibility, late-arrival policy enforcement, transfer parity, and 40 callable workflows | DST boundary breadth and deployed scheduler evidence remain | No | Yes |
| SR-15 | High | Remediated and regression-tested | `6b86819` | Prior CI/security suites; current regression suite | Independent re-verification remains separate | No | Yes until release review |
| SR-16 | Medium | Independently verified server replay boundary; partially remediated for acceptance | `d886b41` plus v0.9.9 focused review correction | Canonical actor/command/payload hash binding, correction-review operation binding, concurrency coverage, and 40 callable workflows | Legacy emergency records remain field-bound; response-loss UI recovery remains an acceptance gate | No | Yes |
| SR-17 | Medium | Source route correction verified; connected acceptance remains open | `9ba1003` | Route allowlist, server projections, 42 browser/axe checks | Supported-browser role and structured family-change workflow remain | No | Yes until acceptance |
| SR-18 | Medium | Open; operator follow-up | `9ba1003` | Recovery runbook added; no destructive restore performed | Usable backup/restore rehearsal, IAM review, logging/retention and monitoring remain | No | Yes |
| SR-19 | Informational | Awaiting independent verification | — | App Check boundary suite rejects missing/invalid/replayed attestations | Normal supported-browser App Check acceptance remains open | No | Yes until acceptance |
| SR-20 | Low | Remediated and regression-tested; physical/operator acceptance remains | `121d511d8aa4e95faa5415db277f9ba58b79adf3` / PR #84 / `v0.11.2-final-security-release` | Required CI, CodeQL, source/secret scan, 86 current unit tests, and deployed backend verification; invitation replay/status records are token-free, terminal secret records are removed, and workflow actions are pinned to immutable SHAs | Invitation acceptance/expiry/revocation must still be exercised in the owner’s deployed role session if required by launch policy | No | Yes until acceptance |
| SR-21 | Informational | Remediated and regression-tested | `9ba1003`, `013a11a` | Handoff, module, traceability, deployment and register checkpoints corrected | Future review may identify stale claims | No | No |
| SR-22 | Informational | Partially contained; awaiting operator/provider | `9ba1003` | Safe inspector/rotation tooling and redacted local inspection; provider rejection and separate failed-command output exposure recorded | Operator must rotate synthetic accounts, assess the short-lived operator token under incident policy, or obtain provider-supported disposition; incident evidence remains sensitive | No | Yes |

## Readiness

- Continued focused feature development: **Allowed in synthetic local/emulator and staging scope.**
- Kiosk and printing development: **May proceed under synthetic-only local/emulator conditions after this completed verification checkpoint.**
- Controlled synthetic staging rehearsal: **Allowed only with synthetic accounts and explicit acceptance evidence labels.**
- Live ministry operations: **Not ready.** SR-12, SR-18, SR-19, SR-22 and physical/policy gates remain open.

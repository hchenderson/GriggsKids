# Security remediation register

Updated 2026-12-08 for `v0.9.7-security-remediation` (`9ba1003`, PR #39, rollout `build-2026-12-08-002`). The source review is [security-review-v0.9.5.md](security-review-v0.9.5.md); this register records the current implementation status without treating automated evidence or HTTP smoke as physical or deployed role acceptance.

## Independent verification checkpoint — 2026-12-08

The independent review is recorded in [security-verification-v0.9.7.md](security-verification-v0.9.7.md). Baseline source review was performed against application commit `9ba1003` and documentation checkpoint `18bd20f`; focused corrections are committed as follow-up application commit `9b4a347` and require their own PR/release/deployment evidence. The review found and corrected two projection residuals: `getFamilyContext` no longer returns unrelated household/classroom identifiers or unpermitted private fields, and `getPickupContext` now enforces temporary-caregiver service scope. A minimal roster projection also gained service-classroom and active-child checks. These corrections are not attributed to `9ba1003` until merged and deployed.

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

## Finding status

| ID | Severity | Current status | Remediation commit | Verification evidence | Remaining limitation / external dependency | Blocks kiosk? | Blocks production? |
|---|---|---|---|---|---|---|---|
| SR-01–SR-09 | Critical/High | Prior remediations verified; SR-01/SR-03 focused projection corrections pending follow-up release | `6b86819` plus `9b4a347` | Current 44/34/40/42/8 synthetic regression suites | Follow-up release/deployment and broader lifecycle coverage | No | Yes until release review |
| SR-10 | High | Partially remediated | `9ba1003` | Scoped roster callable, child/profile rule tests, 34 rules and 39 callable tests | Physical-attendance projection drift and emergency snapshot parity remain; deployed role verification needed | No | Yes |
| SR-11 | High | Partially remediated | `9ba1003` | Session-boundary code, 42 browser/axe checks, account-switch cleanup path | Deployed/browser and service-worker persistence review remains | No | Yes |
| SR-12 | High | Open; awaiting provider/operator decision | — | Provider capability reviewed; no unsafe recovery bypass added | MFA/recovery configuration and physical enrollment/recovery procedure require operator/provider decision | No | Yes |
| SR-13 | High | Awaiting physical acceptance/policy | `9ba1003` | Software requires full credential plus receiving-adult confirmation; procedure documented | Church must approve adult identity and exceptional-release procedure; physical rehearsal outstanding | No | Yes |
| SR-14 | High | Partially remediated | `9ba1003` | Idempotent scheduled activation and transfer policy checks; 39 callable tests | DST/late-policy breadth and deployed scheduler evidence remain | No | Yes |
| SR-15 | High | Remediated and regression-tested | `6b86819` | Prior CI/security suites; current regression suite | Independent re-verification remains separate | No | Yes until release review |
| SR-16 | Medium | Partially remediated | `9ba1003` | Stable staff checkout operation keys; 39 callable and 42 browser tests | Full operation-key matrix and response-loss tests for every consequential command remain | No | Yes |
| SR-17 | Medium | Source route correction verified; connected acceptance remains open | `9ba1003` | Route allowlist, server projections, 42 browser/axe checks | Supported-browser role and structured family-change workflow remain | No | Yes until acceptance |
| SR-18 | Medium | Open; operator follow-up | `9ba1003` | Recovery runbook added; no destructive restore performed | Usable backup/restore rehearsal, IAM review, logging/retention and monitoring remain | No | Yes |
| SR-19 | Informational | Awaiting independent verification | — | App Check boundary suite rejects missing/invalid/replayed attestations | Normal supported-browser App Check acceptance remains open | No | Yes until acceptance |
| SR-20 | Low | Open | — | No token value collected; source review remains the evidence | Invitation-token retention and CI action pinning remain | No | Yes |
| SR-21 | Informational | Remediated and regression-tested | `9ba1003`, `013a11a` | Handoff, module, traceability, deployment and register checkpoints corrected | Future review may identify stale claims | No | No |
| SR-22 | Informational | Partially contained; awaiting operator/provider | `9ba1003` | Safe inspector/rotation tooling and redacted local inspection; provider rejection and separate failed-command output exposure recorded | Operator must rotate synthetic accounts, assess the short-lived operator token under incident policy, or obtain provider-supported disposition; incident evidence remains sensitive | No | Yes |

## Readiness

- Continued focused feature development: **Allowed in synthetic local/emulator and staging scope.**
- Kiosk and printing development: **Deferred until this remediation checkpoint and independent verification are complete.**
- Controlled synthetic staging rehearsal: **Allowed only with synthetic accounts and explicit acceptance evidence labels.**
- Live ministry operations: **Not ready.** SR-12, SR-18, SR-19, SR-22 and physical/policy gates remain open.

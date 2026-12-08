# Security remediation register

Updated 2026-12-08 for `v0.9.7-security-remediation` (`9ba1003`, PR #39, rollout `build-2026-12-08-002`). The source review is [security-review-v0.9.5.md](security-review-v0.9.5.md); this register records the current implementation status without treating automated evidence or HTTP smoke as physical or deployed role acceptance.

## SR-22 — sensitive authentication configuration in review evidence

Status: **Partially contained; awaiting operator/provider intervention.** This finding is not resolved merely because the repository is clean.

Controlled local inspection found protected local access manifests and an ignored emulator log, all inspected by metadata and allowlisted field-name checks only. The incident category documented in the review is Firebase Authentication/Identity Platform `hashConfig` metadata. No individual password hashes or salts, authentication tokens, OAuth credentials, service-account keys, or pickup secrets were found in the inspected repository, local access files, or ordinary logs, and no such values are reproduced here. The affected scope is the synthetic staging project `griggskids-abe36`; `demo-griggs-kids-local` is isolated.

Containment completed:

- Added `npm run inspect:auth-safe -- --project=griggskids-abe36`, which requests only an allowlisted provider-metadata field set and emits no credentials.
- Added `npm run rotate:staging-test-credentials -- --project=griggskids-abe36 --confirm`, which requires the protected synthetic staging manifest, generates replacement passwords in memory, revokes refresh tokens, and reports counts only.
- Enabled the existing Identity Toolkit API for the authorized staging project. The provider still rejects the current Admin SDK update path; no staging password or local manifest was changed by the failed attempt.
- Sanitized the rotation command's failure path so provider exceptions cannot print request headers or credential material.
- No transcript was uploaded, no authentication export was requested, and no hash configuration was changed.

Operator/provider follow-up:

1. From an authorized local shell, verify that Identity Toolkit is enabled for `griggskids-abe36` and that the operator identity has ordinary Firebase Authentication user-management permission. Do not grant `firebaseauth.configs.getHashConfig` or request password-hash fields.
2. Retry the rotation command from the protected checkout. Inspect counts only; do not enable verbose HTTP or SDK debugging.
3. If the provider continues to reject the Admin SDK update, reset the eight synthetic staging passwords in Firebase Console Authentication and revoke their refresh tokens using the supported user-management path. Do not export users or authentication configuration.
4. Treat the original review transcript and any local diagnostic artifacts as sensitive evidence. Restrict access and retention under the project owner's incident policy; do not upload them to another service.
5. Confirm that no custom IAM binding grants access to Firebase password-hash configuration. Keep the project on supported provider behavior.

The provider-supported guidance is to limit hash-configuration access to tightly controlled identities and to revoke refresh tokens when user credentials may be affected. Firebase-managed hash parameters are not a supported application setting. SR-22 blocks production activation and remains an operator/provider item; it does not block focused synthetic staging development.

## Finding status

| ID | Severity | Current status | Evidence / limitation | Blocks kiosk? | Blocks production? |
|---|---|---|---|---|---|
| SR-01–SR-09 | Critical/High | Remediated and regression-tested | `v0.9.6-security-hardening`, prior CI and security suites; independent re-verification remains separate | No | Yes until release review |
| SR-10 | High | Partially remediated | Server classroom roster projection and staff child-document isolation added; physical-attendance projection drift and emergency snapshot parity remain | No | Yes |
| SR-11 | High | Partially remediated | Session-boundary remount and app-key cleanup added; deployed/browser and service-worker persistence review remains | No | Yes |
| SR-12 | High | Open; awaiting provider/operator decision | MFA and recovery posture require supported Firebase configuration and physical enrollment/recovery procedures | No | Yes |
| SR-13 | High | Awaiting physical acceptance/policy | Software requires credential plus receiving-adult confirmation; church identity-verification procedure is documented separately | No | Yes |
| SR-14 | High | Partially remediated | Idempotent scheduled activation and transfer-policy checks added; DST/late-policy and deployed scheduler evidence remain | No | Yes |
| SR-15 | High | Remediated and regression-tested | Included in `v0.9.6-security-hardening`; independent re-verification remains separate | No | Yes until release review |
| SR-16 | Medium | Partially remediated | Staff checkout retries now reuse operation keys; full operation-key matrix and response-loss tests remain | No | Yes |
| SR-17 | Medium | Remediated and regression-tested | Live route allowlist and server projections added; connected role acceptance remains open | No | Yes until acceptance |
| SR-18 | Medium | Open; operator follow-up | Recovery runbook added; usable backup/restore rehearsal and IAM/logging review remain | No | Yes |
| SR-19 | Informational | Awaiting independent verification | Normal supported-browser App Check acceptance remains open | No | Yes until acceptance |
| SR-20 | Low | Open | Invitation-token retention and CI action pinning remain | No | Yes |
| SR-21 | Informational | Remediated and regression-tested | Checkpoint documentation corrected; independent review may still identify stale claims | No | No |
| SR-22 | Informational | Partially contained; awaiting operator/provider | See containment section above; no values reproduced | No | Yes |

## Readiness

- Continued focused feature development: **Allowed in synthetic local/emulator and staging scope.**
- Kiosk and printing development: **Deferred until this remediation checkpoint and independent verification are complete.**
- Controlled synthetic staging rehearsal: **Allowed only with synthetic accounts and explicit acceptance evidence labels.**
- Live ministry operations: **Not ready.** SR-12, SR-18, SR-19, SR-22 and physical/policy gates remain open.

# Production-readiness register

## Autonomous preparation checkpoint — 2026-12-16

The deployed v0.11.2 release now has a credential-safe headed role-acceptance runner (`npm run verify:staging-roles`) and a fail-closed, resumable production provisioning helper (`npm run provision:production`). The approved project `griggskids-production` was created and is ACTIVE, but billing remains disabled because the approved billing account rejected the project link with an account-level quota failure. No production service resources have been deployed and staging is unchanged. The merged executor now uses an explicit quota project and creates the approved project-scoped $1 monthly budget with 25/50/75/100% alerts after billing succeeds. These tools reduce routine owner effort but do not close physical, provider, MFA, policy, or production-authorization gates.

This register separates independently completed engineering from operator, provider, physical, policy, and production-authorization gates. Synthetic data only; no row closes from HTTP status or local emulator evidence alone.

Owner-reported physical evidence: the deployed iPhone parent experience passed all ten listed categories on the approved synthetic staging account. This is recorded as owner evidence, not independent App Check telemetry or complete child-release acceptance.

| Gate | Status | Responsible party | Evidence required / exact next action | Blocks initial live release? |
|---|---|---|---|---|
| Normal supported-browser App Check | Open — owner procedure prepared | Firebase operator + owner tester | Follow the sanitized procedure in `acceptance-testing.md`: correlate a low-risk authorized callable with verified App Check metrics/structured callable evidence, then run missing/invalid synthetic-attestation rejection without debug bypass or token capture. | Yes |
| Deployed role acceptance | Partially exercised — parent iPhone only | Owner + representative ministry testers | Complete the remaining owner, administrator, classroom staff, volunteer, restricted, pending, and caregiver role matrix in `acceptance-testing.md`; record authorized reads/actions, denied actions, sign-out, account switching, and revocation cleanup. | Yes |
| Authenticated roster/household projections | Open | Owner + assigned staff | Compare teacher/volunteer/parent/caregiver projections, then revoke access and reload; capture sanitized field-level evidence. | Yes |
| Owner-reported iPhone parent acceptance | Passed — owner reported, 10/10 categories | Owner | Safari sign-in, installed PWA launch, parent dashboard, family/child information, forms/consent, mobile pre-check-in, digital pickup pass, community feed, notification permission request, and sign-out/account switching all passed with no reported defects. | No — related gates remain open |
| iPhone/iPad and classroom tablet acceptance | iPhone parent portion passed; classroom tablet open | Ministry testers | Do not repeat the accepted iPhone parent sequence without a regression. Complete the classroom-tablet roster, arrival, headcount, emergency, camera/QR, and staff-release procedure in `acceptance-testing.md`; record device/OS/browser and sanitized screenshots. | Yes |
| Camera, QR, copied-pass identity, supervised release | Open | Safeguarding lead + staff | Run the approved physical identity and release rehearsal; short code alone must fail. Record audit evidence without credential contents. | Yes |
| Headcount, emergency, and outage drills | Open | Ministry leadership | Run synthetic Sunday rehearsal and approved paper/outage procedure; reconcile every supervised child before closure. | Yes |
| Administrative MFA and recovery | Open | Owner/Firebase operator | Configure and rehearse supported administrator protection and lost-device recovery without authority-transfer bypass. | Yes |
| Backup restoration rehearsal | Open | Owner/Firebase operator | Rehearse restore in isolation, verify rules/indexes/roles/attendance/releases, and document credential invalidation limitations. Do not overwrite staging. | Yes |
| FCM physical delivery | Open | Firebase operator + device tester | Register a synthetic device, send a controlled neutral test, revoke permission, and verify preference/revocation behavior. | Yes |
| Email provider configuration | Open / simulated only | Owner/operator | Keep the email adapter simulated until an approved provider and delivery policy exist; no purchase or real send is authorized. | Yes |
| Remaining outcome recovery | Partially implemented | Codex, then owner verification | Listed child-release, attendance, emergency, family-approval, service-closure, volunteer, consent, and migration commands have stable status recovery in local evidence. Legacy administrative writes retain server idempotency/revision checks but are not all on the common client helper; no child-release safety defect is demonstrated, but broader adoption remains production-gated. | Yes |
| SR-12, SR-13, SR-18, SR-19 | External/open | Assigned operator/provider/policy owners | Follow the existing remediation register acceptance criteria; do not mark resolved without provider/operator evidence. | Yes |
| SR-20 | Software remediated; deployed acceptance evidence open | Owner/operator | Invitation retention/replay correction is merged and deployed. If launch policy requires it, run the synthetic invitation accept/expire/revoke/replay scenario in the headed role session and record sanitized evidence. | Yes until the applicable acceptance evidence is attached |
| SR-22 | Open incident / provider follow-up | Owner + Firebase Support | Submit the already drafted sanitized support request only by owner decision; do not retrieve Auth hashing data, raw transcripts, tokens, or privileged configuration. | Yes |
| Ministry policy approval | Open | Church leadership | Approve copied-pass identity, custody exceptions, outage, emergency, retention, consent, and release procedures. | Yes |
| Planning Center transition authorization | Open | Owner + ministry leadership | Approve source export, mapping reviewer, dry run, backup, cutover authority, and rollback plan; no real connection/import yet. | Yes |
| Final production approval | Open | Church leadership + owner | Review all evidence, approve data/import/operations, and explicitly authorize production activation. | Yes |

## Prioritized owner/operator action checklist

1. **Supported deployed verification:** the owner or Firebase operator runs the normal non-headless browser App Check positive, missing, invalid, and replayed-attestation checks with synthetic accounts. Record only sanitized device, role label, timestamp, and outcome evidence.
2. **Classroom and release rehearsal:** ministry staff use the classroom-tablet and two-device procedures in `acceptance-testing.md`, including copied-pass identity judgment, credential revocation/expiry, duplicate release, connectivity loss, headcounts, and emergency discrepancy handling.
3. **Administrator protection:** the owner/Firebase operator selects and configures the approved Firebase-supported MFA/recovery path for consequential administrators, then rehearses lost-device recovery without transferring guardian, pickup, or owner authority.
4. **Recovery rehearsal:** the owner/Firebase operator restores synthetic data and required configuration in an isolated workspace, verifies rules/indexes/roles/attendance/releases, and records credential invalidation limitations. Do not overwrite staging.
5. **FCM and email gates:** the Firebase operator/device tester registers a synthetic device and records a neutral FCM delivery, preference change, revocation, and invalid-registration result. Keep email simulated unless the owner separately approves a provider and delivery policy.
6. **External findings:** the assigned owner/provider/policy parties follow the acceptance criteria in `security-remediation-register.md` for SR-12, SR-13, SR-18, SR-19, and SR-20. For SR-22, the owner decides whether to submit the already-drafted sanitized Firebase Support request; no protected Auth configuration, raw incident transcript, token, or privileged credential may be retrieved by this workflow.
7. **Safeguarding policy:** church leadership approves copied-pass identity checks, custody exceptions, emergency/outage procedures, retention, consent wording, and supervised release procedures, then records the approved policy versions used in rehearsal.
8. **Planning Center:** the owner and ministry leadership approve synthetic dry-run review, source-field mapping, backup, duplicate resolution, cutover authority, invitation/activation review, and compensating rollback before any real export or connection is considered.
9. **Final authorization:** leadership reviews the evidence register, confirms no real records or unauthorized messaging are present, and explicitly authorizes or rejects production activation.

## Readiness determination

- Continued synthetic development: **Ready.** The unified application is merged, CI-verified, and staging deployment is separately tracked.
- Controlled synthetic staging rehearsal: **Ready.** The terminal rollout and serving revision are confirmed; use only synthetic accounts and record deployed/App Check limitations.
- Kiosk/printing software development: **Permitted as a future synthetic-only milestone**, but physical printer operation remains unverified and deferred.
- Real family records: **Not ready.** Deployed role/App Check, physical safeguards, MFA/recovery, backup, policy, and provider gates remain open.
- Live children’s ministry operations: **Not ready.** All live-release gates above remain open.

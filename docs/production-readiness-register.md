# Production-readiness register

This register separates independently completed engineering from operator, provider, physical, policy, and production-authorization gates. Synthetic data only; no row closes from HTTP status or local emulator evidence alone.

| Gate | Status | Responsible party | Evidence required / exact next action | Blocks initial live release? |
|---|---|---|---|---|
| Normal supported-browser App Check | Open | Firebase operator + owner tester | In a supported non-headless browser, sign in with a synthetic role, complete one authorized callable, then verify missing/invalid attestation rejection without debug bypass. | Yes |
| Deployed role acceptance | Open | Owner + representative ministry testers | Execute the role matrix in `acceptance-testing.md`; record authorized reads/actions, denied actions, sign-out, account switching, and revocation cleanup. | Yes |
| Authenticated roster/household projections | Open | Owner + assigned staff | Compare teacher/volunteer/parent/caregiver projections, then revoke access and reload; capture sanitized field-level evidence. | Yes |
| iPhone/iPad and tablet acceptance | Open | Ministry testers | Follow Safari/PWA and classroom-tablet procedures in `acceptance-testing.md`; record device/OS/browser and sanitized screenshots. | Yes |
| Camera, QR, copied-pass identity, supervised release | Open | Safeguarding lead + staff | Run the approved physical identity and release rehearsal; short code alone must fail. Record audit evidence without credential contents. | Yes |
| Headcount, emergency, and outage drills | Open | Ministry leadership | Run synthetic Sunday rehearsal and approved paper/outage procedure; reconcile every supervised child before closure. | Yes |
| Administrative MFA and recovery | Open | Owner/Firebase operator | Configure and rehearse supported administrator protection and lost-device recovery without authority-transfer bypass. | Yes |
| Backup restoration rehearsal | Open | Owner/Firebase operator | Rehearse restore in isolation, verify rules/indexes/roles/attendance/releases, and document credential invalidation limitations. Do not overwrite staging. | Yes |
| FCM physical delivery | Open | Firebase operator + device tester | Register a synthetic device, send a controlled neutral test, revoke permission, and verify preference/revocation behavior. | Yes |
| Email provider configuration | Open / simulated only | Owner/operator | Keep the email adapter simulated until an approved provider and delivery policy exist; no purchase or real send is authorized. | Yes |
| Remaining outcome recovery | Partially implemented | Codex, then owner verification | Legacy administrative writes retain server idempotency/revision checks but are not all on the common client status-recovery helper; complete/verify before production. | Yes |
| SR-12, SR-13, SR-18, SR-19, SR-20 | External/open | Assigned operator/provider/policy owners | Follow the existing remediation register acceptance criteria; do not mark resolved without provider/operator evidence. | Yes |
| SR-22 | Open incident / provider follow-up | Owner + Firebase Support | Submit the already drafted sanitized support request only by owner decision; do not retrieve Auth hashing data, raw transcripts, tokens, or privileged configuration. | Yes |
| Ministry policy approval | Open | Church leadership | Approve copied-pass identity, custody exceptions, outage, emergency, retention, consent, and release procedures. | Yes |
| Planning Center transition authorization | Open | Owner + ministry leadership | Approve source export, mapping reviewer, dry run, backup, cutover authority, and rollback plan; no real connection/import yet. | Yes |
| Final production approval | Open | Church leadership + owner | Review all evidence, approve data/import/operations, and explicitly authorize production activation. | Yes |

## Readiness determination

- Continued synthetic development: **Ready.** The unified application is merged, CI-verified, and staging deployment is separately tracked.
- Controlled synthetic staging rehearsal: **Ready.** The terminal rollout and serving revision are confirmed; use only synthetic accounts and record deployed/App Check limitations.
- Kiosk/printing software development: **Permitted as a future synthetic-only milestone**, but physical printer operation remains unverified and deferred.
- Real family records: **Not ready.** Deployed role/App Check, physical safeguards, MFA/recovery, backup, policy, and provider gates remain open.
- Live children’s ministry operations: **Not ready.** All live-release gates above remain open.

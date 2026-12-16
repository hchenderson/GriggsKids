# Automated acceptance — v0.11.2

## Scope

This document records the safe automation prepared after the final security release. It does not convert simulated or browser evidence into physical acceptance.

### Available automation

- `npm test` covers domain, authorization, idempotency, recovery, notification, migration, and safety regressions.
- `npm run test:rules` covers Firestore and Storage rules in isolated emulators.
- `npm run test:integration` covers callable workflows with synthetic records.
- `npm run test:e2e` and `npm run test:e2e:live` cover connected browser workflows where the test fixture supplies synthetic authentication.
- `npm run verify:staging-app-check` covers the approved valid, missing, and invalid-attestation classifications without printing tokens.
- `npm run verify:staging-roles -- --role=<role> --viewport=<desktop|tablet|mobile> --confirm=I_UNDERSTAND_SYNTHETIC_STAGING_ONLY` opens a headed, isolated Chrome profile at the deployed staging URL and pauses for the owner to sign in normally. It probes only the role's allowlisted and prohibited routes, then signs out and checks that private session UI is not restored by browser history.
- `npm run verify:restore-local` exercises the isolated synthetic restore path; it never overwrites staging.
- `npm run verify:synthetic-acceptance` is the autonomous aggregate runner. It supplies safe loopback defaults for the integration-test Firebase project, then runs unit/authority, rules, callable, and connected-local-browser suites. Any existing deployed/staging project or non-loopback endpoint causes immediate refusal. It does not use staging credentials.

The role runner never reads or types credentials, captures tokens, uses an emulator, or writes persistent browser state. Run one role at a time and use role labels only in evidence. A successful route probe is not proof of physical camera operation, adult identity verification, device push delivery, MFA recovery, or provider-backed restoration.

## Automated evidence boundary

| Area | Automated evidence | Still requires owner/operator evidence |
| --- | --- | --- |
| Authorization | Local rules/callable/browser tests for synthetic roles and isolation | Deployed role matrix with manual sign-in, if not covered by the current fixture |
| Session cleanup | Browser and unit coverage for sign-out, switching, listeners, and stale responses | Supported-device behavior on the actual classroom tablet/iPhone |
| Child release | Transactional authorization, replay, revocation, expiry, and recovery tests | Physical QR scan, receiving-adult identity check, supervised handoff |
| Notifications | Simulated registration, authorization, retries, receipts, and revocation | Actual FCM device delivery and permission lifecycle |
| Storage | Rules and synthetic fixture authorization | Owner-controlled staging object acceptance, if required |
| Migration | Synthetic mapping, resumable batches, reconciliation, and compensating rollback | Provider export approval and real cutover |
| Restoration | Isolated emulator restore | Provider-backed restore and operational recovery sign-off |

## Remaining findings

App Check browser behavior is already accepted for the synthetic harness; Cloud Logging correlation remains open because the diagnostic environment returned permission denied. SR-22 remains a separate provider incident. Physical, MFA, FCM, provider-restore, policy, and production-authorization gates remain open.

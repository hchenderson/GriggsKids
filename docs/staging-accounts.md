# Synthetic staging accounts

Operator provisioning is intentionally separate from public registration. This tool is restricted to `griggskids-abe36`, `(default)` and `synthetic-griggs-staging`; it refuses emulator overrides and unexpected existing users/organizations. No production project, import or real contacts are permitted.

After the provisioning commit passes PR and merged CI, use the authenticated operator on this Mac:

```sh
npm run build -w @griggs-kids/domain
node scripts/provision-staging.mjs --project=griggskids-abe36
node scripts/provision-staging.mjs --project=griggskids-abe36 --apply
```

The first command invocation is a read-only, no-network fixture preview. Apply creates 15 fictional households, 30 children, four rooms, separate-household/temporary/restricted grants, open/historical attendance, draft service definitions, a pending application and draft community/event examples. Recurring definitions are fixtures, **not evidence of a functioning recurrence generator**. Assistance, incident and emergency examples must be exercised through actual commands after deployment; this first fixture does not pretend those operations or notifications occurred.

Eight accounts use `synthetic-ROLE@example.invalid`, where ROLE is `owner`, `administrator`, `teacher`, `volunteer`, `parent`, `pending`, `restricted` or `caregiver`. Teacher also has the parent role. Pending has no membership or child grants; restricted has viewing permission but no check-in/pickup permission. A child also has an explicit release restriction. Caregiver permission expires 24 hours after fixture creation.

Passwords are independently generated from 32 cryptographic bytes and saved **only** in `staging-access.local` at the repository root, owner-readable/writable mode `0600`. The file is ignored by Git. Open it locally with an editor/password manager, select the required role, then visit https://griggskids--griggskids-abe36.us-east4.hosted.app/sign-in. Never paste its content into chat, screenshots, terminals intended for sharing, GitHub or documentation. Do not share administrator credentials publicly. Remove obsolete credentials securely under the church's access policy; disabling a test account is preferable to sharing it indefinitely.

The manifest is exclusively created and synced before any cloud write. Records are atomically created, never overwritten; missing Auth identities are created afterward. A repeat invocation uses the same private manifest, never resets passwords, and never re-enables a disabled existing account. Unknown existing data or a missing credential manifest stops provisioning; use a separately reviewed recovery/reset procedure. Provisioning is operator access, not a reusable platform administrator API.

Synthetic accounts have `emailVerified: true` set by the operator because `.invalid` addresses cannot receive email. This **does not verify** email verification, password recovery delivery, Google sign-in or MFA. No external mail/push is sent, no FCM tokens are seeded, and operational delivery is not implemented. All fixture records are labeled synthetic. Production activation and real records remain prohibited.

Account creation alone does not certify role workflows. Record actual deployed login, membership, child isolation, App Check, pickup/assistance/incident/emergency command results in the handoff and [acceptance checklist](staging-acceptance.md).

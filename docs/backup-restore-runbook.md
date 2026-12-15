# Backup and restoration runbook

Status: synthetic emulator rehearsal passed on 2026-12-14; no staging database has been overwritten and no production restore has been performed. See [synthetic-restore-exercise.md](synthetic-restore-exercise.md).

## Recovery dependencies

Keep the repository, Firebase project configuration, Firestore rules, indexes, Functions source/build configuration, App Hosting configuration, Storage rules, approved secrets, organization settings, and audit/attendance evidence under controlled owner access. Do not export Firebase Authentication password hashes or salts. Authentication identities require a separately approved supported export/recovery plan.

## Restoration order

1. Confirm incident scope, freeze consequential writes if authorized, and record the recovery point.
2. Restore Firestore records into an isolated recovery target or emulator first; preserve attendance histories, release evidence, audits, revisions, and service snapshots.
3. Restore Storage objects only after verifying object authorization paths and retention requirements.
4. Deploy the exact reviewed rules and indexes before allowing application reads.
5. Deploy Functions and scheduled configuration with duplicate-job protection disabled until recovery checks pass.
6. Reconcile organization settings, memberships, guardian/caregiver grants, revocations, pickup permission versions, and active service state.
7. Invalidate active pickup credentials and refresh sessions if recovery could have exposed or replayed authority; issue replacements only through the normal command path.

## Verification checklist

Verify organization isolation, owner/admin delegation, revoked and expired grants, custody restrictions, classroom-scoped rosters, active supervision, unresolved discrepancies, service closure gates, immutable release history, and audit continuity. Confirm that restored data cannot authorize a release using a stale credential or stale permission version.

## Current limitation and safe exercise

The disposable `demo-griggs-kids-restore` Firestore exercise restored 179 synthetic documents after an interrupted batch, replayed the restore idempotently, matched checksums, and preserved synthetic audit evidence. It did not exercise Firebase Authentication recovery, Storage object restoration, provider backup APIs, or a real staging restore. Those remain production-readiness gates. Do not overwrite `griggskids-abe36`, create another billable project, or export sensitive authentication configuration for future exercises.

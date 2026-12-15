# Synthetic backup and restoration exercise

Status: locally exercised on 2026-12-14; staging and production were not modified.

The `verify:restore-local` harness is deliberately limited to the Firebase demo project `demo-griggs-kids-restore`. It requires an explicit confirmation string and a Firestore emulator endpoint. It creates two synthetic organization namespaces, writes a bounded fixture, serializes a checksum-protected backup to a temporary owner-only file, resumes an intentionally interrupted restore, replays the restore idempotently, compares checksums, verifies synthetic audit evidence, and removes both namespaces.

The exercise does not export Authentication users, password hashes, tokens, Storage objects, or protected configuration. It is a restoration-readiness exercise, not proof of a production backup or provider-supported Auth restore.

## Evidence

- Project: `demo-griggs-kids-restore`
- Source and restore namespaces: synthetic only
- Documents backed up: 179
- Documents restored: 179
- Interrupted batch recovery: passed
- Idempotent replay: passed
- Checksum reconciliation: passed
- Synthetic audit evidence preserved: passed
- Authentication export: not performed
- Credentials or secrets: not read or printed

## Operator execution

Run from the repository with a disposable emulator configuration using an unused local Firestore port:

```sh
SYNTHETIC_RESTORE_CONFIRM=I_UNDERSTAND_LOCAL_SYNTHETIC_RESTORE \
GCLOUD_PROJECT=demo-griggs-kids-restore \
GOOGLE_CLOUD_PROJECT=demo-griggs-kids-restore \
firebase emulators:exec --config <temporary-firestore-emulator-config> \
  --only firestore --project demo-griggs-kids-restore \
  'SYNTHETIC_RESTORE_CONFIRM=I_UNDERSTAND_LOCAL_SYNTHETIC_RESTORE \
   GCLOUD_PROJECT=demo-griggs-kids-restore \
   GOOGLE_CLOUD_PROJECT=demo-griggs-kids-restore \
   FIRESTORE_EMULATOR_HOST=127.0.0.1:<unused-port> \
   npm run verify:restore-local'
```

The temporary configuration must bind only localhost and must not include a real Firebase project. Remove it after the exercise. Do not point this command at `griggskids-abe36`.

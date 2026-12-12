# Pending release register

Updated 2026-12-12. All entries are synthetic/local unless explicitly noted.

Publication transition checkpoint: focused audit evidence is recorded in [public-release-audit.md](public-release-audit.md). The owner-authorized transition is complete; the repository is public with protected `main`, secret scanning/push protection, Dependabot security updates, vulnerability alerts, and CodeQL. No unverified branch may be merged or deployed.

| Branch | Base/dependency | State | Evidence | Release action |
| --- | --- | --- | --- | --- |
| `feature/community-scheduled-publication` | `main` `6fdb94a`; PR #58 at `70a119c` | Merged `3dbbc03`; tagged `v0.10.9-community-scheduled-publication` | Required checks passed; backend deployed; App Hosting rollout `build-2026-12-11-004` succeeded | Historical release record |
| `feature/forms-revocation-family-verification` | `main` `6fdb94a`; commits `a693fb3`, `fac3693` | Merged `3a09d53` through PR #59 | Required checks passed; consent lifecycle and family verification included in current release | Historical release record |
| `feature/community-media-quarantine` | forms branch after current-main merge | Merged `beda3ab` through PR #60; tagged `v0.10.11-community-media-consent` | CodeQL, six required checks, local media workflow, 40 rules, build/typecheck/lint passed; Firebase backend deployed; App Hosting rollout `build-2026-12-11-005` succeeded | Historical release record |
| `feature/community-polls-resources` | merged main `beda3ab` | Merged `d92d9c5` through PR #62; tagged `v0.10.12-community-polls-resources` | Poll/resource callable workflow, 40 rules, lint/typecheck, Functions build, production build, 26 browser tests passed; Firebase backend deployed; App Hosting rollout `build-2026-12-11-006` succeeded | Historical release record |
| `feature/notification-registration-delivery` | merged main `d92d9c5` | Merged `e1ba283` through PR #63; tagged `v0.10.13-notification-registration` | Notification device registration/revocation, metadata-only context, explicit permission request, service-worker foreground/background handling, and logout/inactivity cleanup; CI and rollout `build-2026-12-11-007` passed | Historical release record |
| `feature/reporting-pdf-export` | merged main `e1ba283` / notification release | Merged `317e0a1` through PR #64; tagged `v0.10.14-reporting-pdf` | Administrator-authorized PDF export alongside CSV, bounded text-only content, idempotent operation/audit record, focused report workflow, lint/typecheck/build and CI pass; Functions deployed; rollout `build-2026-12-11-008` queued | Verify rollout terminal success |
| `feature/unified-simulated-notification-delivery` | `main` `6cdd35e` / `v0.10.14-reporting-pdf` | Merged `6f5b36b` through PR #66; tagged `v0.10.15-unified-notification-branding` | Required CI passed; full callable regression 47/47, rules 40/40, browser/accessibility 48/48, typecheck/lint/build pass; Firebase deployment completed; App Hosting rollout `build-2026-12-12-001` succeeded | Historical release record; next task is broader functional integration backlog |

No branch is deployed or merged from this register. Kiosk, printing, events, and curriculum remain deferred. CI workflow changes require a separate cost/savings recommendation and owner approval; security checks must remain intact.

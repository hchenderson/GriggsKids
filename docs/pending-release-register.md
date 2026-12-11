# Pending release register

Updated 2026-12-11. All entries are synthetic/local unless explicitly noted.

Publication transition checkpoint: focused audit evidence is recorded in [public-release-audit.md](public-release-audit.md). Visibility remains private until the authorized GitHub transition is applied. After publication, configure protections and run PR #58 once; no unverified branch may be merged or deployed.

| Branch | Base/dependency | State | Evidence | Release action |
| --- | --- | --- | --- | --- |
| `feature/community-scheduled-publication` | `main` `6fdb94a`; PR #58 at `70a119c` | Locally verified; CI previously blocked before runner assignment | Scheduled publication callable/UI, 48 unit, 45 callable, build/lint/typecheck/browser evidence recorded in handoff | After public protections are configured, rerun required checks once; merge only if all required checks pass |
| `feature/forms-revocation-family-verification` | `main` `6fdb94a`; commits `a693fb3`, `fac3693` | Local parent branch; unmerged/undeployed | Consent revocation/expiry/history, annual verification, classroom audience revocation; 48 unit and 46 callable workflows reported | Review and release only through normal CI; do not merge while required checks are unavailable |
| `feature/community-media-quarantine` | forms branch at `fac3693` | Current implementation branch; unmerged/undeployed | Media callable 1 focused pass, 40 rules, 48 unit, 26 operations browser, lint/typecheck/build | First review this slice; next child branch for polls/resources/notifications |

No branch is deployed or merged from this register. Kiosk, printing, events, and curriculum remain deferred. CI workflow changes require a separate cost/savings recommendation and owner approval; security checks must remain intact.

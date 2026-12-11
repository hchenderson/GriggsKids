# Pending release register

Updated 2026-12-11. All entries are synthetic/local unless explicitly noted.

| Branch | Base/dependency | State | Evidence | Release action |
| --- | --- | --- | --- | --- |
| `feature/community-scheduled-publication` | `main` `6fdb94a`; PR #58 at `70a119c` | Locally verified; CI blocked before runner assignment | Scheduled publication callable/UI, 48 unit, 45 callable, build/lint/typecheck/browser evidence recorded in handoff | Do not rerun until account-level Actions billing/usage state is confirmed; then run required checks once |
| `feature/forms-revocation-family-verification` | `main` `6fdb94a`; commits `a693fb3`, `fac3693` | Local parent branch; unmerged/undeployed | Consent revocation/expiry/history, annual verification, classroom audience revocation; 48 unit and 46 callable workflows reported | Review and release only through normal CI; do not merge while required checks are unavailable |
| `feature/community-media-quarantine` | forms branch at `fac3693` | Current implementation branch; unmerged/undeployed | Media callable 1 focused pass, 40 rules, 48 unit, 26 operations browser, lint/typecheck/build | First review this slice; next child branch for polls/resources/notifications |

No branch is deployed or merged from this register. Kiosk, printing, events, and curriculum remain deferred. CI workflow changes require a separate cost/savings recommendation and owner approval; security checks must remain intact.

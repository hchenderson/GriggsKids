# Public-release audit

2026-12-04: **Not presently suitable for public release.** Repository remains private; no visibility change authorized.

## Evidence

- Staging provisioning creates passwords only at runtime in an exclusive owner-only `staging-access.local` file, covered by the existing `*.local` ignore rule. Committed fixtures contain only invented `.invalid` identities, no reusable credentials. Screenshots of v0.8.1 cover public sign-in/unavailable-operation states only. This does not resolve the outstanding all-history/artifact, licensing or owner-disclosure audit gates.

- Follow-up fetched all remote branches, tags and PR heads into local audit refs. Gitleaks scanned 44 reachable commits / 2.66 MB with zero leaks (existing narrow public-client-key and synthetic UUID exceptions retained). PR/issue text snapshot: 21 pull requests, no standalone issues, no issue or inline review comments, 184,283 bytes of titles/bodies scanned with zero findings. A new Dependabot PR appeared during the audit and must be included in the final reconciliation. Actions archive scan is in progress; it is not yet evidence of a clean remote-artifact surface.
- Post-merge `d9f3a57` dependency audit failed despite earlier green PR checks; deployment was stopped. Corrective root lockfile removes two advisory-bearing package versions, and both root/runtime audits report zero current vulnerabilities. This is time-bound advisory evidence, not absence of exploitable defects.
- A separate local-directory scan included ignored build output and reported 34 matches: six generated Next.js build/cache keys and 28 synthetic UUID identifiers in compiled domain tests (two copies). These are not tracked source leaks. The upload review nevertheless found compiled domain tests unnecessarily copied into the Functions artifact; compiler exclusions, packaging filtering and an independent artifact assertion now prevent that. Existing ignored build outputs were not published or used as source evidence.
- Dependency license metadata review found mostly MIT/Apache/ISC/BSD terms, plus optional sharp/libvips LGPL components, caniuse-lite CC-BY data and development-only MPL tooling. Three packages lacked modern metadata: installed `fuzzy`, `limiter` and `valid-url` license files identify MIT terms. This inventory does not substitute for distribution notice/source-offer review. No source-code license was chosen on the owner's behalf; no approved church logo/font assets are present.

- GitHub API confirms `hchenderson/GriggsKids`, private, main, operator ADMIN. Baseline `89fc33c` preserved.
- Gitleaks 8.30.1 (MIT) scanned all locally accessible refs: 39 commits, about 2.33 MB. Initial 28 matches were synthetic UUID idempotency identifiers, not authentication secrets. Narrow path-and-UUID exception; final rescan found zero leaks. This does not cover remote artifacts/PR refs not yet fetched.
- Semgrep CE 1.188.0 (LGPL-2.1), six repository-authored rules, 64 source files: zero findings. No cloud source upload. These rules are narrower than CodeQL and do not replace emulator authorization/concurrency or dependency checks.
- [CodeQL license](https://github.com/github/codeql-cli-binaries/blob/main/LICENSE.md) does not authorize ordinary private-source CI without a qualifying license. Prior artifact-only output was not a licensing workaround. Workflow removed in this milestone; no paid product purchased.
- CI uses `pull_request`, not `pull_request_target`, read-only permissions and no deployment credentials. New scanner checkout does not persist credentials. Hosting automatic rollouts disabled; deployment follows exact-commit CI.
- Public Firebase API/app/sender/site/VAPID identifiers are intentionally client-visible, not service-account, private VAPID, OAuth or pickup secrets. Actual public-key project association and API restrictions need final verification.
- No history rewriting. Adult contributor identity/email in Git authorship requires owner disclosure approval. Source-code license and temporary brand/asset rights need an explicit decision.

## Outstanding release blockers

PR #20 and its merged commit passed replacement secret/source scans before the controlled staging rollout. The Functions upload follow-up has its own runtime lockfile/audit and excludes tests, source maps and local environment/secret files. The first full Actions archive scan was paused to isolate an emulator timeout and did not yield an aggregate report; do not treat it as completed. This does not resolve the remote-artifact/history completeness or licensing/asset disclosure gates below.

- Reconcile all remote branches/tags/PR refs against scanned history.
- Inspect every accessible PR/issue/comment, Actions log and retained artifact with redacted secret scanning.
- Finish dependency/license inventory, unresolved vulnerability triage and asset review.
- Verify no reusable account credentials, private service keys or pickup secrets in remote artifacts.
- Pin/review existing action references and test fork-PR, deployment-secret and artifact-retention isolation.
- Finish deployed safeguarding/security verification and obtain explicit owner approval of the completed audit/license before any visibility change.

No full audit completion, absolute absence-of-secrets, or production-readiness claim is made. Continue private PR/CI work while closing these items.

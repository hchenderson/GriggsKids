# Threat model

Provisioning risks: wrong-project seeding, existing-account takeover, credential disclosure and accidental restoration of revoked access. Mitigations: exact staging allowlist, no emulator override, bounded synthetic inventory, UID/email matching, create-only transactions, exclusive 0600 credential manifest and no modification of existing Auth accounts. Seven fixture/planning tests cover these boundaries; live provisioning/role smoke tests still required. CLI shorthand identity bug demonstrates that packaged-manifest evidence alone does not prove cloud deployment: full addresses and remote verification are now required.

2026-12-05 runtime privilege boundary: prevent implicit default-Editor inheritance with explicit project-scoped business/pickup service accounts and artifact assertions on every endpoint. Both access only `(default)` through conditional IAM; only three credential functions bind the pepper and use its accessor identity. Removed unnecessary secret binding from parent pickup-context reads. No user-managed keys created. Residual: server identities can access all organizations in the application database, so command-level organization/membership checks and deployed negative tests remain essential. Project owners retain administrative access; a secret-level grant does not remove inherited owner privileges.

## Staging boundary additions — 2026-12-04

- Advisory database changes after PR verification: exact merged-commit audit caught a high-severity transitive dependency before deployment. Manual release gate kept the previous rollout; corrected lockfiles and a fresh full CI run are mandatory, not an audit exception.
- Unsupported runtime accepted as a warning: Firebase 13 dependencies require Node >=24.12, but prior Node 22 installs/tests succeeded. Source/CI/deployment targets now align with Node 24, and strict engine checks in both package roots fail unsupported installation. Actual cloud runtime must still match before rollout.

- Workspace-only dependency unavailable in cloud upload: isolated manifest/lockfile and contained `file:domain` package; clean temporary install, production audit and all 19 endpoint import checks in CI.
- Scaling policy ignored due to ESM evaluation order: runtime initializer now evaluates before endpoint modules; manifest assertions enforce min 0/max 3 (expiry max 1), concurrency 40, 512 MiB and 60 seconds. Per-function caps do not cap total spending.
- Replayed App Check attestation: consumption previously reported reuse without rejecting it. All 18 handlers now reject an already-consumed attestation before identity/database/business work; web commands request limited-use tokens. Packaged tests cover consumed/missing/invalid attestations; live provider/IAM consumption remains a staging gate.

- Unverified main push → automatic cloud rollout: mitigated by disabled rollout policy and procedural exact-commit CI gate; platform-enforced private branch protection remains unavailable.
- Public Firebase identifier reused against unrelated paid APIs: narrowed browser key APIs and staging origins; enforce App Check/rules independently, since API keys are not user authorization.
- Real-project credentials in emulators or missing deployed App Check: build/client validation rejects unsafe combinations; local harness pins test environment and demo project.
- Mock UI mistaken for physical supervision: connected unfinished modules now withhold simulated actions; staging banner forbids live use. Full operational frontend remains backlog.
- Wrong database selected: actual named `default` differs from `(default)`; no silent fallback/migration. Owner decision and rules deployment required before seeding.
- Supply-chain/license exposure: replace unlicensed private CodeQL execution with permitted pinned scanners; six authored source rules plus full-history secret detection do not substitute for dynamic authorization tests. Remote artifact/public-release audit incomplete.

Last reviewed: 2026-12-03
Scope: local baseline plus Phase II safeguarding, incident, emergency and pickup-release-hardening milestones
Method: asset/trust-boundary abuse-case review informed by [OWASP ASVS 5.0.0](https://asvs.owasp.org/) and the current [Firebase security checklist](https://firebase.google.com/support/guides/security-checklist). This is not a claim of ASVS certification or an independent penetration test.

## Security objectives

1. A child is released only after current authorization, custody restrictions, credential validity and physical receiving-adult evidence are evaluated atomically.
2. No user, device, job or platform operator gains organization, household, classroom, medical, incident or media access outside a current explicit grant.
3. Pre-check-in is never represented as physical supervision; emergency and reporting views reconcile against authoritative attendance.
4. Consequential actions are attributable, idempotent where retries are expected, and append audit/history evidence.
5. Development, testing and staging never use actual child/family information and cannot accidentally connect to production.

## Protected assets

| Asset | Sensitivity and impact |
| --- | --- |
| Child identity, birth date, photo, household and attendance | High privacy and safeguarding impact; supports identification/location inference |
| Medical, allergy, disability, sensory and emergency instructions | Restricted health/safety information; disclosure or omission can cause physical harm |
| Custody, restricted pickup and caregiver authorization | Critical safeguarding control; corruption can enable unauthorized release |
| Pickup tokens, verification and release records | Authorization material and evidence; replay or disclosure can enable/obscure release |
| Guardian/member roles and access grants | Security policy data; privilege alteration compromises every downstream control |
| Live rosters, emergency reconciliation and locations | Time-sensitive child-location data; integrity and availability are safety critical |
| Incident reports and attachments | Restricted safety/legal records; require integrity and amendment history |
| Community media and photography consent | Private family content; metadata may reveal device/location information |
| Auth sessions, App Check tokens, FCM tokens and provider secrets | Credential material; compromise enables impersonation or backend abuse |
| Audit logs, exports, backups and migration data | Broad historical evidence/data concentration; requires strict access and retention |
| Printer/kiosk identities and queues | Machine authority near physical release; compromise can leak labels or enumerate families |

## Trust boundaries

```text
Untrusted browser/PWA
  ├─ Firebase Auth identity ───────┐
  ├─ App Check attestation ───────┤
  ├─ Firestore/Storage reads ─────┼─> Firebase Security Rules ─> organization data
  └─ consequential commands ─────┘                │
                                                   v
                                      Callable Functions (Admin SDK)
                                      membership + permission + transaction
                                                   │
                         Secret Manager / Scheduler / FCM / email provider
                                                   │
                                  local kiosk and printing-agent boundary
                                                   │
                              physical child handoff / human verification
```

Additional boundaries exist between Firebase projects, organizations within a project, ordinary and private child documents, pending and active members, assigned and unrelated classrooms, authenticated app content and the service-worker cache, and cloud queues and a local printer process.

## Threat actors

- An unauthenticated internet user or automated abuse client.
- A pending/rejected applicant attempting household or child enumeration.
- An ordinary guardian seeking another family’s records or broader pickup authority.
- A separated caregiver whose prior access has expired or been revoked.
- A volunteer/teacher attempting unrelated classroom or medical access.
- A compromised/revoked administrator session.
- A malicious or misconfigured kiosk/printing device.
- A user replaying pickup, substitute, capacity or print operations from multiple devices.
- An operator making an honest cross-environment, migration, retention or export mistake.
- A dependency/supply-chain, file-upload or media-metadata attacker.
- A platform administrator using exceptional access without a ministry-approved reason.

## Attack scenarios and controls

| ID | Scenario | Impact | Current mitigation | Verification | Residual risk / required improvement |
| --- | --- | --- | --- | --- | --- |
| T-01 | Parent reads another family’s child by guessing a document ID | High | Child reads require current explicit access or assigned staff/admin scope | Firestore negative test | Expand to every child subcollection and callable integration |
| T-02 | Applicant searches/claims an existing household | Critical | Registration accepts a free-form reference and returns no search results; only an authorized reviewer selects the household | Request-list denial, kiosk enumeration tests and submit/approve callable workflow | Approval UI must avoid suggestive data; add rejection/reapproval variants and reviewer procedure |
| T-03 | Volunteer/teacher reads an unrelated classroom | High | Teachers and volunteers receive roster reads only for assigned rooms; restricted medical documents remain teacher/admin scoped | Assigned/unassigned teacher and volunteer Rules tests, including medical denial | Validate transferred-child projections and complete role variants in staging |
| T-04 | Organization admin accesses another organization | Critical | Every data path and callable reconstructs an organization-local reference and re-reads membership | Firestore and transfer-callable cross-organization tests | Repeat for every new collection/function and export job |
| T-05 | Revoked member reuses an existing Auth token | Critical | Rules and callables read current membership status rather than trusting custom claims | Firestore, Storage and pickup-callable revocation tests | Add explicit Firebase session revocation for account compromise and cover remaining callables |
| T-06 | User modifies their own role or permission grant | Critical | Direct membership/access writes are denied; Admin SDK command path only | Self-role escalation test | Build member-management command with owner separation and immutable audit |
| T-07 | Kiosk enumerates families or retains the prior session | Critical | Kiosk role has no household/list access; service worker excludes ministry records | Kiosk household-enumeration test | Device enrollment, memory-only session, idle reset, autofill/cache tests and physical tablet verification remain |
| T-08 | Caregiver uses a valid credential despite a current restriction | Critical | `releaseBlocked` is re-read during issue, verification, replacement and final checkout; short code is non-authoritative | Emulator test adds restriction after scan and proves checkout/consumption denial | Model effective/named restrictions and cover restriction removal/dual-approval policy |
| T-09 | Previously used pickup verification is replayed | Critical | Verification is short-lived and `consumedAt` is set inside the checkout transaction | State/schema tests plus two-device callable checkout concurrency; revoked old credential replay is denied after replacement | Add explicit sequential verification-record replay assertion and staging smoke test |
| T-10 | Two devices check out the same child concurrently | Critical | Firestore transaction re-reads attendance and single-use verification; terminal state rejects subsequent transition | Two concurrent callable checkouts yield one release and one rejection | Repeat under staging latency/App Check and add client conflict UX |
| T-11 | Lost credential remains usable after replacement | Critical | Replacement transaction revokes old credential, creates a deterministic retry-safe replacement, types the idempotency operation and rechecks current grants/restrictions | Callable integration proves exactly one concurrent winner, safe retry and old-token denial | Add different-actor variant, staging secret/App Check verification and physical loss procedure |
| T-12 | Credential guessing, scan flooding or duplicate active pass issuance | High | Pepper-derived 256-bit secret, HMAC digest, timing-safe comparison, persisted per-staff rate window, App Check callable setting and transactional overlapping-pass refusal | Callable emulator proves attempt persistence, threshold denial and retry-safe/overlap-safe issuance | Make limit configurable; monitor abuse; enable App Check after staging metrics |
| T-13 | Client bypasses UI and writes attendance/community/roles directly | Critical | Direct consequential writes are denied; callable Functions own mutations | Direct attendance write and self-role tests | Add direct API negative tests for every sensitive path and callable permission |
| T-14 | Pending community photo is read or media remains after revocation | High | Storage checks post state/author/admin and current membership on every read | Four Storage emulator tests | Signed download URL behavior must be reviewed; prefer SDK rules-protected reads and short-lived delivery |
| T-15 | Photo upload leaks EXIF/location or depicts a child without consent | High | Direct community and child-profile media writes are currently denied | Upload-denial tests | Implement quarantined server processor for EXIF removal/compression and authoritative consent resolution |
| T-16 | Malicious/oversized incident or curriculum upload | Medium/High | Incident evidence is denied for every direct client, including admins; curriculum retains restricted type/size rules | Storage rules explicitly prove incident upload denial | Build inspected server-side ingestion, malware/content validation, retention and legal-hold handling before enabling incident attachments |
| T-17 | Printing agent reads another station’s job or repeats uncertain output | High | Distinct restricted role and client writes denied | No field-level agent test yet | Implement device enrollment, assignment-bound reads/leases, revocation, uncertain outcome and simulator tests |
| T-18 | Background job or Admin SDK ignores organization/RBAC | Critical | Existing callables reconstruct scoped paths and check membership in transactions | Code review and build | Add command test harness, central authorization helpers, job IAM/service identities and organization assertions |
| T-19 | Platform admin silently reads ministry data | High | Platform role has no implicit organization permissions | Domain permission test and rules design | Build short-lived, reason-bound exceptional grant with dual audit/notification before any access feature |
| T-20 | Report counts pre-check/no-show/transfer/retry as physical attendance | High integrity/safety | Lifecycle separates physical states; transfers do not change state; one child document per service | Domain state tests | Formalize report metric definitions and reconciliation tests before reports become authoritative |
| T-21 | Notification lock screen reveals medical/custody/incident detail | High | Registration, assistance and incident inbox previews are neutral; assistance/incident payloads exclude child, category and details | Callable payload assertions plus code/document review | Centralize template classification and test actual FCM/email payload redaction |
| T-22 | Secret or service-account key enters Git/source/logs | Critical | Secret Manager declaration, no key files, secret scan of tracked source, private repo | Local source inspection/audit | Enable available GitHub secret scanning, log redaction tests and IAM/key inventory after staging exists |
| T-23 | Development accidentally connects to production | Critical | Emulator command uses synthetic project, no `.firebaserc` production alias, missing-config safe path | Config inspection | Add startup environment validation and CI assertion; use separate projects and credentials |
| T-24 | Service worker caches child/medical/private responses | High | Current worker caches only offline procedure/icon and no authenticated routes/API responses | Source inspection and Playwright baseline | Add automated cache inventory/logout test plus Safari/iOS physical verification |
| T-25 | Export, backup, migration or retention job leaks/deletes broadly | Critical | Those operations are not enabled; owner permission and proposed dry-run/manifest model | Architectural review | Implement bounded jobs, legal holds, encrypted access, formula injection defense and restore/dry-run tests |
| T-26 | Dependency or CI compromise injects code | High | Lockfile, private repo, minimal Actions permissions, audit, CodeQL, Dependabot | Local audit is clean; GitHub workflows active | Review Dependabot changes/changelogs; pin Actions by commit where warranted; branch rules blocked by plan |
| T-27 | Abuse traffic creates unbounded Firebase cost or denial of service | High availability/cost | Function max instances/concurrency, pickup rate limit, emulator development | Config inspection | Configure budgets/alerts/quotas, App Check, monitoring and per-command abuse limits after billing approval |
| T-28 | Offline staff treats stale data as authoritative | Critical | Offline procedure forbids successful disconnected check-in/pickup; paper two-person log is required | Documentation review | Implement timestamped stale display and administrator-reviewed reconciliation; conduct tabletop exercise |
| T-29 | Administrator rewrites attendance to conceal an error or bypass release | Critical integrity/safeguarding | Correction requires `attendance.override`, a separate reviewer, expected revision, immutable before/after history and audit; corrected state cannot be `checked_out` | Domain, Rules, callable and browser tests cover self-review, stale proposal and direct-write denial | Approve church dual-control policy, add live staging UI/rejection variants and monitor correction volume |
| T-30 | Unauthorized or stale guardian receives a sensitive assistance notice, or a staff member acts outside their room | High safeguarding/privacy | Creation rechecks physical presence and assigned room, resolves current active grants and memberships, stores neutral preview text, and uses revision/idempotency controls for lifecycle updates | Domain, Rules, callable and browser tests cover room denial, payload minimization, revocation, stale update and retry | Test staging FCM/device revocation, approve escalation/no-recipient policy and add delivery monitoring |
| T-31 | Incident reporter acts outside an assigned room, record is silently overwritten, sensitive notice leaks, or incident closes without review/contact decision | High safeguarding/legal/privacy | Callable rechecks assigned room and physical-attendance evidence; admin-only reads; one-time review; optimistic revision; append-only amendments; neutral active-recipient notice; no-recipient and resolution gates; all direct writes denied | Domain, Rules, callable and browser tests cover room denial, cross-org denial, stale amendment, reviewer overwrite prevention, payload minimization, notification-before-resolution and audit history | Verify staging roles/device revocation, approve notification/not-required policy, build inspected attachments and conduct safeguarding/legal review |
| T-32 | Emergency roster includes a pre-check-in, unrelated room is exposed, concurrent updates hide a missing person, or one administrator self-approves offline reconciliation | Critical safeguarding/privacy/integrity | Activation queries only `present`/`pickup_requested`; nested reads and callable reconciliation are assigned-room scoped; person/headcount revisions are transactional and idempotent; resolution scans every snapshot subject; offline use requires a distinct active administrator | Domain, Rules, callable and browser tests cover physical-only snapshot counts, cross-room denial, stale subject revision, simultaneous headcount, early-resolution denial, self-review denial and direct-write denial | Verify deployed latency/reconnect behavior; support partitioned activation above 440 subjects; approve printed procedure and run a physical tabletop; genuine parent delivery remains unimplemented |

## Findings addressed in this milestone

- Review of the merged pickup milestone found that final checkout consumed a verification without re-reading its source credential or guardian grant. The final transaction now rechecks both, including permission versions, effective times and expiry. The earlier restriction-only check was not sufficient to close the entire scan-to-release authorization gap.
- Direct-API tests cover post-scan pass replacement, guardian grant/membership revocation, future/expired grants, changed permission versions, credential/verification expiry, inactive children and closed services without consuming the verification or creating a release.
- Verification is limited to physical attendance in the staff member's actual room. Final release binds the same staff identity, staff permission version and attendance revision. Caller-supplied rooms cannot redirect ordinary attendance transitions.
- Secret derivation now binds the organization with structured encoding; overlapping first issuance uses a fixed transactional lock. Scan retries validate the secret and current authority again, and checkout retries bind the actor and full release evidence.
- The former inert sign-out menu now performs Firebase sign-out and full navigation. Pickup state is cleared on sign-out, revoked membership, service switch, expiry and disconnection; late results cannot repopulate a cleared session.
- Storage child-photo reads now enforce grant effective dates as well as expiry and revocation. The new test verifies allowed current access followed by denial for each changed authorization condition. Release evidence remains read-only for authorized administrators; tests preserve that intended policy while denying every client mutation.

These changes follow [OWASP's per-request authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) and use [Firestore serializable transactions](https://firebase.google.com/docs/firestore/transaction-data-contention) to make authorization reads and the release write part of the same operation. Staging latency, deployed App Check and physical handoff procedures still need verification.

- Registration approval now requires an active reviewer with `registration.review`, denies self-review, resolves every proposed child exactly once and creates explicit independent grants. Imported/existing records still grant no access automatically.
- Registration approval increments existing membership, household and child permission versions instead of resetting them, preserving revocation/change ordering for re-approved accounts.
- Parent child-access checks now require an active, unexpired grant in Firestore and consequential Functions.
- Assigned teachers no longer receive blanket child/attendance reads across every classroom.
- Checkout input now requires receiving-adult identity and verification method; releases create an immutable evidence record.
- Pickup restrictions are rechecked at the final checkout transaction, closing the scan-to-release time-of-check/time-of-use gap.
- Invalid pickup-token attempts now commit the rate counter before returning a generic denial; aborted transactions can no longer erase failed guesses. Idempotent verification responses are bound to the same credential, child and verifying staff member.
- Attendance idempotency is evaluated only after current membership authorization and rejects cross-operation key reuse.
- Lost-pass replacement revokes the old credential atomically and returns the same derived credential on a safe retry without storing plaintext.
- Pickup issuance is now idempotent, audited and refuses active child overlap; the parent context exposes only current explicit pickup grants, and concurrent replacement/replay/partial-sibling release paths pass the callable emulator suite.
- Community media reads now honor post state/ownership/current membership; direct uploads are denied until EXIF/consent processing exists.
- Storage emulator coverage now verifies private-media revocation and both community/profile upload denial.
- Attendance correction proposals now require independent review, preserve before/after evidence, abort on stale revisions and cannot manufacture a checkout.
- Parent-assistance creation now requires physical presence and assigned-room authority, resolves only active authorized recipients, keeps inbox previews neutral, and records idempotent acknowledgment, escalation, resolution and audit evidence.
- Operational inbox reads now recheck active membership, so a revoked guardian cannot continue reading assistance notices with an existing Auth token; rejected applicants retain access only to their own neutral registration decision.
- Assigned volunteers may read only their assigned basic roster and attendance records; medical/private child records remain outside volunteer scope.
- Emergency activation now snapshots only physically present attendance, limits child/staff/headcount reads and changes by assigned room, separates numerical headcounts from named reconciliation, rejects stale/concurrent updates, blocks resolution while anyone remains unresolved and requires a different active administrator after paper/offline use.

## Open critical/high risks

1. The Auth/Functions/Firestore callable harness covers registration approval, pickup issuance/restriction/replacement/replay/partial-sibling release, correction, assistance/incident lifecycles, emergency reconciliation and checkout/transfer/headcount races, but two-client check-in remains unverified.
2. Parent-assistance, incident, emergency and attendance-correction interfaces are live-config-aware, but they have not been exercised against a deployed staging environment; most other portal modules remain synthetic.
3. Kiosk and printer device enrollment/revocation are not implemented.
4. Emergency parent fan-out and inspected incident attachment ingestion are not implemented; emergency/incident/parent-assistance delivery, attendance corrections and reconnect behavior still require staging and church-policy verification.
5. App Check/MFA/email enumeration protection/quotas/monitoring are not configured in a staging project.
6. Media processing, photography consent enforcement and signed URL review are incomplete.
7. Backup/restore, export, migration and retention controls are not implemented or tested.
8. GitHub plan limitations prevent enforced private branch rules; procedural review is not equivalent to platform enforcement.

## Verification plan

- Treat Firebase rules as schema: every new path receives positive, negative, cross-organization and revoked-member tests before UI integration.
- Test every callable as authenticated parent, assigned/unassigned staff, admin, revoked member and cross-organization caller.
- Add remaining parallel tests for check-in, substitute acceptance, event capacity, notification claims and print leasing; repeat pickup/capacity tests under staging latency and App Check.
- Run dependency audit and CodeQL on every release; inspect rather than blindly merge dependency updates.
- Monitor App Check metrics before enforcement, then test enforcement by product in staging. Firebase describes App Check as complementary to Auth and Rules, not a substitute for either.
- Complete keyboard/screen-reader/cache/shared-device manual tests and physical tablet/phone/printer verification.
- Conduct an independent security review and safeguarding tabletop before real data or production activation.

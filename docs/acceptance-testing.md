# Griggs Kids acceptance testing

## v0.11.0 owner acceptance checkpoint — 2026-12-13

The approved unified design is deployed to staging at the URL below from rollout `build-2026-12-13-001` / serving revision `griggskids-build-2026-12-13-001`. Use the existing role-by-role procedure, synthetic Sunday rehearsal, and physical-gate table; do not infer authenticated role/App Check acceptance from the deployment. Record only sanitized evidence in [owner-acceptance-issues.md](owner-acceptance-issues.md). The consolidated production gate register is [production-readiness-register.md](production-readiness-register.md).

This is a synthetic-data acceptance guide for local development and Firebase staging. It is not approval for live ministry use. Never enter a real child, household, custody, medical, photo, or contact record.

For the owner-led design and usability review, use the dedicated [owner acceptance launcher](owner-acceptance-launcher.md), [scenario pack](owner-acceptance-scenarios.md), and [issue register](owner-acceptance-issues.md). They preserve the current baseline and do not introduce a design experiment.

## Owner-reported iPhone parent acceptance — passed

The owner reports that the deployed staging parent experience passed all ten categories below on an iPhone with no defects or additional observations. This result is retained as physical owner evidence and should not be repeated without a demonstrated regression or material change.

| Category | Owner result |
| --- | --- |
| Safari sign-in | Passed |
| Installed PWA launch | Passed |
| Parent dashboard | Passed |
| Family and child information | Passed |
| Assigned forms and consent | Passed |
| Mobile pre-check-in | Passed |
| Digital pickup pass | Passed |
| Community feed | Passed |
| Notification permission request | Passed |
| Sign-out and account switching | Passed |

This report establishes successful user-visible interaction on the tested iPhone. It does not by itself prove App Check token acquisition, App Check enforcement on each protected callable, FCM delivery, physical QR scanning, physical identity verification, or staff-authorized child release. Those gates remain open in the production-readiness register.

## Supported-browser App Check evidence procedure

This is an owner/operator procedure for the deployed staging app. Do not enable a debug provider, register a debug token, copy an App Check token, alter enforcement, or change privileged Firebase configuration. Firebase documents that web App Check with reCAPTCHA Enterprise is invisible to the user, that request metrics distinguish verified and unverified traffic, and that Cloud Functions emit structured callable-verification logs. See the [web reCAPTCHA Enterprise guide](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider), [App Check metrics guide](https://firebase.google.com/docs/app-check/monitor-metrics), [Cloud Functions metrics guide](https://firebase.google.com/docs/app-check/monitor-functions-metrics), and [enforcement guide](https://firebase.google.com/docs/app-check/enable-enforcement).

The executable local procedure is [staging-app-check-harness.md](staging-app-check-harness.md). It is restricted to the synthetic staging project and the read-only `getReportingContext` callable; it does not alter the deployed application.

1. Use a supported, non-headless Safari or Chrome session on the staging URL, with no debug-token configuration. Record device/browser, staging rollout, synthetic role label, and UTC timestamp.
2. Sign in with an existing synthetic account and perform one authorized, low-risk operation from the role checklist, such as loading the parent pickup context or an authorized administrative report view. Do not use final child release for the attestation test.
3. In Firebase Console, open **Security → App Check → APIs** for `griggskids-abe36`. Without changing settings, record the relevant product’s enforcement mode and the time-window counts for verified/unverified requests. Record counts and labels only; never export headers, tokens, request bodies, or user details.
4. For a stronger positive result, have the Firebase operator correlate the operation time with the Cloud Functions structured callable-verification entry. Record only the function label, timestamp, and the displayed App Check classification (`VALID`/verified); redact request data and all token material.
5. For the negative result, run the local staging harness in `--mode=all`. It preserves the authenticated browser session, removes or replaces only the App Check header for the target read-only callable, and projects only the generic response status plus the sanitized `MISSING`/`INVALID` log classification. Do not use a real token or modify the deployed client to bypass the SDK.
6. Wait for metrics/log propagation as needed; Firebase notes that enforcement changes can take time to take effect, but this procedure does not change enforcement. If the positive operation succeeds while the evidence only shows authentication and not verified App Check, leave the gate open rather than inferring attestation.

Close this gate only when the sanitized positive callable evidence, configured enforcement state, and missing/invalid rejection evidence are all recorded. A successful sign-in alone is not App Check evidence.

## Direct staging links and role preparation

Use the staging base `https://griggskids--griggskids-abe36.us-east4.hosted.app` and the existing protected synthetic staging manifest. Never paste passwords, tokens, or raw credentials into notes or screenshots.

| Test role | Direct links | Starting condition |
| --- | --- | --- |
| Owner / administrator | `/dashboard`, `/settings`, `/families`, `/volunteers`, `/forms`, `/reports`, `/operations`, `/migration` | Synthetic organization is configured; use an existing approved owner or administrator account. |
| Classroom staff / teacher | `/operations`, `/classrooms`, `/pickup` | Synthetic open service has an assigned classroom, roster, and at least one eligible pre-check-in. |
| Volunteer | `/volunteers`, `/classrooms` | Synthetic assignment is published and classroom-scoped. |
| Parent | `/family`, `/check-in`, `/pickup`, `/community`, `/forms` | Synthetic parent is approved and has an explicitly authorized child. |
| Restricted guardian / caregiver | `/family`, `/pickup` | Use only the existing restricted or time-limited synthetic relationship; expect narrow scope or denial. |
| Pending or revoked member | `/onboarding`, `/sign-in` | Use the existing pending or revoked fixture; no private family or operational records should appear. |

Sign out through the normal account menu before changing roles. Confirm the environment marker says `Staging`, then verify the next account cannot recover the previous account's protected page with Back, Refresh, or a stale listener.

## Classroom tablet acceptance

Perform this sequence with a synthetic teacher or assigned classroom staff account on the physical tablet. Use a synthetic open service and fictional children only. A short matching code or QR possession never replaces staff identity and authorization checks.

| Test | Starting condition and action | Expected result |
| --- | --- | --- |
| Classroom roster | Open `/operations` or `/classrooms` for the assigned service/classroom. | Only the assigned service/classroom projection is visible; pre-check-in and physical presence are distinct. |
| Physical arrival | Confirm arrival for an eligible pre-checked-in child. | Authoritative attendance changes to physically present and the roster updates. |
| Capacity and eligibility | Attempt an eligible placement at capacity, then an ineligible classroom. | Transactional capacity/eligibility enforcement rejects the unsafe placement. |
| Medical/allergy scope | Open the assigned operational child view. | Only the staff role's authorized operational indicators are shown; unrelated sensitive details remain hidden. |
| Classroom transfer | Transfer an eligible present child to an available classroom. | Transfer is authorized, revision-safe, reflected in both rosters, and audited. |
| Headcount | Submit expected/observed counts and confirm individual children where required. | Numerical headcount does not silently check children in or out; discrepancies remain visible. |
| Discrepancy resolution | Submit a discrepancy and have an authorized administrator review it. | Required explanation/review is recorded; stale or unauthorized resolution fails closed. |
| Emergency operation | Activate the synthetic emergency workflow and record headcounts. | Emergency attendance restrictions and unresolved subjects remain authoritative; ordinary closure is blocked when unsafe. |
| Pickup request | Use the parent device to request pickup for a physically present child. | Staff view shows the pending request without exposing unauthorized household data. |
| Camera and QR | Scan the full synthetic credential with the tablet camera. | Valid credential reaches staff verification; invalid, revoked, expired, replaced, or redeemed credentials fail safely. |
| Staff release | Perform identity and authorization checks, then complete the simulated release. | Final authorization is rechecked transactionally, one immutable release is recorded, and the roster updates. |
| Reconciliation | Review attendance, transfers, headcount, and release evidence. | Administrative reconciliation reflects the authoritative records and permits closure only when safe. |

Required negative tests: unassigned classroom access; restricted guardian pickup; expired caregiver authorization; revoked, expired, or previously redeemed credentials; copied/forwarded pass; duplicate release; interrupted connectivity; and an outcome-unknown response. A copied pass must proceed through the approved receiving-adult identity procedure and may be refused. A timeout never displays release as confirmed.

## Administrator acceptance

Use an existing synthetic owner or administrator on a desktop browser. Do not create additional accounts or rotate credentials for this checklist.

1. Open `/settings`; verify organization name, ministry details, time zone, defaults, policies, feature controls, branding, save/reload behavior, and audit history.
2. Open `/families`; review a pending parent registration, approve only the intended synthetic household/child relationships, and verify the parent-visible result.
3. Review guardian permissions, caregiver scope, restrictions, child fields, classroom eligibility, and archival status. Confirm sensitive changes use review workflows and do not grant authority by name or email match.
4. Open `/classrooms` and the service administration route; verify service windows, classroom availability, capacity, and eligibility boundaries.
5. Open `/volunteers`; publish a synthetic schedule, test assignment acceptance/rejection, request a substitute, and verify qualification, clearance, availability, and conflict enforcement.
6. Moderate `/community`; review a pending post/media item, verify photography consent and audience scope, and test approved resource/poll controls.
7. Open `/forms`; publish or review a synthetic form version, inspect responses, annual verification, expiration/revocation, and parent-visible status.
8. Open `/reports`; run bounded attendance, volunteer, forms, consent, community, and export checks. Confirm permissions, date ranges, time zone, freshness, and reconciliation with source records.
9. Open `/operations`; resolve headcounts/corrections with required review, verify unresolved discrepancies block closure, then close only after every synthetic child is safely released.
10. Attempt restricted actions: self-promotion, final-owner removal, cross-organization access, direct client writes, parent self-approval, generic custody/caregiver approval, and closure with active supervision. Each must fail closed.

## Two-device pickup acceptance

Device A is the already authenticated synthetic parent iPhone. Device B is an authenticated assigned classroom-staff tablet. Start with a synthetic service, eligible child, active classroom assignment, and no restriction that would prevent the planned release.

1. Device A opens `/check-in` and completes parent pre-check-in.
2. Device B confirms physical arrival in `/operations` or `/classrooms`.
3. Device A requests pickup and displays the digital credential in `/pickup`.
4. Device B scans the credential, confirms the staff identity, checks the current guardian/caregiver authorization and restrictions, and completes the explicit release confirmation.
5. Confirm both devices reflect the authoritative release and that the credential cannot be reused.
6. Reconcile attendance and verify the release audit record without recording credential contents.

Repeat separately with credential replacement, revoked guardian access, expired caregiver authorization, a copied pass, duplicate release submission, and simulated response loss. Expected outcomes are rejection or explicit outcome-unknown state until bounded status recovery confirms the result; never retry with a new operation identifier while the prior result is unknown.

## Synthetic Sunday-service rehearsal

Reset only the local emulator fixture with `npm run reset:local -- --confirm`; staging has no reset command. Use the existing synthetic owner, administrator, teacher/classroom staff, volunteer, parent, restricted guardian, pending member, and caregiver labels from the protected manifests.

Prepare the service/classrooms and publish volunteer assignments. Approve the synthetic parent registration, confirm required forms/consent, pre-check in children from Device A, confirm arrival and classroom eligibility/capacity on Device B, perform a transfer, record and reconcile headcounts, request and verify pickup, complete authorized release, reconcile attendance, and close the service. Review the historical attendance/report output afterward.

Run exception branches for restricted guardian, expired caregiver, expired/revoked/redeemed credential, copied pass identity refusal, duplicate release, full classroom, connectivity interruption/outcome unknown, and emergency headcount discrepancy. Each branch must preserve audit evidence, fail closed where authorization is not current, and leave no child silently checked out.

## Functional completion phase additions

### Functional closure evidence — 2026-12-12

The terminal App Hosting build `build-2026-12-12-003` is mapped by build metadata to application commit `9e941d3`; this confirms the v0.10.17 branding release, not authenticated role acceptance. Local reporting now exposes recorded no-shows, first-time/returning household counts, bounded historical classroom assignments, incident follow-up counts, and scheduled-snapshot freshness. Local parent-registration approval now demonstrates safe replay and changed-payload rejection. Use [recovery-coverage-matrix.md](recovery-coverage-matrix.md) for the operation-by-operation evidence boundary.

The latest 56 desktop/mobile browser tests supplement the earlier preview browser/axe checks; they do not replace them. The preview suite remains the broad responsive/accessibility baseline, while connected tests exercise configured local/emulator data and authoritative callables. The current functional-closure evidence includes 47 callable emulator workflows, 41 Firestore/Storage rules tests, 52 unit tests, and the 56-test browser suite; this is local evidence until the focused release is merged and deployed.

For a lost response in a consequential operation, retain the same idempotency key and use the bounded status lookup. A committed result may be shown only after the server confirms it. A missing result remains outcome-unknown and requires retry with the same key or administrative intervention; never announce a child release as successful from a timeout alone.

The Planning Center rehearsal now has three synthetic-only stages: preview and review, bounded batch execution, and compensating rollback. Execution writes isolated rehearsal records with no authentication, guardian, household, or pickup authority. Rollback marks those records `rolled_back` and preserves the migration and audit evidence. No provider credentials or real exports are authorized.

## Environments and access

| Environment | Start/access | Data boundary | Credentials |
| --- | --- | --- | --- |
| Local Development | `npm run dev:local`, then `http://127.0.0.1:3000/sign-in` | Auth, Firestore, Functions, and Storage emulators in project `demo-griggs-kids-local` | `.local-emulator-access.local` (0600, ignored, never commit or paste into chat) |
| Staging | `https://griggskids--griggskids-abe36.us-east4.hosted.app` | Existing Firebase project `griggskids-abe36`, organization `synthetic-griggs-staging` | `staging-access.local` (0600, ignored, never commit or paste into chat) |

For local testing, start from the repository root with `npm run dev:local`. The command builds the Functions artifact, starts Auth/Firestore/Functions/Storage emulators, provisions the bounded 179-document fixture and starts the same Next.js components used by staging. Open the printed local URL in Antigravity. Read the local manifest only on the test device; it contains synthetic passwords. To intentionally restore the known local fixture while the emulators are running, use `npm run reset:local -- --confirm`. The confirmation flag is required because this removes local synthetic Auth, Firestore, and Storage data before reseeding. There is no reset command for staging.

Use the environment indicator in the application header to confirm `Local Development · Emulator data only` or `Staging`. A staging account must never be used against local emulators, and a local account must never be used against staging. Sign out through the account menu before changing role accounts; confirm the sign-in screen appears and no protected page is recoverable with Back or Refresh.

## Volunteer milestone rehearsal

In local development, sign in as the synthetic owner, open `/volunteers`, select the synthetic volunteer, review clearance/availability/classroom approvals, save an assignment as draft, publish it, and confirm the volunteer account can accept or decline it. Request a substitute from the accepted assignment, claim it with the synthetic substitute account, and record attendance as the owner. Verify that an overlapping assignment, expired clearance, unapproved classroom, stale revision, and direct Firestore write are rejected. This is emulator evidence; staging role/App Check acceptance, reminder delivery, and physical acceptance remain open.

For community rehearsal, sign in as the synthetic parent, submit a post, and confirm it remains pending. Sign in as the synthetic administrator, approve it, then return to the parent account to add a comment, toggle a reaction, and save notification preferences. Verify that pending posts are not visible to unrelated members, direct Firestore writes remain denied, and media upload controls remain unavailable until the consent-aware processor is approved. This is emulator evidence; FCM, email, media processing, and deployed role/App Check acceptance remain open.

For forms rehearsal, sign in locally as the synthetic owner and open `/forms`. Publish a synthetic child form version, sign in as the synthetic parent, select an authorized child, submit the acknowledgment, and confirm the response is tied to the displayed version. Verify that the restricted synthetic account cannot submit for that child, a missing acknowledgment is rejected, a changed payload cannot reuse an idempotency key, and direct Firestore writes remain denied. This release is also deployed at `v0.10.2-digital-forms-consent` / App Hosting rollout `build-2026-12-10-001`, with a non-sensitive `/forms` HTTP 200 smoke check. Approved church wording, conditional/richer templates, revocation/history review, deployed App Check role acceptance, and production acceptance remain open.

For reporting rehearsal, sign in locally as the synthetic owner and open `/reports`. Select a bounded date range containing the synthetic open and historical services, confirm attendance/release and volunteer/form/community aggregates, and download the CSV. Verify the export contains no child identifiers, formula-leading values are escaped, the owner-only report operation is audited, a teacher or parent is denied, a changed payload cannot reuse an export idempotency key, and direct report-operation reads/writes remain denied. This is local emulator evidence; staging `/reports` HTTP 200 is only route smoke, and authenticated staging/App Check acceptance, approved metric definitions, PDF output, and production acceptance remain open.

## Final operator and physical acceptance checklist

These gates are not implied by emulator, headless browser, HTTP, or the owner-reported digital pickup-pass test. Close a row only with the evidence listed; record synthetic account labels and environment, never passwords, tokens, medical details, or raw credentials.

| Gate | Who performs it | Equipment/access | Exact procedure | Expected result | Evidence to close |
|---|---|---|---|---|---|
| Normal supported-browser App Check | Firebase operator / ministry tester | Supported non-headless browser or iPhone/iPad Safari; staging accounts | Sign in at staging, verify the environment marker, complete one authorized role workflow, then repeat missing/invalid/replayed-attestation denial without debug bypass | Valid attestation permits the role; invalid or absent attestation fails closed | Browser/device, account label, timestamp, App Check outcome, callable denial evidence |
| Deployed role-specific acceptance | Owner and representative administrator, teacher, volunteer, parent, pending, restricted guardian, caregiver | Fresh private sessions and staging manifest | For each role, sign in, confirm organization/navigation, perform one authorized read/action, attempt one prohibited action, sign out, switch account | Scope and navigation match membership; prior private state is absent after switching | Per-role checklist with route/action and denial result |
| Authenticated roster/household projections | Assigned teacher/volunteer, administrator, parent/caregiver | Supported staging browser | Open assigned service roster and Family context; compare authorized versus unrelated classroom/household/child and sensitive fields | Only service/classroom/household-granted projections are returned; revocation removes access | Sanitized returned-field checklist and revocation/reload result |
| iPhone and tablet | Ministry tester | Physical iPhone/iPad/tablet, Safari/PWA, staging | Sign in, pre-check in, view pass, sign out/switch, use offline shell and reconnect | Layout, cleanup, reconnect guidance, and protected-state clearing work | Device model/OS/browser, steps, screenshots without sensitive data |
| Camera and QR scanning | Staff tester | Physical camera device and staging pass | Scan full credential, test invalid/revoked/replaced credential, use accessible manual full-credential fallback | Valid credential reaches staff verification; invalid/revoked values fail; short code alone never releases | Scan outcomes and audit IDs, no credential contents |
| Copied-pass identity verification | Church safeguarding owner and staff | Two adults, copied/forwarded pass, approved procedure | Present a screenshot/forwarded pass and perform the approved receiving-adult identity check; test exceptional release refusal | Credential possession does not replace approved adult-identity judgment | Approved policy, drill record, staff attestation, audit evidence |
| Supervised child-release rehearsal | Ministry leadership and assigned staff | Synthetic child, classroom, receiving adult, staging or approved rehearsal environment | Run arrival, pickup request, scan, final authorization recheck, release, and partial-sibling case | Only currently authorized receiving adult and child are released; one immutable record per child | Rehearsal checklist, audit/release records, incident notes |
| Classroom headcount drills | Teachers and administrator | Synthetic service/classrooms and paper fallback | Record expected/observed headcount, create discrepancy, reconcile with independent review | Numerical count never silently checks in/out; discrepancy remains until reviewed | Headcount revisions, discrepancy resolution, reviewer identity |
| Emergency drills | Ministry leadership and assigned staff | Approved emergency plan, synthetic open service | Activate, reconcile every child/staff subject, record headcounts, attempt blocked ordinary attendance change, resolve with required review | Snapshot remains authoritative and unresolved subjects block resolution/closure | Approved drill plan, timestamps, subject/headcount/review evidence |
| Approved outage procedures | Ministry leadership | Printed synthetic roster, approved paper form, reconnection path | Disconnect during check-in/transfer/checkout; follow paper procedure; reconnect and reconcile | No offline action is presented as confirmed; second review and reconciliation are recorded | Approved paper procedure, outage timeline, reconciliation records |
| Administrative MFA and recovery | Project owner / Firebase operator | Firebase-supported provider configuration and test admin accounts | Enroll MFA if supported/approved; test lost-device recovery without changing guardian/admin authority | Consequential staff require approved protection; recovery is reviewed and scoped | Provider/configuration evidence, recovery test, no secrets |
| Backup restoration rehearsal | Project owner / Firebase operator | Existing backup configuration and isolated emulator/local workspace | Restore a synthetic export/configuration in isolation, then verify rules, indexes, roles, attendance, releases, and credential invalidation plan | Restore order and limitations are understood; staging is not overwritten | Runbook execution log, integrity checks, backup/restore timestamps |
| FCM delivery | Firebase operator and device tester | Physical iPhone/Android or supported browser, staging VAPID/config | Register synthetic device, send targeted test, revoke permission, verify preference behavior | Delivery and revocation match preferences; lock-screen text is neutral | Message ID/status, device/browser, preference and revocation evidence |
| Printer compatibility | Ministry operator | Target physical printer/label stock and supported browser/agent | Print synthetic child/guardian labels and queue/retry/cancel cases | Output is legible and private; no duplicate or stale labels; simulated printer remains distinct | Printer model/driver, sample output without real data, queue evidence |

## Role acceptance

## Family and child administration acceptance

## Attendance reconciliation and service closure acceptance

Use local connected development first. `/operations` is live only when Firebase is configured; disconnected preview mode intentionally shows no invented attendance counts.

- **Classroom staff:** open `/operations`, select the synthetic open service, confirm the distinction between pre-check-in/awaiting arrival and physical presence, review room occupancy, and record a headcount using the observed child IDs. The operation must preserve the attendance state and create headcount history. A missing or unexpected child must remain a visible discrepancy.
- **Administrator:** review the discrepancy, use the independent reconciliation action with a documented explanation, and confirm the service cannot close while a child is present, a pickup request is unresolved, a correction is pending, a headcount is unresolved, or an emergency is active. After every child is safely released and required reviews are resolved, close the service and confirm the historical service record remains available.
- **Family reviewer:** open `/families/changes`, review the requesting account, target, proposed values, and reason. Approve only supported contact or low-risk child-profile values; reject or request information for unsupported, stale, guardian, custody, caregiver, pickup, medical, or sensitive changes. Confirm the parent sees the resulting status in `/family`.

Required negative cases: teacher/volunteer outside the assigned classroom, stale headcount revision, direct Firestore headcount write, service closure with active supervision, service closure with an unresolved discrepancy, parent approval attempt, generic approval of a caregiver/custody change, cross-organization request, and duplicate review submission. These must fail closed without altering attendance or authorization records.

The complete Sunday lifecycle remains classified separately: local emulator callable/browser evidence can verify software transitions and reconciliation; deployed App Check role acceptance, physical classroom arrival, camera/QR, iPhone/tablet, printer, FCM, and physical child handoff remain outstanding until actually performed.

Use only the synthetic local environment (`npm run dev:local`) until supported staging role/App Check acceptance is completed.

- **Administrator:** open `/families`, create a synthetic household and child, select the child, grant an existing synthetic account guardian permissions, and authorize a caregiver. Confirm each action shows live persisted data and that the account ID—not a matching name or email—is required.
- **Parent:** open `/family`. Confirm only explicitly granted children and active households appear. Sensitive information should appear only for a grant with sensitive access. Submit an information change and confirm it is shown as a review request rather than applied directly.
- **Teacher/volunteer:** confirm classroom operations remain available while family directory and sensitive family administration stay unavailable unless the existing role permissions authorize them.
- **Pending parent/restricted guardian:** confirm `/family` shows no unauthorized children and that pickup or change-request attempts fail closed.
- **Caregiver:** confirm a temporary pickup-only grant does not expose the Family directory or sensitive records, expires at its effective deadline, and stops authorizing pickup after administrative revocation.

Required negative cases: cross-organization household ID, cross-household child ID, inactive target account, stale household/child revision, revoked guardian grant, expired caregiver grant, and a parent attempt to edit a protected child field. Each must leave the protected record unchanged and create no broader permission.

Account labels and email addresses are in the private credential manifests. The labels below intentionally omit passwords.

| Role | Expected navigation and scenarios | Expected rejection |
| --- | --- | --- |
| Owner | Dashboard; check-in; pickup; classrooms; families; volunteers; attendance review; emergency; audit/admin routes. Review synthetic registration, inspect classroom roster, verify pickup, review correction/audit evidence. | Cross-organization records, direct client writes, releasing a restricted child without safeguarding review, and bypassing final credential checks. |
| Administrator | Operational check-in, pickup, classrooms, families/registrations, attendance review, emergency, and permitted administration routes. Confirm arrival, inspect reconciliation, and review an exception. | Member-management actions reserved for the owner, cross-organization data, and release without valid final authority. |
| Teacher | Assigned live classrooms, arrival confirmation, pickup request, assistance, incident, and assigned-room roster. | Unassigned classroom records, organization settings/member management, and changing guardian/custody permissions. |
| Volunteer | Assigned live classroom read scope, assistance, incident, and roster visibility required for the assignment. | Confirming physical arrival, checkout, pickup verification, custody records, medical records outside the authorized scope, and unrelated rooms. |
| Parent | Ministry Companion pickup/check-in access for explicitly granted children, partial sibling selection, pass replacement, and sign-out/account switching. | Other households, pending registration queue, restricted child check-in/pickup, classroom operations, staff checkout, and short-code-only release. |
| Pending parent | Onboarding/registration status only. Submit or review the synthetic registration state if the local/staging fixture exposes it. | Any household, child, attendance, pickup, classroom, or administrative record before approval. |
| Restricted guardian | Sign-in and only the explicitly granted record scope. Confirm that the fixture's restricted child cannot be checked in or picked up. | Restricted pickup, unauthorized check-in, custody/private records, unrelated children, staff actions, and manual release overrides. |

For every active role, verify: authentication succeeds; the organization is the expected synthetic organization; the permitted navigation appears; an authorized record/action succeeds where implemented; an unauthorized record/action is denied; sign-out returns to `/sign-in`; and the next role cannot inherit the previous role's in-memory state. A pending account must remain in onboarding and must not be treated as an active member.

## Organization and staff administration acceptance

## Branding and customization acceptance

These scenarios are synthetic-only and require an owner or ministry administrator at `/settings`.

- Change the display name, short name, primary/accent/surface colors, and optional approved logo path; save, refresh, and confirm the organization shell reflects the persisted display name and color treatment.
- Select a primary color that fails 4.5:1 contrast with white and an accent color that fails 3:1; confirm the server rejects the save and the previous branding remains intact.
- Confirm a parent, teacher, and volunteer cannot read or mutate organization branding through the interface or callable boundary.
- Confirm safety-critical status messaging, custody/release states, emergency tools, and audit controls remain available and are not disabled by branding or feature settings.
- Record environment, commit, role label, browser, and result only. Do not record credentials, raw Storage paths for private assets, or child data. Approved asset upload, favicon/PWA/login/print/email propagation, deployed role/App Check acceptance, and physical acceptance remain separate gates.

These scenarios are available in local connected development at `/settings` after `npm run dev:local`. They are not yet staging-role acceptance evidence.

- Owner: confirm organization profile, address, time zone, default service values, operational preferences, and feature flags save and reload. Verify the staff directory supports search, role changes, classroom scope, suspension/revocation, and private one-time invitations. Confirm the effective permission summary and audit entries update after each accepted change.
- Administrator: verify settings that are delegated to ministry administrators can be reviewed or saved, while staff membership delegation, owner creation/removal, protected-account changes, and cross-organization records are rejected.
- Teacher/volunteer: verify assigned classroom scope remains separate from household relationships and that `/settings` is unavailable.
- Parent/pending/restricted guardian: verify organization settings, staff directory, invitations, classroom configuration, and other administrative records are not readable or actionable.
- Security cases: attempt self-promotion, stale permission-version update, final-owner removal, invitation acceptance by the wrong email, invitation replay/expiry, disabled-feature callable access, unavailable classroom placement, and an age-boundary arrival. Each must fail closed without changing the protected record.

When recording evidence, include environment, application commit, role label, browser, and outcome only. Do not record passwords, invitation tokens, medical details, or raw child data.

## Sunday morning synthetic rehearsal

Use only the seeded rehearsal service and invented children. Record the environment, commit, browser/device, account label, and observed result without recording passwords, raw pickup credentials, medical details, or screenshots containing sensitive values.

1. Administrator confirms the synthetic service, four classrooms, staffing assignments, capacity, and the stop-work contact. The live Services page may be used to create or edit a synthetic recurring service; active saves must generate immutable occurrences, and editing must not rewrite an existing instance. Parent, teacher, volunteer, restricted, and pending accounts are ready on separate clean sessions.
   The live Classrooms page may be used by an owner or ministry administrator to create or edit a synthetic room. Confirm that status, eligibility, capacity, staffing, assigned staff, and service availability save successfully and that editing does not erase existing values. Confirm that a disabled, grade-ineligible, or full classroom is rejected by the server during physical arrival.
2. Parent signs in, selects the open synthetic service, selects only an explicitly eligible child, and performs pre-check-in. The result is `pre_checked_in`, not physical presence.
3. The check-in operator opens the live arrival queue, records on-site check-in where authorized, and the classroom lead confirms physical arrival. Confirm that the live classroom roster changes from awaiting handoff to present.
4. Teacher moves a synthetic child through the authorized classroom-transfer flow with a reason. Confirm the destination capacity/revision check, updated roster, and transfer audit entry.
5. Parent opens the pickup pass and tests partial sibling selection. The pass must show only selected, currently authorized children. Replacement must revoke the prior credential.
6. Staff opens the secure pickup screen, scans the full credential where a supported camera is available or uses the accessible full-credential fallback. A short matching code alone is never sufficient.
7. Staff confirms the receiving adult and final release. Recheck that a revoked/replaced credential, changed guardian permission, active custody restriction, stale attendance revision, duplicate submission, or concurrent release is rejected. Successful release creates one immutable release record per child.
8. Administrator reconciles the classroom roster, checked-out children, service totals, attendance history, pickup release evidence, and audit log. Close the synthetic service only after unresolved exceptions are reviewed; the close command must refuse while a child or pending correction remains.
9. Simulate a network interruption by observing the offline state. Do not treat a disconnected check-in, transfer, scan, or checkout as successful. Reconnect and reconcile acknowledged server results rather than replaying blindly.
10. All operators sign out. On a shared device, verify that Back, Refresh, reopening the tab, and switching accounts do not restore a private roster or pickup credential.

## Planning Center migration rehearsal acceptance

This release is synthetic-only and does not connect to Planning Center or apply imported records. Use `/migration` with an owner or ministry administrator in local development (`npm run dev:local`) or controlled synthetic staging after the rollout is confirmed.

- **Operator:** use invented normalized household, guardian, and child rows labeled `SYNTHETIC`; preview them and confirm counts, duplicate/reference errors, sensitive-content warnings, and an opaque provenance hash are shown without raw source data in logs.
- **Reviewer:** inspect the preview status and approve `rehearsal only` with a reason. Confirm the status becomes `approved_for_rehearsal`, the action is audited, and no household, child, guardian, membership, or pickup records are created.
- **Negative cases:** submit a non-synthetic source label, duplicate external identifiers, unknown household/guardian references, malformed rows, a parent account, a stale revision, and a replayed review key. Each must fail closed or remain in review without importing records or granting access.
- **Evidence to close this slice:** environment, merged application commit, role label, browser, preview/review result, bounded counts, and audit outcome only. Do not record credentials, source exports, raw provider responses, child data, or idempotency keys.

Provider-specific field mapping, OAuth/PAT credentials, real exports, resumable apply, reconciliation, rollback, and production cutover require separate owner/operator/provider authorization and are not acceptance evidence for this rehearsal.

## Evidence classification

- **Automated unit tests:** domain transitions, validation, idempotency, revisions, and release evidence.
- **Security-rule tests:** organization isolation, guardian grants, room scope, private records, Storage, and client-write denial.
- **Callable integration tests:** transactional attendance, transfers, pickup issue/verify/replace/release, restrictions, concurrency, and audit records against emulators.
- **Local connected-browser tests:** real Firebase client components against the isolated local emulators, including all eight role accounts and account switching.
- **Deployed browser tests:** staging HTML, environment marker, authentication/provider behavior, App Check, role navigation, authorized reads/callables, and denial boundaries in a supported browser. Headless App Check failure is not positive role acceptance.
- **Physical-device acceptance:** iPhone/iPad Safari, installed PWA, camera, accessibility, reconnect, and FCM behavior. These require the device and are not inferred from Playwright or desktop Chromium.
- **Physical operational rehearsal:** actual classroom handoff, staff scanner, printed credential, printer/label output, and release procedure. Hardware compatibility and complete physical release remain unverified.

Partial evidence recorded: the owner reported successfully viewing the digital pickup pass on Firebase-hosted staging. This does not verify camera scanning, staff verification, final physical release, printing, iPhone behavior, or the complete Sunday workflow.

## Deployed App Check procedure

Use a supported non-headless browser or iPhone/iPad Safari at the staging URL. Obtain the appropriate synthetic password privately from `staging-access.local`; do not place it in a ticket, screenshot, URL, shell history, or chat. Sign in, wait for the staging indicator and role-specific organization navigation, then exercise only the row for that role. Repeat in a fresh private session for each account. If App Check cannot issue a normal browser attestation, record that as an external verification blocker; do not register a debug token in the normal release, disable enforcement, or bypass Firebase authorization.

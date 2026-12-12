# Planning Center transition — controlled rehearsal and cutover

Status: synthetic rehearsal tooling released in `v0.10.5-planning-center-migration-rehearsal` from `489cd1d`, 2026-12-10. No Planning Center credentials, exports or real imports have been used. The connected `/migration` center validates a bounded normalized synthetic row set, records an opaque hashed preview with errors/warnings, and supports audited approval for rehearsal only. It never creates household, child, guardian, membership, or pickup authority records. The provider adapter, real CSV/API import, resumable apply, reconciliation and compensating rollback remain blocked by explicit authorization and source-format validation.

## Authority while both systems exist

Keep Planning Center and the church's currently approved procedures authoritative for real attendance and pickup until leadership approves a verified Griggs Kids cutover. Today Griggs Kids may use **synthetic shadow records only**. Do not place real children in a second system, issue competing pickup passes, or treat two applications as simultaneous authorities.

Any future real-data parallel pilot needs a separate explicit data/import authorization and a written service-by-service authority plan. One named system and its approved outage procedure must govern physical handoff and release for each service. “The other screen said it was fine” is never sufficient evidence.

## Gate 1 — readiness and policy

- Complete the implementation/security backlog for actual check-in, physical arrival, staff pickup, family relationships, restrictions, devices, printing, communications and emergency operations.
- Verify isolated staging, real role boundaries, App Check/MFA, deployed rules/indexes, backups and a successful restore exercise. Run only synthetic data in staging.
- Approve who may change guardianship or pickup permissions, how exceptions require review, retention/legal holds, consent/photography, incident handling, paper custody and emergency procedures.
- Identify the exact kiosk/scanner/printer/label stock and perform supervised physical-device tests. Obtain approved brand assets.
- Assign a migration owner, a distinct reviewer, a safeguarding lead, technical rollback owner and Sunday support contact. Agree measurable acceptance criteria and the stop/go authority before any data is supplied.

## Gate 2 — build and rehearse migration tooling

The synthetic portion of this gate is implemented in `previewMigration` and `reviewMigration`. It accepts only a source label beginning with `SYNTHETIC`, validates household/guardian/child references, records counts/errors/warnings and an opaque source hash, and requires an administrator review before a rehearsal is approved. It does not apply records. Required future software includes provider-specific CSV detection/mapping, normalization, relationship reconciliation, resumable/idempotent apply, reconciliation and safe compensating rollback.

Use clearly labeled invented fixtures to exercise missing names/dates, multiple households, conflicting external identifiers, custody notes, duplicate rows, encoding issues and interrupted batches. Reject unsupported or ambiguous mappings without silently dropping records. Preserve source identifiers and provenance without logging sensitive fields.

Imported family relationships must not create account access, guardian grants or pickup authority. An existing authenticated account must still complete the approved association/review process. Permission grants need independent review even if a source record calls someone a guardian.

Planning Center's official developer documentation describes a REST API following JSON:API and supports OAuth applications or personal access tokens for authorized accounts, with a developer account and API Explorer/sample-data workflow: https://developer.planning.center/docs/. This is capability evidence only; no provider account was connected.

### Synthetic provider mapping baseline

The current rehearsal accepts a normalized synthetic import plan. The following mapping is the safe implementation baseline for a future provider adapter; it is deliberately not a claim that every field is available in every Planning Center product or export:

| Source area | Normalized rehearsal field | Safe handling | Current limitation |
| --- | --- | --- | --- |
| People person identity | `guardians[].externalId`, `legalName`, `preferredName` | Preserve opaque source ID and normalize names; never create Auth or guardian authority | Product/relationship field availability must be confirmed against an approved People sample |
| People household/relationship | `households[].externalId`, `guardianExternalIds`, `childExternalIds` | Require explicit references; report duplicates and missing references | Household structure and custody semantics require ministry review |
| People contact details | `primaryContact.email`, `phone` | Treat as contact data only; do not match accounts automatically | Contact preference/history field coverage is provider-dependent |
| Check-Ins attendance context | `serviceExternalId`, `classroomExternalId`, `attendanceState` | Import only as reviewed historical/provenance data in rehearsal | Product scope, retention, and historical granularity require source review |
| Services schedule context | `serviceExternalId`, `startsAt`, `timeZone` | Validate time zone and preserve source date/time | Recurrence/exceptions and DST semantics require a provider sample |

The adapter must reject unsupported fields rather than silently discard them, preserve source IDs/provenance, report duplicates and unresolved references, and keep `authorizationGranted: false`. Pagination, rate limits, history windows, CSV export column names, product-specific scopes, and API version behavior remain unverified until an authorized synthetic source sample is supplied. Never request provider credentials or connect an account as part of local development.

## Gate 3 — separately authorized real-data preparation

Only after explicit authorization and the earlier gates pass:

1. Identify the approved source export/API scope, date range and intended destination environment. Do not place actual child data in GitHub, staging, screenshots or ordinary issue attachments.
2. Transfer the source through the approved restricted channel. Record its checksum, export time, access owner and retention deadline; keep a controlled original for reconciliation.
3. Run a non-mutating preview. Compare total people/children/households and relationship counts, duplicates, malformed values, medical/custody flags, missing consent and unmapped history. Counts alone are not proof of correct relationships.
4. Have a second authorized reviewer approve mappings and every consequential ambiguity. Reconfirm that access grants and pickup permissions remain absent until separately approved.
5. Execute an approved batch with stable source IDs and checkpoints; stop on unexpected changes. Verify record-level samples, counts, provenance and zero unapproved authorization grants.
6. Review the error report and reconcile skipped/failed rows before declaring the batch accepted. A safe rollback must target only the imported batch and must not erase later legitimate attendance, consent or audit records; use reviewed compensating changes where deletion would lose history.

There are intentionally no import commands here: the tooling, real source data and authority do not yet exist.

## Gate 4 — shadow rehearsal and service cutover

- First rehearse with invented people while the real service continues entirely on the established system. Staff should walk through arrival, partial sibling pickup, lost passes, restrictions, revocation, incorrect rooms, capacity, duplicate scans, connection loss and emergency headcounts.
- Resolve critical defects before choosing a pilot service. Publish one authoritative system for that service, named support staff, approved paper fallback, a stop criterion and a reconciliation owner.
- Do not switch systems in the middle of active supervision without a leadership-approved handoff that reconciles every physically present child and current release credential. Reverting software is not the same as reconciling custody.
- After a permitted pilot, compare authoritative attendance, room transfers, releases, unresolved incidents, operational inbox acknowledgments and paper exceptions. Pre-check-ins/cancellations/no-shows and repeated scans must not increase physical attendance.
- Require documented acceptance from ministry leadership and the technical/safeguarding reviewers before permanent cutover. Do not cancel the old system or delete exports just because the new UI looks complete.

## Stop, recover and retain

Stop the pilot for unauthorized disclosure, unreliable physical rosters, unexpected grant creation, duplicate release, uncertain printing/credentials, unreconciled custody or inability to follow the approved outage process. Use the pre-approved response, preserve access-controlled evidence and prevent automatic replay of uncertain actions.

The recovery owner restores or compensates only after identifying the affected service and batch. The ministry lead reconciles people and release status before reopening operations. Test restoration and rollback with synthetic records in advance; neither capability is currently verified in a cloud environment.

After permanent acceptance, retain source exports, reconciliation reports and the old-system access needed by approved policy, then remove access and data only through that policy. No cancellation, production activation, import or retention deletion is authorized by this guide. See [Sunday rehearsal checklists](sunday-operations.md) and [handoff blockers](handoff.md).

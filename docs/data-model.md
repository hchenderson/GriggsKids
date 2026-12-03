# Data model

## Top-level records

```text
users/{uid}                              account preferences; no organization authority
platformUsers/{uid}                      platform role status only
organizations/{orgId}                    name, time zone, branding, features, retention
```

Platform identities do not contain organization data. Organization membership is always explicit.

## Organization-scoped collections

```text
organizations/{orgId}/
  members/{uid}
  registrationRequests/{uid}
  households/{householdId}
    access/{uid}
  children/{childId}
    access/{uid}
    private/medical
    private/pickup
  classrooms/{classroomId}
  serviceDefinitions/{definitionId}
  serviceInstances/{instanceId}
    attendance/{childId}
      history/{operationId}
    attendanceOperations/{idempotencyKey}
    attendanceCorrectionRequests/{correctionId}
    pickupCredentials/{credentialId}
    pickupCredentialOperations/{idempotencyKey}
    pickupCredentialOwners/{guardianId}
    pickupVerifications/{idempotencyKey}
    pickupReleases/{releaseId}
  volunteers/{uid}
  schedules/{scheduleId}
    assignments/{assignmentId}
  substituteRequests/{requestId}
  communityPosts/{postId}
    comments/{commentId}
  notifications/{notificationId}
  inbox/{uid}/items/{itemId}
  parentAssistanceRequests/{requestId}
  parentAssistanceOperations/{idempotencyKey}
  events/{eventId}
    registrations/{registrationId}
  curriculum/{resourceId}
  forms/{formId}
    versions/{versionId}
  consentRecords/{consentId}
  incidents/{incidentId}
    amendments/{amendmentId}
  incidentOperations/{idempotencyKey}
  emergencies/{emergencyId}
    children/{childId}
    staff/{classroomId--uid}
    headcounts/{classroomId}
    operations/{idempotencyKey}
  printJobs/{jobId}
  kiosks/{deviceId}
  migrations/{migrationId}
  auditLogs/{logId}
  securityRateLimits/{windowId}
```

Every organization-scoped document includes `organizationId` where collection-group queries or exports require defensive verification.

## Relationship model

A child can relate to multiple households. Do not store a single `householdId` as the source of truth. Relationship records contain independent booleans or policy references for:

- legal guardianship;
- record viewing;
- check-in;
- pickup;
- consent signing;
- emergency contact order;
- effective and expiry times.

Consequential relationship changes are proposed records with reviewer, decision, reason, timestamps, and a before/after snapshot. Approved changes write denormalized child and household access documents in one transaction. Restricted pickup always wins over ordinary authorization.

## Child data separation

The ordinary child document contains minimum operational identity data: legal/preferred name, birth date, grade, profile image path, active classroom assignment, first-attendance date, and migration identifiers. Medical, sensory, accessibility, emergency, and custody/pickup details live in restricted private documents.

List screens should use a deliberately minimal projection collection if Firestore query patterns would otherwise expose unnecessary fields. Never put secrets, raw pickup tokens, complete background-check reports, or legal documents on a child profile.

## Historical immutability

Pickup credentials snapshot `membershipVersion` and a `grantVersions` child-ID map. A positive grant version and valid effective/expiry timestamps are mandatory for release authority. `pickupCredentialOwners` is a server-only contention lock, not an access grant. Verifications bind the verifying staff member, staff permission version, attendance revision and credential ID. Releases preserve both the credential and authorized guardian IDs alongside the physical receiving-adult evidence. Credential, lock, operation and verification documents deny direct client reads/writes for every role. Release evidence is client-read-only for active organization administrators or an explicit `attendance.read` grant; ordinary parents, teachers, volunteers and devices cannot read it. Legacy credentials/verifications without version evidence fail closed; replace passes and rescan rather than backfilling release authority.

Service instances, published schedules, consent form versions, attendance transitions, incident amendments, pickup releases, exports, and audit records retain historical snapshots. Corrections append amendments; they do not erase the original actor, time, or value.

Attendance corrections are two-person records. A proposal stores the expected attendance revision, full before snapshot, proposed state/classroom, effective time, evidence and proposer. A different authorized administrator approves or rejects it. Approval rechecks the revision atomically, appends before/after history and audit evidence, and cannot create a checkout release.

Parent-assistance requests snapshot the child display name and classroom name for a bounded live operation, but the neutral inbox item contains neither value nor the request category/details. The request stores the authoritative recipient user IDs resolved from current active access grants and memberships, lifecycle revision, acknowledgment, escalation and resolution evidence. `parentAssistanceOperations` is server-only idempotency evidence. Request and inbox writes are callable-only; revoked members lose access to operational inbox items immediately.

Incident records snapshot the selected service, classroom, optional child display name, occurrence time, category, severity, objective description, actions, follow-up, reviewer, guardian-notification decision and resolution. The current record carries a monotonic revision. Each accepted amendment stores its reason, prior values, changed values, actor and server time under `amendments`; `incidentOperations` preserves retry-safe command results. All incident, amendment, operation, inbox and audit mutations are server-only. Guardian inbox notices contain a neutral follow-up prompt rather than incident content.

An emergency root snapshots the open service, type, instructions, activation actor/time, physical child count and expected assigned-staff count. Child snapshot documents preserve the attendance state/revision and room observed at activation; staff snapshot documents represent expected assignments and begin unconfirmed. Per-person revisions and notes support attributable reconciliation. Per-room headcounts retain observed and expected counts without resolving people. Nested operation records make retries deterministic, and organization audit events record activation, subject reconciliation, headcounts and both resolution stages. Offline use is a flag and summary on the root; it never creates an authoritative disconnected attendance transition.

## Retention

Retention is an organization setting constrained by platform minimums and legal review. Scheduled deletion must:

1. select only records past the configured cutoff;
2. exclude legal holds and unresolved incidents;
3. write a deletion manifest without personal payloads;
4. delete in bounded batches;
5. record counts and job identity in the audit stream;
6. support dry-run reports before enforcement.

No retention deletion job is enabled in this release. It must not be activated until church leadership approves policy and backup/restore tests pass.

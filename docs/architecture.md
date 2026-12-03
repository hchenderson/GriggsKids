# Architecture

## System shape

The platform is a Next.js App Router PWA deployed to Firebase App Hosting. Browser clients use Firebase Authentication and App Check. Read access is constrained by Firestore and Storage Security Rules; consequential mutations go through second-generation callable Cloud Functions. Cloud Scheduler invokes maintenance functions. Cloud Secret Manager holds server-only secrets.

The browser is untrusted. Hiding a route, button, or field is a usability measure, never an authorization control.

```text
Browser / PWA
  ├─ Firebase Auth + App Check
  ├─ constrained reads ───────────────> Firestore / Storage Rules
  └─ consequential commands ─────────> Callable Functions
                                         ├─ membership + permission re-check
                                         ├─ Zod validation
                                         ├─ Firestore transaction
                                         └─ immutable audit event

Cloud Scheduler ─────────────────────> maintenance functions
App Hosting ─────────────────────────> Next.js / Cloud Run
Secret Manager ──────────────────────> server-only function secrets
```

## Multi-organization boundary

All ministry records are descendants of `organizations/{organizationId}`. A user may have independent membership documents in multiple organizations. Each request names an organization and the backend reads that exact membership document inside the mutation transaction.

Organization switching changes UI context only after the target membership is loaded. It does not copy roles or data from the previous organization. The application must clear organization-scoped query caches, in-memory rosters, and pending writes during a switch.

Platform administrators do not automatically receive organization data permissions. Exceptional access must be implemented as a short-lived, reason-bound grant through a callable function and written to both platform and organization audit streams before data is returned.

## Authorization

Roles are composable and defined in `packages/domain`. Functions calculate permissions from current role membership plus explicit grants. Firestore rules re-read membership status for every protected access, so revocation does not depend on waiting for an ID-token refresh.

Sensitive medical and pickup/custody information is stored in separate private documents. Firestore cannot safely redact arbitrary fields from a document, so sensitive fields must never be embedded in an otherwise parent-readable child profile.

Kiosks and printing agents are distinct restricted memberships. They never receive directory access. Their production device-enrollment workflow must bind an Auth identity, App Check attestation, organization, device record, expiry, and revocation status.

## Attendance consistency

The canonical states are:

```text
none ──precheck────────> pre_checked_in
none ──on-site────────> checked_in
pre_checked_in ───────> checked_in
checked_in ─handoff───> present
present ─request──────> pickup_requested
pickup_requested ─────> present             (request cancelled)
present/pickup_requested ─verified release─> checked_out
pre_checked_in/checked_in ─────────────────> cancelled | no_show
```

Only `present` and `pickup_requested` mean the child is physically under ministry supervision. Room transfers are separate events and must not mutate the attendance lifecycle.

The attendance document ID is the child ID under a discrete service instance, which prevents duplicate attendance records by construction. Mutations use:

- a UUID idempotency key;
- a Firestore transaction;
- server timestamps;
- current membership and child-access checks;
- state-transition validation;
- per-operation history and organization audit records.

Attendance corrections use a separate proposal/review command path. The proposer cannot review the same request. Approval compares the stored expected revision and before snapshot inside the mutation transaction, appends an immutable amendment, and aborts if any newer attendance action won the race. Corrections cannot target `checked_out`; release always remains behind pickup verification or the documented manual-exception path.

A checkout requires a two-minute, unconsumed pickup verification. Possession of a six-digit display code is never enough. A documented manual exception requires the explicit override permission and a reason.

## Pickup credentials

The client receives `{credentialId}.{opaqueSecret}`. Firestore stores only an HMAC-SHA-256 digest using a Secret Manager pepper. Version-two issuance derives the secret from a structured, operation-tagged tuple containing the organization, caller, service, selected children and UUID idempotency key. This makes retries deterministic without storing plaintext or permitting cross-organization/delimiter collisions. A fixed per-guardian transaction lock serializes overlapping first issuances even when no credential exists yet. Credentials expire after at most eight hours and snapshot both the guardian membership version and each child's grant version. Administrative roles alone do not confer pickup permission. Staff-assisted replacement preserves the original authorized guardian rather than turning staff into the credential holder.

The parent context resolves current effective, unexpired, explicitly versioned pickup grants, child status, restrictions, actual attendance rooms and credential summaries in a single transaction. Verification requires an open service, physical presence and the verifying staff member's actual assigned room. A scan records the attendance revision and staff permission version. Final checkout re-reads the credential, current guardian membership/grant/versions, child status and restrictions in the same transaction as the release. Only the verifying staff member can consume the unexpired verification; any intervening room/attendance revision requires another scan. A caller cannot substitute a classroom through the attendance transition endpoint. Attendance retries are actor- and full-payload-bound and acknowledge a previous committed result without generating another release.

The parent UI clears sensitive state on authentication changes, membership failure, service changes and disconnection. A generation counter rejects late asynchronous responses after those boundaries. Expired or permission-stale QR passes are hidden; mutation retries reuse an in-memory idempotency key. Sign-out calls Firebase Auth and performs a full navigation to discard all mounted module state. Browser automation exercises these controls using real Auth, Firestore and callable emulators, not mocked success responses.

Pickup/custody restrictions are checked after token validation and override ordinary credential possession. Lost-pass replacement atomically revokes the old credential, creates a retry-safe replacement and records a typed operation/audit event. A human-readable short code is for staff communication only. The QR carries the full opaque credential; neither Firestore nor browser storage receives its plaintext secret.

## Parent assistance

Parent assistance is a separate operational state machine, not an attendance transition. Creation requires an open service, an authoritative `present` or `pickup_requested` attendance record in the stated room, and an active staff membership assigned to that room (or an organization administrator). The transaction resolves recipients from current child-access grants and current active memberships; a stale or revoked guardian is not notified merely because an old relationship record exists.

Stored inbox preview text is deliberately neutral and contains no child name, category, medical context, or classroom detail. Authorized users open the authenticated request record for context. Acknowledgment, escalation, and resolution use optimistic revisions and idempotency operation records. Every accepted mutation updates the guardian inbox state and appends an organization audit record. Acknowledgment confirms receipt but never marks the classroom need resolved.

## Incident reporting

Incident reports are restricted safeguarding records. Assigned teachers and volunteers may submit a report only for their assigned classroom. A child-specific report also requires authoritative evidence that the child was physically present in that classroom for the selected service; a classroom-only report remains available for room-level safety events. Clients cannot write incident documents directly.

Administrative review, amendments, parent-notification decisions and resolution run through revision-checked, idempotent callable transactions. An amendment writes the previous and changed values to an immutable nested record before the current snapshot advances. Review can start only once, and resolution is blocked until administrative review and the guardian-notification decision are recorded. Categories with elevated safeguarding implications force a pending guardian-notification decision even when the reporter does not recommend one.

In-app guardian notices are resolved from current active child-access grants and current active memberships. Their stored preview contains no child name, category, severity, description, classroom or medical/custody context. A missing authorized recipient is recorded explicitly and cannot satisfy the resolution gate. Incident attachments remain closed to all direct client writes until an inspection, audit and retention pipeline is implemented.

## Emergency operations

Emergency activation is an administrator-only callable transaction over an open service. It snapshots only attendance records in `present` or `pickup_requested`; a pre-check-in, awaiting-handoff record, cancellation or no-show is never represented as a child under ministry supervision. The snapshot also records expected teachers and volunteers assigned to rooms that contain physically present children. Expected staff is a reconciliation prompt, not proof that a person is physically present.

Child and staff reconciliation is room-scoped for teachers and volunteers and organization-scoped for administrators. Every update supplies the current revision, a note and an idempotency key. Room headcounts are observations stored separately from the per-person roster, so a numerical match cannot silently resolve an unknown person. Direct client writes to the emergency root, roster, headcount and operation records are denied; callable transactions append organization audit evidence.

Resolution is blocked while any snapshotted child is unreconciled/unaccounted or any expected staff member is unconfirmed/unaccounted. If paper or offline records were used, the first administrator can only move the operation to `reconciliation_pending`; a different active organization administrator must complete the review. The browser never treats disconnected work as successful. Emergency parent fan-out remains outside this milestone and is explicitly described as unavailable until genuine delivery and tracking are implemented.

## Services and time zones

Recurring definitions and generated service instances are separate. Every generated instance must snapshot capacity, classroom, label, and check-in configuration so later edits cannot rewrite history. Recurrence expansion must use the organization IANA time zone and store final instants as Firestore timestamps. Generate a bounded window ahead and make generation idempotent by definition ID plus local occurrence.

## Module boundaries

Feature toggles are organization data, typed by `FeatureFlagsSchema`. Navigation and jobs use the same feature keys; disabling a UI module does not relax data rules. Modules should expose commands through Functions and subscribe to organization-scoped queries. Cross-module effects—such as event attendance or volunteer eligibility—must exchange IDs and immutable snapshots rather than duplicating mutable personal data.

## Offline behavior

The service worker caches only the offline procedure and application icon. It does not cache authenticated pages, API responses, or ministry records. Emergency offline operation uses printed rosters and a two-person paper release log. Reconnection requires administrator-reviewed reconciliation; offline entries are never silently merged as authoritative facts.

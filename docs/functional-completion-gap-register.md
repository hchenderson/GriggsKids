# Functional completion gap register

Checkpoint: working branch `feature/functional-recovery-volunteer-recurrence` after `v0.10.6-functional-completion-recovery-migration` (`60721e5`). This register records the current requirement-level completion slices. Evidence remains synthetic/local unless explicitly stated; deployed-role, App Check, provider, policy, and physical acceptance gates remain open.

| Area | Requirement-level gap | Status at this checkpoint | Action/evidence |
| --- | --- | --- | --- |
| Operational recovery | Consequential clients lacked a shared status lookup and explicit outcome-unknown recovery contract | Adopted in connected UI slice; deployed verification remains open | Arrival, transfer, pickup issuance/replacement, credential verification, final release, headcounts, corrections, family approvals, forms, migration, volunteer response/participation, emergency operations, and service save/close/cancel UIs now preserve stable keys and display unknown outcomes without auto-submitting a new operation. A few older administrative commands remain follow-up adoption work. |
| Volunteer scheduling | Template-to-instance recurrence and reminders remain incomplete | Recurrence and synthetic in-app reminder slice implemented; deployed/provider delivery remains open | `generateVolunteerSchedule` creates deterministic draft assignments for eligible service occurrences, skips cancelled/unavailable/ineligible/conflicting occurrences, records an idempotent operation/audit result, and the existing maintenance schedule creates deterministic in-app reminders for upcoming/confirmation, substitute, and expiring-clearance cases. External push delivery is not claimed. |
| Community | Media consent processing, classroom audiences, polls, scheduled publishing, and general delivery are incomplete | Open / partly external | Existing moderation and private feed remain live; media/provider work requires approved processor and delivery design. |
| Forms and consent | Conditional branching, richer templates, response review/history, revocation reporting, and event-specific scope are incomplete | Open | Existing immutable versions, typed answers, child/household authorization, and audit evidence remain live. |
| Reporting | Birthday/promotion, visitor/absence/outreach, PDF, scheduled aggregation, and delivery metrics are incomplete | Open | Existing bounded aggregate reports and formula-safe CSV remain live. |
| Branding | Approved asset pipeline and propagation to favicon/PWA/login/print/email/welcome surfaces are incomplete | Open / asset-dependent | Existing persistent colors/names, contrast validation, and shell propagation remain live. |
| Planning Center migration | Provider-specific mapping/checklist and real connector remain gated; synthetic apply/resume/reconciliation/rollback were previously absent | Partially implemented in this slice | Synthetic batches now execute idempotently and resumably into isolated rehearsal records; rollback marks compensating state and preserves audit history. No household, child, guardian, membership, or pickup authority is created. |
| Cross-module integration | Volunteer reminders, consent-aware community publication, family-verification linkage, and richer cross-module report metrics remain incomplete | Open | Requires the later notification resolver/provider and policy-approved workflows; no external delivery is claimed. |

## Recovery coverage

The common client utility is available at `src/lib/firebase/outcome-recovery.ts`. Existing server idempotency remains the authority. Current tests cover direct success, lost response with committed status, absent status, and rejected authorization. Connected adoption now covers the highest-consequence attendance, pickup, correction, family, forms, migration, volunteer, emergency, and service-lifecycle actions. Deployed/App Check verification and a few older administrative commands remain tracked limitations.

## Volunteer recurrence evidence

The callable emulator workflow now verifies valid template persistence, deterministic generation across service instances, conflict skipping when an assignment already overlaps, idempotent replay, and changed-payload rejection. Generated assignments are drafts for administrative publication; no assignment is created for a cancelled service, unavailable classroom, expired clearance/training, missing approval, blackout date, or unavailable volunteer. Reminder records are deterministic in-app records processed by the existing scheduled maintenance function; FCM and physical delivery remain external acceptance requirements.

## Migration rehearsal evidence

The synthetic callable workflow validates an approved preview, executes bounded batches with a revision checkpoint, persists provenance and `authorizationGranted: false`, supports a subsequent batch after an interrupted/partial run, and compensates records on rollback rather than deleting them. Callable integration coverage verifies administrator-only execution, non-administrator denial, operation-status recovery, no imported family records, and rollback of all three synthetic rows.

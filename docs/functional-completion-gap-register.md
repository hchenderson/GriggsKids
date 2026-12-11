# Functional completion gap register

Checkpoint: `v0.10.6-functional-completion-recovery-migration` (`60721e5`, PR #54), deployed as App Hosting rollout `build-2026-12-11-001`. This register records requirement-level gaps found from the traceability matrix and implementation review. It is synthetic-only evidence; it does not close deployed-role, App Check, provider, policy, or physical acceptance gates.

| Area | Requirement-level gap | Status at this checkpoint | Action/evidence |
| --- | --- | --- | --- |
| Operational recovery | Consequential clients lacked a shared status lookup and explicit outcome-unknown recovery contract | Implemented in this slice, targeted-tested | `getOperationStatus` is allowlisted, actor/admin scoped, path-bound, and returns only `committed` or `not_found`; `executeWithOutcomeRecovery` never converts an uncertain release into success. |
| Volunteer scheduling | Template-to-instance recurrence and reminders remain incomplete | Open / later integration slice | Existing eligibility, conflict, response, substitute, and participation commands remain authoritative; notification delivery is not fabricated. |
| Community | Media consent processing, classroom audiences, polls, scheduled publishing, and general delivery are incomplete | Open / partly external | Existing moderation and private feed remain live; media/provider work requires approved processor and delivery design. |
| Forms and consent | Conditional branching, richer templates, response review/history, revocation reporting, and event-specific scope are incomplete | Open | Existing immutable versions, typed answers, child/household authorization, and audit evidence remain live. |
| Reporting | Birthday/promotion, visitor/absence/outreach, PDF, scheduled aggregation, and delivery metrics are incomplete | Open | Existing bounded aggregate reports and formula-safe CSV remain live. |
| Branding | Approved asset pipeline and propagation to favicon/PWA/login/print/email/welcome surfaces are incomplete | Open / asset-dependent | Existing persistent colors/names, contrast validation, and shell propagation remain live. |
| Planning Center migration | Provider-specific mapping/checklist and real connector remain gated; synthetic apply/resume/reconciliation/rollback were previously absent | Partially implemented in this slice | Synthetic batches now execute idempotently and resumably into isolated rehearsal records; rollback marks compensating state and preserves audit history. No household, child, guardian, membership, or pickup authority is created. |
| Cross-module integration | Volunteer reminders, consent-aware community publication, family-verification linkage, and richer cross-module report metrics remain incomplete | Open | Requires the later notification resolver/provider and policy-approved workflows; no external delivery is claimed. |

## Recovery coverage

The common client utility is available at `src/lib/firebase/outcome-recovery.ts`. It is ready for adoption by each consequential connected UI. Existing server idempotency remains the authority. Current tests cover direct success, lost response with committed status, absent status, and rejected authorization. Full UI adoption across every older command remains a tracked integration task.

## Migration rehearsal evidence

The synthetic callable workflow validates an approved preview, executes bounded batches with a revision checkpoint, persists provenance and `authorizationGranted: false`, supports a subsequent batch after an interrupted/partial run, and compensates records on rollback rather than deleting them. Callable integration coverage verifies administrator-only execution, non-administrator denial, operation-status recovery, no imported family records, and rollback of all three synthetic rows.

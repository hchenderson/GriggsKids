# Consequential outcome-recovery coverage

Phase VI checkpoint: the staff-invitation create/accept/cancel workflow retains stable operation keys and status recovery. This slice additionally ensures a recovered invitation result never contains the one-time token; terminal invitation transitions remove the token-hash document. The current limitation is acceptance/CI and deployed-role evidence, not secret rediscovery through the operation-status path.

Baseline: public-safe final security release commit `121d511d8aa4e95faa5415db277f9ba58b79adf3`, tag `v0.11.2-final-security-release`. The SR-20 correction is merged, deployed, and covered by the invitation retention/replay tests; physical and provider acceptance remain separate gates.

The client retains one stable idempotency key for a consequential request. `executeWithOutcomeRecovery` performs a bounded status lookup after transport loss and exposes `confirmed`, `rejected`, or `unknown`; an unknown child-release outcome is never rendered as success.

| Workflow | Stable key and status lookup | Connected UI evidence | Current limitation |
| --- | --- | --- | --- |
| Parent pre-check-in / physical arrival | `transition_attendance` | Local connected browser and callable emulator | Deployed App Check role acceptance remains open |
| Classroom transfer | `transfer_attendance` | Local connected browser and callable emulator | Physical classroom workflow remains open |
| Pickup credential issue / replacement | `issue_pickup_credential`, `replace_pickup_credential` | Local connected browser and callable emulator | Physical pass handling remains open |
| Credential verification / final release | `verify_pickup_credential`, `transition_attendance` | Local connected browser and callable emulator | Physical identity and handoff acceptance remain open |
| Classroom and emergency headcounts | `record_classroom_headcount`, `reconcile_classroom_headcount`, `record_headcount`, `emergency_headcount` | Local connected browser and callable emulator | Emergency drill remains operator-dependent |
| Attendance corrections | `propose_attendance_correction`, `review_attendance_correction` | Local connected browser and callable emulator | Independent operational review remains required |
| Family approvals | `review_parent_registration`, `review_family_change_request` | Local connected browser and callable emulator; parent-registration replay now actor/payload bound | Deployed role acceptance remains open |
| Service lifecycle | `save_service_definition`, `service_instance_cancel`, `service_instance_close` | Local connected browser and callable emulator | Staging role acceptance remains open |
| Emergency operations | `activate_emergency`, `reconcile_subject`, `record_headcount`, `update_emergency` | Local connected browser and callable emulator | Offline/emergency physical drill remains open |
| Forms and consent | `save_form_version`, `submit_form_response`, `revoke_form_consent` | Local connected browser and callable emulator | External delivery is intentionally simulated |
| Volunteer substitutions and scheduling | `save_volunteer_schedule_template`, `generate_volunteer_schedule`, `request_volunteer_substitute`, `accept_volunteer_substitute`, `respond_to_volunteer_assignment` | Local connected browser and callable emulator | Reminder/provider delivery remains simulated |
| Migration rehearsal | `review_migration`, `execute_migration_rehearsal`, `rollback_migration_rehearsal` | Local connected browser and callable emulator | Real provider connection remains gated |

Legacy administrative writes retain server idempotency and revision checks but are not all connected to the common client recovery helper. Their consequence classification is:

| Legacy write family | Consequence | Current disposition | Production impact |
| --- | --- | --- | --- |
| Household/profile editing | Medium; can change operational family data but is not a release authorization path | Safe server retry/revision behavior exists; common client status recovery remains incomplete | Not a demonstrated child-release blocker; require clear unknown-outcome handling before live family administration |
| Community moderation | Low to medium; can affect publication state and audience visibility | Server idempotency/revision checks remain; common client recovery is incomplete | Not a demonstrated release blocker; production use should retain audit and operator confirmation |
| Incident amendments | High record-integrity consequence because safety history may be changed, though it cannot release a child | Connected UI now uses the common helper for submission and review/amendment actions; server idempotency/revision checks remain | Production acceptance still requires operator confirmation and policy review |
| Organization settings | High configuration consequence when changing check-in, pickup, or safeguarding-related settings | Connected UI now uses the common helper with explicit unknown-outcome handling; server validation/idempotency/revision checks remain | Production gate for consequential policy changes and owner acceptance |
| Staff invitations | High access-control consequence because acceptance can activate membership/roles | Create, accept, and cancel UI actions now use the common helper; new acceptance requests bind organization, actor, command, payload, and stable operation key | Deployed role acceptance and invitation-retention review remain production gates |

These are hardening and acceptance gates, not demonstrated vulnerabilities. They are not used as child-release authorization paths; no new application change is justified without a concrete response-loss defect. The release remains blocked by the broader production gates already listed in the register.

## Recovery test classes

- Confirmed commit after a lost response: status lookup returns the committed result without a second mutation.
- Missing operation record: the UI remains outcome-unknown and does not auto-submit a new request.
- Rejected authorization or stale revision: the UI reports rejection and refreshes the authoritative projection.
- Changed payload or actor reuse: the server rejects the idempotency-key replay.
- Session or permission change: status lookup rechecks active membership and actor/admin scope.

This matrix is synthetic local/emulator evidence. It does not close supported-browser App Check, deployed role acceptance, physical release, physical FCM, MFA/recovery, backup restoration, or production approval gates.

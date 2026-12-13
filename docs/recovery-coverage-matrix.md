# Consequential outcome-recovery coverage

Checkpoint: application `5b29a014` / `v0.11.0-unified-design-system`; documentation acceptance update pending merge.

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

Legacy administrative writes such as household/profile editing, community moderation, incident amendments, organization settings, and staff invitations retain server idempotency and revision checks but are not all connected to the common client recovery helper. They are not used as child-release authorization paths, and no demonstrated safety defect is recorded for this limitation. Broader adoption remains a production-readiness hardening task and should be prioritized before live activation if those writes are enabled operationally.

## Recovery test classes

- Confirmed commit after a lost response: status lookup returns the committed result without a second mutation.
- Missing operation record: the UI remains outcome-unknown and does not auto-submit a new request.
- Rejected authorization or stale revision: the UI reports rejection and refreshes the authoritative projection.
- Changed payload or actor reuse: the server rejects the idempotency-key replay.
- Session or permission change: status lookup rechecks active membership and actor/admin scope.

This matrix is synthetic local/emulator evidence. It does not close supported-browser App Check, deployed role acceptance, physical release, physical FCM, MFA/recovery, backup restoration, or production approval gates.

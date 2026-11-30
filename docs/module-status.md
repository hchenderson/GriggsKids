# Module status

This repository is a working production foundation, not a claim that every requested ministry workflow is ready for live children. “Core” means implemented and testable now; “foundation” means schemas/security/UI boundaries exist but the complete administrative workflow still needs implementation and staging validation.

| Module | Status | Current boundary |
| --- | --- | --- |
| Authentication and onboarding | Foundation | Account creation, verification, providers, and registration submission exist; approval/MFA administration remains. |
| Organization management | Foundation | Isolation, switching UI, roles, branding, and feature schema exist; provisioning console remains. |
| Families and households | Foundation | Secure relationship model and UI exist; transactional change approval remains. |
| Child profiles | Foundation | Public/private data separation and access rules exist; full editor and promotion workflow remain. |
| Check-in and check-out | Core | State machine, transactional commands, idempotency, audit, UI, and pickup verification exist. |
| Classroom management | Core foundation | Live roster actions and assigned-room authorization exist; real-time Firestore adapter and transfer command remain. |
| Volunteer management | Foundation | Eligibility model/UI exists; clearance administration remains. |
| Volunteer scheduling | Foundation | Schedule UI and data boundaries exist; recurrence, drag/keyboard editor, and substitute transaction remain. |
| Community board | Foundation | Private chronological/moderation UI exists; persistence, comments, reactions, and reports remain. |
| Notifications and communications | Foundation | Data boundaries and redaction policy documented; delivery providers and inbox workflow remain. |
| Ministry calendar | Foundation | Time-zone model and UI exist; recurrence expansion Function remains. |
| Event registration | Extension point | Organization-scoped data model only. |
| Curriculum | Extension point | Access and Storage rules exist; authoring/version UI remains. |
| Digital forms and consent | Extension point | Versioned model documented; form builder/signature workflow remains. |
| Attendance and reporting | Core foundation | Attendance history and aggregate UI exist; production aggregation/export jobs remain. |
| Administrative management | Foundation | Permission model exists; complete admin console remains. |
| Customizable branding | Foundation | Organization branding schema/UI consumption exists; editor and asset validation remain. |
| Planning Center migration | Extension point | External identifiers and migration collection reserved; importer/dry-run/reconciliation remain. |
| Kiosk and printing | Foundation | Restricted roles and check-in UI exist; device enrollment and printer agent remain. |
| Emergency operations | Foundation | Offline procedure and emergency data boundary exist; live reconciliation console remains. |
| Audit logging | Core | Attendance/pickup audit writes and owner-only read rules exist; audit viewer/export remains. |
| System health and maintenance | Foundation | Scheduled credential cleanup and CI exist; health dashboard/alerts/retention jobs remain. |

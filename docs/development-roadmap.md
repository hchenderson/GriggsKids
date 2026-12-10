# Griggs Kids development roadmap

This roadmap records the owner-approved order after the `v0.9.10-priority1-independent-verification` checkpoint. It does not change the production-readiness gates in the security remediation register.

Volunteer management is released as `v0.10.0-volunteer-management-scheduling`; community and communications as `v0.10.1-community-communications`; digital forms and consent as `v0.10.2-digital-forms-consent`; reporting and analytics as `v0.10.3-reporting-analytics`; branding and customization as `v0.10.4-branding-customization`; and the synthetic Planning Center migration rehearsal as `v0.10.5-planning-center-migration-rehearsal`. The six owner-approved slices are complete for their released scopes. The current application remains synthetic-only and no provider, App Check, physical, or production gate is closed by these releases.

1. **Volunteer management and scheduling** — live profiles, clearance/training/qualification eligibility, availability and blackout dates, service/classroom assignments, recurring templates, weekly/monthly views, drafts/publication, conflict and staffing checks, responses, substitutes, participation history, and later reminder integration.
2. **Community and communications** — private feed, moderation, consent-aware media processing, in-app notifications, FCM, preferences, support inbox, and transactional email abstraction.
3. **Digital forms and consent** — immutable versioned forms, typed acknowledgments, child/household authorization, and immutable response evidence are released; conditional fields, richer templates, response review/history, revocation/reporting, and event-specific consent remain open.
4. **Reporting and analytics** — reconciled attendance, volunteer fulfillment, engagement/forms/notifications metrics, bounded exports, and privacy-preserving report access (released).
5. **Branding and customization** — organization-scoped names/colors, contrast validation, preview, and shell propagation are released as `v0.10.4-branding-customization`; approved assets and later favicon/PWA/login/print/email propagation remain open.
6. **Planning Center migration** — synthetic normalized preview and audited rehearsal approval are released as `v0.10.5-planning-center-migration-rehearsal`; provider-specific mapping, validation against an approved source sample, resumable apply/rollback, reconciliation, and separately authorized real import work remain open.

Deferred expansion milestones: kiosk and printing, events, and curriculum. Kiosk software may not be started during the current volunteer milestone. Physical printer/camera/tablet acceptance, App Check role acceptance, operator/provider findings, church policy approval, and production activation remain separate gates.

Every milestone must preserve organization/household isolation, server authorization, default-deny rules, audit history, idempotency, safe retries, sensitive-data minimization, session cleanup, App Check, synthetic-only staging, and a recoverable handoff checkpoint. The next feature milestone is owner-selected; do not automatically start kiosk, printing, events, curriculum, migration apply, or real-data work.

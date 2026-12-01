# Module status

Last audited: 2026-12-01 against the original master prompt and Phase II requirements. The requirement-level source of truth is [`requirements-traceability.md`](requirements-traceability.md). “Core” does not mean production-ready: live UI integration, the remaining callable/concurrency matrix, staging verification, policy approvals, and physical operations remain launch gates.

| Module | Verified status | Implemented boundary | Next completion gate |
| --- | --- | --- | --- |
| Authentication and onboarding | Partially implemented | Firebase sign-in/register UI, verified-email registration submission, non-enumerating household reference, transactional admin approval backend, explicit-grant review console and callable registration integration | MFA/recovery/provider staging tests, rejection/reapproval integration variants and live UI smoke test |
| Organization management | Partially implemented | Organization-nested model, active membership checks, typed feature flags, multi-role permissions | Provisioning/settings commands, secure live switch context, feature enforcement and admin UI |
| Families and households | Partially implemented | Multiple-household relationship records and explicit independent guardian grants created by reviewed registration | Consequential change proposals, custody/temporary caregiver UI, full history and policy approval |
| Child profiles | Partially implemented | Minimum/public and private record boundaries; parent and assigned-teacher rules | Validated CRUD/editor, medical/accommodation/consent workflows and projections |
| Check-in and check-out | Core backend / incomplete integration | Authoritative state machine, transactions, idempotency, handoff distinction, release evidence/audit, reviewed corrections and simultaneous-checkout emulator coverage | Live client adapter, service-window checks, QR/kiosk/guest flows and remaining concurrency tests |
| Pickup security | Core backend / incomplete integration | HMAC token, persisted rate-limited verification, single-use concurrent checkout, restriction time-of-check recheck, deterministic lost-pass replacement | Digital pass/scanner/print UI and emulator tests for replay/replacement concurrency |
| Classroom management | Partially implemented | Assigned teacher/volunteer roster scope, roster UI, transactional transfer, final-seat concurrency and live-config-aware parent-assistance operations | Complete live roster transitions, eligibility/recommendations, headcount, promotions and transfer UI |
| Volunteer management | UI without complete backend | Profile collection boundary and synthetic administration view | Eligibility/clearance/training commands, expiry enforcement, attendance and tests |
| Volunteer scheduling | UI without complete backend | Calendar/assignment presentation and schedule paths | Recurrence, drafts/publication, accessible editor, conflicts, responses, substitutes and reminders |
| Community board | UI without complete backend | Private chronological presentation; approved/author/admin reads; direct media writes safely denied | Post/moderation/comment/reaction/poll commands and protected consent-aware image processor |
| Notifications and communications | Early partial implementation | Registration decisions and parent-assistance requests create genuine private inbox items; assistance previews are neutral and revoked-member reads are denied | General inbox UI, recipient preview, preferences/quiet hours, FCM, provider abstraction and delivery status |
| Ministry calendar | UI without complete backend | Synthetic unified calendar | Time-zone recurrence generator and live service/event/curriculum/schedule sources |
| Event registration | Not implemented | Organization-scoped read boundary only | Capacity/waitlist/eligibility/consent/volunteer/check-in transactions and UI |
| Curriculum | UI without complete backend | Staff read and restricted Storage boundary; synthetic recaps | Series/lesson authoring, resources, calendar/scheduled publication, parent guides |
| Digital forms and consent | Not implemented | Versioned collection shape documented; consent permission modeled | Schema DSL, immutable versions, renderer, acknowledgments, history, completion tracking |
| Attendance and reporting | Core records / incomplete integration | Authoritative records, two-person correction amendments with live-config-aware review UI, and synthetic report experience | Reconciled metrics/aggregation, live report adapters, event/visitor/absence/outreach, CSV/PDF exports and staging correction smoke test |
| Administrative management | Partially implemented | Composable RBAC and default-deny mutation boundaries | Member/permission/settings/export/retention consoles and complete command coverage |
| Customizable branding | Foundation | Basic name, primary/accent, logo path schema and shared shell | Full asset/color schema, admin editor, interactive contrast preview and all-surface propagation |
| Planning Center migration | Not implemented | External-ID and migration paths reserved; access-grant invariant documented | Official API/CSV research, staged importer, fixtures, dry run, approval, resume and rollback |
| Kiosk and printing | Foundation | Restricted roles, kiosk denial tests, check-in/print affordances | Device enrollment/reset, print queue/leasing, label renderer, simulator and outbound local agent |
| Emergency operations | Foundation | Physical presence semantics, conservative offline procedure and emergency path | Activation/snapshot/headcount/reconciliation backend, role-scoped live UI and tabletop exercise |
| Incident reporting and parent assistance | Partially implemented | Parent assistance has physically-present/assigned-room validation, neutral guardian inbox notices, acknowledgment/escalation/resolution commands, live UI, audit and revocation coverage; incident storage remains restricted | Incident commands/amendments/attachments plus staging notification and classroom-policy verification |
| Audit logging | Partially implemented | Registration, attendance, transfer, correction, parent-assistance, pickup verification/replacement/release audit writes; owner-only reads | Standard event schema, remaining commands, viewer/search/export and retention |
| System health and maintenance | Foundation | Scheduled pickup expiry, CI, conservative App Hosting config | Health aggregation/dashboard, job/printer/backups/deployment state, monitoring and cost alerts |
| PWA and offline safety | Partially implemented | Manifest, static offline shell, minimal service worker that excludes ministry records | Updates/install guidance, push, connectivity, shared-device logout and physical iOS/iPad checks |
| Security verification | Partially implemented | Structured threat model, 24 Rules tests and 5 callable integration workflows cover cross-org, family, room, kiosk, revocation, restriction timing, assistance lifecycle, correction dual control/staleness, capacity and concurrent checkout boundaries | Complete remaining callable/concurrency matrix, resolve residual launch risks, App Check/MFA staging, independent review |
| GitHub delivery | Verified with plan limitation | Private repository, origin/main, releases through `v0.3.0-attendance-corrections`, green PRs #10–#13, zero-result artifact-only CodeQL and Dependabot | GitHub Pro is required for private-repository branch rules; native CodeQL ingestion also remains unavailable |
| Firebase staging | Blocked by billing authorization | Existing candidate `griggskids-abe36` inspected; owner access confirmed; no unrelated project modified | Explicit Blaze/billing authorization, API/product enablement, isolated staging configuration and smoke test |

## Current verified milestone

- Baseline commit `7dd9801` is tagged `v0.1.0-foundation` and pushed to private `hchenderson/GriggsKids`.
- Local baseline passed lint, strict type checking, unit tests, Functions build, production Next.js build, Firestore rules, Playwright, and dependency audit.
- Phase II safeguarding work now adds explicit registration approval grants, release evidence, restriction rechecks, lost-credential replacement, classroom transfers, tighter assigned-room reads, and Storage media revocation controls.
- Firestore and Storage emulator suites pass 24 positive/negative tests on the active feature branch.
- Registration submission and explicit child-by-child approval now have live Firebase client adapters with safe disabled synthetic-preview states.
- Responsive review evidence is recorded in [`ui-ux-review.md`](ui-ux-review.md); axe-core automation covers critical parent and staff flows, while Safari and physical-device verification remain open.
- Auth/Functions/Firestore emulator integration now verifies registration approval, persisted failed pickup attempts, scan-to-release restriction changes, revoked-token membership checks, simultaneous checkout, final-room-capacity claims, cross-organization callable denial and the parent-assistance lifecycle.
- Attendance correction integration verifies independent approval, proposer self-review denial, idempotent review, one immutable amendment and stale-revision rejection.
- Parent assistance verifies physical-presence and assigned-room gates, active authorized-recipient resolution, neutral inbox payloads, idempotent acknowledgment/resolution, stale-revision rejection, escalation, audit and post-revocation denial.

No live children’s data, production environment, real Planning Center import, or hardware compatibility is approved or represented as tested.

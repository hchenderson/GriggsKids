# Griggs Kids

Griggs Kids is a security-first, multi-organization children's ministry Progressive Web Application. This repository contains a functional operations interface, shared domain and authorization logic, Firebase Security Rules, second-generation Cloud Functions, emulator tests, browser tests, and App Hosting configuration.

The interface uses synthetic records only. Never import or enter real child information into development, test, screenshots, or automated test environments.

## What is implemented

- Responsive PWA shell with organization-scoped feature flags.
- Email/password and Google authentication entry points with email verification; Apple remains unavailable.
- Parent account creation that grants no record access before administrative approval.
- Transactional attendance lifecycle with authoritative timestamps, idempotency, state validation, and audit history.
- Distinct pre-check, on-site check-in, physical handoff, pickup request, and checkout states.
- Short-lived, high-entropy pickup credentials with rate-limited verification, partial-child authorization, revocation, restrictions that override credential possession, and single-use checkout verification.
- Check-in, classroom, family, volunteer, community, calendar, and reporting previews using synthetic data; these are not complete live operational workflows.
- Per-request organization membership checks and prompt revocation through Firestore membership documents.
- Firestore and Storage rules that default-deny, isolate organizations, and split medical/pickup details from ordinary child records.
- Offline contingency page that never claims cached child records are authoritative.
- Node 24 (24.12+) Firebase App Hosting and second-generation Functions configuration; strict engine checks prevent unsupported dependency installation.
- Vitest domain tests, Firestore/Storage emulator rules tests, Playwright browser tests, dependency audit, CI, Gitleaks/Semgrep CE, and Dependabot.

See [module status](docs/module-status.md) for an honest boundary between working foundations and modules that still need production implementation.

## Local development

Requirements:

- Node.js 24.12 or newer in major 24 (see `.nvmrc`).
- npm 11 or a compatible npm release.
- Java 21 for Firestore emulator tests.
- A Firebase CLI login only when connecting real Firebase projects.

```bash
nvm use
npm ci
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. Without Firebase configuration the application deliberately exposes only labeled synthetic preview data; authentication mutations remain disabled.

For the connected local environment used by Antigravity, start the complete isolated stack instead:

```bash
npm run dev:local
```

This builds the local Functions artifact, starts only the Auth, Firestore, Functions, and Storage emulators under the demo-only project `demo-griggs-kids-local`, seeds 172 synthetic documents and eight role accounts, and starts the same Next.js application components with emulator configuration. Open `http://127.0.0.1:3000`; the top indicator reads `Local Development · Emulator data only`. Stop the command with Ctrl-C; no cloud Firebase resource is used.

The first local start creates `.local-emulator-access.local` with mode `0600`. It contains the eight synthetic local passwords and is ignored by Git. Use it only on the development machine; do not paste its contents into chat, screenshots, issue comments, logs, or commits. Account email addresses are `local-owner@example.invalid`, `local-administrator@example.invalid`, `local-teacher@example.invalid`, `local-volunteer@example.invalid`, `local-parent@example.invalid`, `local-pending@example.invalid`, `local-restricted@example.invalid`, and `local-caregiver@example.invalid`. The labels and role assignments are also printed without passwords when provisioning completes. The `pending` account intentionally has no organization membership; `restricted` and `caregiver` retain their limited child grants.

Local emulator data is isolated from staging: the local client requires `NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true` and a `demo-` project, while staging uses `griggskids-abe36`, App Check, and the existing synthetic staging organization. Do not replace the local command's environment with staging values.

Useful checks:

```bash
npm run lint
npm run typecheck
npm test
npm run functions:build
npm run test:functions-artifact
npm run build
npm run test:rules
npm run test:integration
npm run test:e2e
npm run test:e2e:live
```

`test:e2e:live` builds the production application with forced local-only configuration, then exercises genuine Firebase Auth, Firestore and callable workflows in the `demo-griggs-kids-integration-test` project. It must not run alongside other emulator suites on the same ports. It verifies parent pickup issuance/replacement, offline clearing, sign-out and late-response revocation on desktop and mobile Chromium. These are synthetic emulator tests, not staging, Safari or physical-device evidence.

## Firebase environments

Use four isolated environments: development and testing must use local emulators with non-production synthetic identities; the live callable/browser harness forces a `demo-` project identity. Staging and production require two distinct authorized Firebase/Google Cloud projects. Do not point development/test aliases at either cloud environment. Do not reuse databases, buckets, Auth users, service accounts, App Check registrations, Scheduler jobs, or secrets between staging and production. Project creation and billing still require explicit approval.

Detailed setup and release steps are in [deployment.md](docs/deployment.md). Architecture, trust boundaries, and the organization-scoped data model are documented in [architecture.md](docs/architecture.md) and [data-model.md](docs/data-model.md).

## Continuation and operational planning

- [Current handoff and blockers](docs/handoff.md)
- [Requirements completion matrix](docs/requirements-traceability.md)
- [Persistent development checklist](docs/development-checklist.md)
- [Cost assumptions and controls](docs/cost-estimates.md)
- [Sunday rehearsal checklists](docs/sunday-operations.md)
- [Planning Center transition gates](docs/planning-center-transition.md)

The operating guides are preparation documents, not approval for live child supervision, real-data imports or production activation.

## Security reporting

Do not open a public issue for a vulnerability or exposed child/family record. Notify the repository owner privately, preserve evidence without copying sensitive data, revoke affected access, and follow the incident response procedure in [security.md](docs/security.md).

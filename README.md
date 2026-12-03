# Griggs Kids

Griggs Kids is a security-first, multi-organization children's ministry Progressive Web Application. This repository contains a functional operations interface, shared domain and authorization logic, Firebase Security Rules, second-generation Cloud Functions, emulator tests, browser tests, and App Hosting configuration.

The interface uses synthetic records only. Never import or enter real child information into development, test, screenshots, or automated test environments.

## What is implemented

- Responsive PWA shell with organization-scoped feature flags.
- Email/password, Google, and Apple authentication entry points with email verification.
- Parent account creation that grants no record access before administrative approval.
- Transactional attendance lifecycle with authoritative timestamps, idempotency, state validation, and audit history.
- Distinct pre-check, on-site check-in, physical handoff, pickup request, and checkout states.
- Short-lived, high-entropy pickup credentials with rate-limited verification, partial-child authorization, revocation, restriction override, and single-use checkout verification.
- Live check-in, classroom, family, volunteer, community, calendar, and reporting experiences using synthetic preview data.
- Per-request organization membership checks and prompt revocation through Firestore membership documents.
- Firestore and Storage rules that default-deny, isolate organizations, and split medical/pickup details from ordinary child records.
- Offline contingency page that never claims cached child records are authoritative.
- Node 22 Firebase App Hosting and second-generation Functions configuration.
- Vitest domain tests, Firestore emulator rules tests, Playwright browser tests, dependency audit, CI, CodeQL, and Dependabot.

See [module status](docs/module-status.md) for an honest boundary between working foundations and modules that still need production implementation.

## Local development

Requirements:

- Node.js 22 (see `.nvmrc`).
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

Useful checks:

```bash
npm run lint
npm run typecheck
npm test
npm run functions:build
npm run build
npm run test:rules
npm run test:integration
npm run test:e2e
npm run test:e2e:live
```

`test:e2e:live` builds the production application with forced local-only configuration, then exercises genuine Firebase Auth, Firestore and callable workflows in the `demo-griggs-kids-integration-test` project. It must not run alongside other emulator suites on the same ports. It verifies parent pickup issuance/replacement, offline clearing, sign-out and late-response revocation on desktop and mobile Chromium. These are synthetic emulator tests, not staging, Safari or physical-device evidence.

## Firebase environments

Use four separate Firebase/Google Cloud projects—development, testing, staging, and production. Copy `.firebaserc.example` to `.firebaserc` and replace the placeholder project IDs. Do not reuse databases, buckets, Auth tenants, service accounts, App Check registrations, Scheduler jobs, or secrets between environments.

Detailed setup and release steps are in [deployment.md](docs/deployment.md). Architecture, trust boundaries, and the organization-scoped data model are documented in [architecture.md](docs/architecture.md) and [data-model.md](docs/data-model.md).

## Security reporting

Do not open a public issue for a vulnerability or exposed child/family record. Notify the repository owner privately, preserve evidence without copying sensitive data, revoke affected access, and follow the incident response procedure in [security.md](docs/security.md).

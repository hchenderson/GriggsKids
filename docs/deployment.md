# Deployment runbook

No Firebase project, GitHub remote, or production environment was available in the workspace, so this repository is prepared for deployment but has not been connected to live infrastructure.

## Environment topology

Create four independent Firebase/Google Cloud projects:

| Environment | Purpose | Data policy | App Hosting branch |
| --- | --- | --- | --- |
| Development | local/integration work | synthetic only | `develop` |
| Testing | CI and automated integration | generated synthetic only | none required |
| Staging | release rehearsal | synthetic or formally anonymized only | `staging` |
| Production | live ministry operation | approved real data | `main` |

Copy `.firebaserc.example` to `.firebaserc` and replace every placeholder. Project IDs are configuration, not application logic.

## Project provisioning

For each project:

1. Enable the Blaze plan, Firebase Authentication, Cloud Firestore, Cloud Storage, Cloud Functions, App Check, App Hosting, Cloud Scheduler, Secret Manager, Cloud Logging, and required APIs.
2. Select a region compatible with organizational policy. The current Functions default is `us-central1`; change it before first deployment if required because migrating functions later is operationally significant.
3. Register a distinct web app and reCAPTCHA Enterprise App Check application.
4. Configure email/password and approved Google/Apple providers. Do not enable public organization provisioning.
5. Require MFA for administrator accounts through Identity Platform policy.
6. Create the initial platform administrator and organization through an audited bootstrap tool, not a client-side write.

## Configuration

The Firebase web API key, Auth domain, project ID, bucket, messaging sender ID, web app ID, and reCAPTCHA site key are client configuration—not server secrets. Add the `NEXT_PUBLIC_*` values from `.env.example` as standard App Hosting variables for each backend. A public-prefixed value is compiled into the browser bundle and must never contain a secret.

Create the server-only pickup pepper separately in every environment:

```bash
firebase use development
firebase functions:secrets:set PICKUP_TOKEN_PEPPER
```

Use at least 32 cryptographically random bytes. Do not paste the value into `.env`, GitHub Actions, issue trackers, or chat. Grant only the Functions runtime identity access.

## Validate before deployment

```bash
nvm use
npm ci
npm audit --audit-level=high
npm run lint
npm run typecheck
npm test
npm run test:rules
npm run functions:build
npm run build
npm run test:e2e
```

Use Node 22 locally and in CI. The repository's `package.json`, `.nvmrc`, Firebase Functions runtime, and App Hosting configuration are aligned to Node 22.

## Deploy backend resources

Deploy first to development, then staging. Never run the production command from an unreviewed branch.

```bash
firebase use development
firebase deploy --only firestore:rules,firestore:indexes,storage,functions
```

Confirm deployed rule versions, function region/runtime, Scheduler job identity, Secret Manager access, and Cloud Logging entries. Exercise pickup and cross-organization denial scenarios against the deployed development project.

## App Hosting and GitHub

Create a private GitHub repository, require pull requests and CI checks on `main`, enable secret scanning and Dependabot, and connect the Firebase App Hosting backend to the appropriate branch. App Hosting automatic rollouts should remain enabled only after branch protection is active. The checked-in `apphosting.yaml` sets conservative scaling limits; configure environment variables in each backend's settings.

Use separate App Hosting backends/projects for development, staging, and production. A push to the live branch triggers a rollout; verify the Firebase App Hosting GitHub check and rollout logs before promoting the next environment.

## App Check rollout

1. Deploy registered clients with App Check token auto-refresh.
2. Monitor valid/invalid request metrics in development and staging.
3. Correct kiosk, CI, and local-debug registration gaps.
4. Enable enforcement in staging and run full operational tests.
5. Enable production enforcement product-by-product with rollback ownership assigned.

## Rollback

App Hosting rollback uses a prior known-good rollout. Functions and rules are versioned from Git commits; redeploy the last approved commit rather than editing the console. Database schema changes must be backward compatible for at least one release so application rollback remains possible.

# Production architecture plan

Status: design and provisioning plan only. No production Firebase project, billing account, service identity, database, storage bucket, or App Hosting backend has been created by this plan.

## Isolation

Staging remains `griggskids-abe36` and continues to contain synthetic records only. Production must use a separate Firebase project, separate App Hosting backend, separate Firestore database and indexes, separate Storage bucket, separate Functions runtime identities, separate Secret Manager versions, separate App Check registrations, separate FCM configuration, and separate logging/backup scopes. Staging Auth users, password hashes, tokens, credentials, secrets, incident artifacts, and records must never be copied into production.

The fail-closed provisioning helper now has two distinct modes. Dry-run emits the actual project-explicit command sequence; execution requires both the owner confirmation string and `GRIGGS_PRODUCTION_PROVISION_APPROVED=YES`, records only completed step IDs in a mode-0600 local state file, stops on the first failure, and never performs destructive rollback automatically.

```sh
npm run plan:production -- --project=griggskids-production
npm run plan:production -- --project=griggskids-production --confirm=I_UNDERSTAND_PRODUCTION_REQUIRES_EXPLICIT_APPROVAL
npm run provision:production -- --project=griggskids-production --billing-account=<OWNER_APPROVED_BILLING_ACCOUNT>
```

The dry-run command rejects the staging project and requires a production naming convention plus an explicit billing account. An owner-approved execution, when eventually authorized, is:

```sh
GRIGGS_PRODUCTION_PROVISION_APPROVED=YES \
npm run provision:production -- \
  --project=griggskids-production \
  --billing-account=<OWNER_APPROVED_BILLING_ACCOUNT> \
  --commit=<REVIEWED_COMMIT> \
  --confirm=I_UNDERSTAND_PRODUCTION_PROVISIONING_IS_APPROVED \
  --execute
```

Do not run the execution command during staging preparation. Creation remains an owner-approved action requiring billing, IAM, ownership, and launch authorization. The command does not copy staging Auth users or secrets and uses `apphosting.production.example.yaml` only as a placeholder template until production identifiers are approved.

## Provisioning order after explicit approval

1. Church-controlled Google Cloud/Firebase ownership, billing budget, and named operators.
2. Project APIs, regions, budgets, audit logging, and least-privilege runtime identities.
3. Authentication with invitation-only registration and administrator approval.
4. Firestore rules/indexes, Storage rules/lifecycle, and private defaults.
5. Functions, Scheduler, Secret Manager, App Check, and FCM registrations.
6. App Hosting with production environment values and no staging endpoints.
7. Isolated backup policy and restoration rehearsal.
8. Synthetic smoke test, restricted pilot, safeguarding approval, then separately authorized data import.

No step may enable live child-release operations or real-family access by default. Emergency suspension, rollback, incident response, and post-restore credential invalidation must be tested before pilot access.

## Launch controls

- Registration starts disabled or invitation-only.
- Initial owner and administrators are provisioned through an approved operator procedure.
- Pilot membership is allowlisted and synthetic until leadership authorizes real families.
- Feature activation is explicit for check-in, pickup, notifications, community publishing, and migration.
- Child release can be suspended by an authorized operator without weakening audit or safe supervision.
- Planning Center import remains a separately approved dry-run/cutover gate.

## Cost posture

No production cost has been incurred or measured. Existing planning assumptions and current rates are recorded in [`cost-estimates.md`](cost-estimates.md): a normal low-volume workload is projected in the low single-digit USD/month range before exceptional traffic, backups, paid email/SMS, or App Check assessment thresholds; an active staging-like workload is projected below $15/month under stated assumptions. These are not guarantees or billing caps. Before creation, the owner must set a budget alert, confirm regional SKUs and shared allowances, and approve backup, MFA, notification, and provider costs.

# Hosting and operating cost estimates

Reviewed 2026-12-03 against official pricing. USD, before tax. These are planning models, not a quote, a spending cap, measured production usage, or billing authorization. No staging deployment exists. Several modeled features, including media processing, notifications and backups, are not operational yet; see [module status](module-status.md).

## Approval and minimum cost

App Hosting requires Blaze even when usage fits no-cost allowances. Scale-to-zero can make idle compute inexpensive, but image storage, secrets, jobs, recovery data and other services can still incur charges. There is no defensible guaranteed $0 monthly operating cost for this platform. Do not link a billing account or enable paid infrastructure until the owner approves the project, billing account, region and budget. [Firebase App Hosting costs](https://firebase.google.com/docs/app-hosting/costs)

The existing candidate `griggskids-abe36` was inspected on Spark. Development and CI remain local/emulator-only. Staging and eventual production must be separate projects, even if they share a billing account. Do not assume each project gets another allowance for services whose free tier is account-wide.

## Rate assumptions

The model uses **regional Standard Firestore and Standard flat-namespace Storage in `us-central1`**, request-based compute, North American delivery and a 730-hour reference month. This is a calculation assumption, not approval of data location. Reprice for the chosen region, multi-region resilience, currency, negotiated discounts and actual SKUs before deployment.

| Component | Rate used before free allowances | Official reference |
| --- | --- | --- |
| App Hosting outgoing traffic | $0.20/GiB, treating all modeled traffic as uncached; cached rate is $0.15/GiB | [App Hosting](https://firebase.google.com/docs/app-hosting/costs) |
| Request-based compute | $0.000024/vCPU-second; $0.0000025/GiB-second; $0.40/million requests | [Cloud Run](https://cloud.google.com/run/pricing) |
| Firestore operations | $0.03/100,000 reads; $0.09/100,000 writes; $0.01/100,000 deletes | [Firestore regional pricing](https://cloud.google.com/firestore/pricing) |
| Firestore storage and recovery | About $0.15/GiB-month for database/indexes or PITR; $0.03/GiB-month for backup storage; restore $0.20/GiB | [Firestore regional pricing](https://cloud.google.com/firestore/pricing) |
| Private object storage and delivery | About $0.02/GiB-month stored; $0.12/GiB internet delivery at the modeled tier; $0.005/1,000 Class A and $0.0004/1,000 Class B operations | [Cloud Storage](https://cloud.google.com/storage/pricing) |
| Build, artifacts, logging | $0.006/build-minute; $0.10/GB-month artifacts; $0.50/GiB log ingestion; longer log retention extra | [App Hosting underlying services](https://firebase.google.com/docs/app-hosting/costs) |
| Scheduled jobs | $0.10/job per 31 days; paused jobs still count | [Cloud Scheduler](https://cloud.google.com/scheduler/pricing) |
| Secrets | About $0.06/active version-month at one location and $0.03/10,000 accesses; disabled versions still count | [Secret Manager](https://cloud.google.com/secret-manager/pricing) |

Free allowances can materially reduce the estimates below. Firestore's 50,000 reads, 20,000 writes and 20,000 deletes reset **daily**, not monthly, and apply to one database per project; backup/PITR/restore and TTL deletion are not covered by its free quota. A busy Sunday can exceed the daily quota despite low monthly totals. [Firestore billing](https://firebase.google.com/docs/firestore/pricing)

App Hosting provides 10 GiB/month of outgoing bandwidth allowance. Scheduler's three free jobs and Secret Manager's six versions/10,000 accesses are shared at billing-account scope. The model deliberately subtracts **none** of these allowances, avoiding promises about unused quota on a shared account. [App Hosting](https://firebase.google.com/docs/app-hosting/costs), [Scheduler](https://cloud.google.com/scheduler/pricing), [Secret Manager](https://cloud.google.com/secret-manager/pricing)

## Illustrative monthly workload

These synthetic assumptions describe possible future usage, not church records. Ten churches means ten isolated organizations within one application/database deployment, not ten separately deployed stacks. The event column is a complete event-month scenario, not a surcharge on the single-church column. Counts include a provisional allowance for authorization reads, audit writes, retries, listeners and maintenance, but must be replaced with measured staging usage. No large video hosting is included. This revision replaces the earlier broad ranges and monthly free-quota approximation with reproducible pre-allowance inputs; its smaller routine scenario is not a new claim about actual Griggs attendance or a reduction in supported product scope.

| Input | Griggs, routine | More community activity | Special-event month | Ten churches |
| --- | ---: | ---: | ---: | ---: |
| Active adult accounts / children | 150 / 100 | 500 / 200 | 450 / 400 | 1,500 / 1,000 |
| Document reads / writes / deletes | 300k / 60k / 10k | 1.5m / 300k / 30k | 1m / 300k / 30k | 4m / 800k / 80k |
| Server requests, including callable functions | 50k | 250k | 150k | 750k |
| App Hosting traffic, GiB | 10 | 50 | 25 | 150 |
| Private media delivered / stored, GiB | 5 / 5 | 80 / 40 | 20 / 10 | 200 / 100 |
| Media Class A / Class B operations | 1k / 20k | 5k / 160k | 2k / 40k | 10k / 400k |
| Firestore database plus indexes, GiB | 1 | 3 | 2 | 10 |

For compute, assume each request consumes one second at one vCPU and 0.5 GiB, with no concurrency discount. This is not a latency measurement. Each scenario additionally reserves 100 build minutes, 5 GB of artifact storage, four scheduled jobs, four active secret versions, 10,000 secret accesses and 1 GiB of logs. These common inputs cost $2.27 before allowances. Actual deployment-image sizes, cold starts and processing durations remain unmeasured.

The recovery model reserves seven full database-sized backup copies plus one database-sized PITR allocation. Actual billed incremental/retained bytes must be measured. This is a cost provision, not an implemented or tested backup policy.

| Modeled subtotal, before allowances | Griggs, routine | More community activity | Special-event month | Ten churches |
| --- | ---: | ---: | ---: | ---: |
| Compute | $1.28 | $6.41 | $3.85 | $19.24 |
| Firestore operations and live data | $0.30 | $1.17 | $0.87 | $3.43 |
| App Hosting bandwidth | $2.00 | $10.00 | $5.00 | $30.00 |
| Private storage, operations and delivery | $0.71 | $10.49 | $2.63 | $26.21 |
| Backup/PITR provision | $0.36 | $1.08 | $0.72 | $3.60 |
| Common build/operations inputs | $2.27 | $2.27 | $2.27 | $2.27 |
| **Modeled total** | **$6.92** | **$31.42** | **$15.34** | **$84.75** |
| Proposed monthly planning reserve, not a cap | $20–40 | $60–100 | $40–75 | $150–250 |

Totals use unrounded intermediate values. The reserves are engineering estimates for uncertainty and excluded services, not provider prices or reliable upper bounds. Budget staging separately; an initial $10–25 monthly reserve is a proposal only. Sustained abuse, an expensive job or large media traffic can exceed these ranges.

Preserve the earlier high-engagement envelope as a stress case: ten churches with 6,000 active adults, 80 million reads, eight million writes, 800,000 deletes, three million server requests, 300 GiB each of App Hosting traffic/media delivery/media storage, 30 GiB database/indexes, 50,000 Class A and one million Class B operations. The same model produces **$228.45/month before allowances**, excluding the services below; a provisional $400–700 reserve provides headroom but is not a ceiling. This is why pilot measurements matter more than a single low-traffic estimate.

To reproduce the arithmetic, for each scenario use:

```text
compute = requests * (0.000024 + 0.5 * 0.0000025 + 0.40 / 1_000_000)
firestore = reads/100_000*0.03 + writes/100_000*0.09
          + deletes/100_000*0.01 + databaseGiB*0.15
media = storedGiB*0.02 + deliveredGiB*0.12
      + classA/1_000*0.005 + classB/1_000*0.0004
recovery = databaseGiB * (7*0.03 + 0.15)
total = compute + firestore + appGiB*0.20 + media + recovery + 2.27
```

## Additional services and exclusions

- FCM itself has no usage charge, but delivery workers, recipient reads, retries and status writes consume backend resources. Standard email/password authentication is supported without an additional product charge; Identity Platform and SMS have separate pricing. No external email provider is configured or included in the model. [Firebase pricing](https://firebase.google.com/pricing)
- App Check's chosen reCAPTCHA provider has its own assessment pricing. The published PAYG tier has 10,000 free assessments, then $8 for 10,001–100,000; larger usage has additional charges. The free threshold is shared across the provider's organization, not each Griggs application organization. Confirm the exact provider/tier and token refresh traffic before budgeting; this is excluded from the subtotal. [reCAPTCHA pricing](https://cloud.google.com/security/products/recaptcha)
- Email plan/minimums, a custom domain, GitHub paid-plan/security features and CI overages, Apple program requirements if selected, monitoring extras, taxes and professional support require separate quotes. Printers, labels, tablets, local-agent electricity and internet are not hosting costs.
- Database/network egress beyond allowances, cross-region transfer, extra image-processing time, SMS MFA, retained/quarantined originals, soft-deleted objects, restore drills and extended audit retention can add costs. Do not remove safeguarding records or weaken authorization to fit a budget.

## Repository review and cost controls

Observed settings, not deployed guarantees:

- `apphosting.yaml`: 512 MiB, concurrency 40, minimum zero and maximum ten instances. `functions/src/index.ts`: `us-central1`, 512 MiB, concurrency 40 and maximum 20 instances **per function**, not a platform-wide cap.
- `functions/src/scheduled/maintenance.ts`: one 15-minute expiry job, maximum one instance and at most 400 records per run. Backlog/age alerts and catch-up testing are still needed.
- Pickup context bounds child-grant reads at 50, while the service listener is not yet paginated. Broader operation screens also need bounded service/date queries and complete pagination; do not silently omit authorized records to save reads.
- Keep realtime listeners scoped to the current service and assigned rooms, detach on navigation/logout, and use cursors for history. Reconnects, changed results, index reads and security-rule document lookups can add billed reads. [Firestore query billing](https://cloud.google.com/firestore/pricing)
- Public versioned assets can use CDN caching. Do not cache private child/medical records or raw pickup credentials to reduce bandwidth. Media needs consent-aware compression, metadata removal and a retention policy before uploads open.
- Use feed thumbnails, explicit original-media loading, bounded/deduplicated notification jobs and backoff for printers/inboxes. Set per-run limits and retry budgets for migration, export and retention work; retain immutable audit evidence. Review unused indexes and artifact cleanup with recovery requirements before removing anything. Intentional secret rotation must account for retained disabled versions.
- Measure read/write counts per successful workflow, transaction retries, p95 duration, image sizes, reconnects and deployment artifacts using synthetic staging data. Reconcile against the actual billing report after the first week, Sunday peak and special event.

After authorization, propose separate staging/production alerts at 50%, 80%, 100% and forecasted 100%, with at least two responsible recipients. **Alerts-only budgets do not stop spending.** Supported spend caps are a separate configuration and can interrupt operations; do not enable automatic shutdown of live safeguarding workflows without an approved contingency. No budget, cap or alert has been configured by this work. [Cloud Billing budgets](https://docs.cloud.google.com/billing/docs/how-to/budgets)

Before staging: approve the billing account, region, environment IDs, reserve and recipients; verify currently applicable quotas/SKUs; configure monitoring; then run a synthetic workload and revise this estimate. Do not buy commitments or disable security checks based on this preliminary model.

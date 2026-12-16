# Hosting and operating costs

Pricing reviewed **2026-12-04**, USD before tax. Projections, not measured billing, guaranteed costs, hard caps or attendance statistics. Blaze is verified active on staging griggskids-abe36. Staging’s existing budget is **$20/month** with current-spend alerts at $5/$10/$15/$20 plus forecasted $20. The approved production target is a separate **$1/month alert budget** at 25%, 50%, 75%, and 100%; it is not a spending cap. Production billing is not yet attached and no production usage has been incurred.

## Actual resources and planning population

Latest deployment: hosting successfully rolled to Node 24 with unchanged zero minimum / three maximum instances. One enabled pickup pepper version now exists with access restricted to its runtime identity; no long-lived keys. Genuine App Check exchange returned 200 during the synthetic browser smoke test, but no monthly assessment/compute usage has been measured. Initial Functions deploy stopped before endpoints; no successful scheduled worker run is claimed. Fixture preparation adds no storage cost until explicitly applied to staging.

2026-12-05 update: explicitly approved additional `(default)` database created in `nam5`; original empty `default` preserved. The API reports **`freeTier: false`** on `(default)`. Budget its reads/writes/storage at gross rates, not daily free allowances: the normal scenario below is approximately **$0.211/month** database operations/storage before egress, rule/index amplification or backups. This is a projection, not measured billing. Deletion protection is enabled; PITR is not enabled. Node 24 corrective source is locally verified but the currently deployed hosting runtime below remains Node 22 until the controlled rollout.

App Hosting: us-east4, Node 22, 1 CPU, 512 MiB, concurrency 40, minimum zero, maximum three verified in deployed build `build-2026-12-04-001`. Functions source now sets us-central1, 512 MiB, concurrency 40, minimum zero, maximum three per function (expiry worker one), timeout 60 seconds. An ESM initialization-order defect previously prevented global settings from reaching endpoints; the standalone artifact test now verifies every manifest. Functions settings are not yet deployed or load-tested. These per-function limits are not a combined platform limit. Existing Firestore: named database default, nam5; required (default) decision pending. Storage: us-east1. Locations are preserved; measure cross-region latency and egress.

Planning congregation: 120 people; 30–40 children, 35–45 families, 50–70 parents, 15–25 volunteers, 3–5 administrators. Monthly assumptions: 120–200 check-ins, 1,000–3,000 sessions, 100k–300k reads, 15k–40k writes, 1k–5k pushes, 50–150 photos at 250–500 KB. These are not application limits or measured attendance. Larger churches and isolated organizations remain supported architectural goals.

## Rates and allowance scope

| Product | Planning rate / allowance | Caution |
| --- | --- | --- |
| App Hosting | 10 GiB outgoing/month, then $0.15 cached or $0.20 uncached/GiB | Model uncached traffic; private media is separate |
| Cloud Run / Functions v2 compute | $0.000024/vCPU-second, $0.0000025/GiB-second, $0.40/million requests | Request-based tier; 180k CPU-seconds, 360k GiB-seconds, 2m requests shared by billing account |
| Cloud Build | 2,500 eligible build minutes, then $0.006/minute | Machine tier and shared account eligibility matter |
| Artifact Registry | 0.5 GB free, then $0.10/GB-month | Shared allowance; retained images can dominate idle cost |
| Logging | 50 GiB/project/month, then $0.50/GiB; retention over 30 days $0.01/GiB-month | No sensitive payload logging |

Sources: [App Hosting](https://firebase.google.com/docs/app-hosting/costs), [Cloud Run](https://cloud.google.com/run/pricing), [Cloud Build](https://cloud.google.com/build/pricing), [Artifact Registry](https://cloud.google.com/artifact-registry/pricing), [Logging/Monitoring](https://cloud.google.com/stackdriver/pricing). Check actual regional SKUs and available account quotas. **Do not allocate another full shared allowance to each environment.**

Firestore nam5 planning rates: $0.06/100k reads, $0.18/100k writes, $0.02/100k deletes, approximately $0.18/GiB-month data/index storage. The previous regional us-central1 model is not the nam5 basis. One eligible database/project receives 50k reads, 20k writes/deletes **daily**, 1 GiB storage, 10 GiB monthly outbound. Extra databases do not receive independent free quotas. Sunday bursts, rules lookups, index reads and reconnects count; backups/PITR/restore/TTL do not receive free usage. [Firestore pricing](https://cloud.google.com/firestore/pricing), [official multi-region example](https://firebase.google.com/docs/firestore/billing-example).

Standard Storage us-east1: about $0.02/GiB-month, $0.005/1k Class A, $0.0004/1k Class B; model North American internet delivery at $0.12/GiB before allowances. Eligible US-region free use includes 5 GB-months, 5k Class A, 50k Class B and 100 GB transfer to eligible destinations, aggregated by billing account. Not every destination qualifies; originals and soft-deleted objects count. [Storage pricing](https://cloud.google.com/storage/pricing), [free-tier scope](https://cloud.google.com/free/docs/free-cloud-features).

Scheduler: $0.10/job/month; three free/account, paused jobs count. Secret Manager: $0.06/active version-month/location and $0.03/10k accesses; six versions and 10k accesses shared/account. Disabled versions still count. Included platform monitoring avoids an additional subscription; custom/log-based metrics and other paid features require pricing review. [Scheduler](https://cloud.google.com/scheduler/pricing), [Secret Manager](https://cloud.google.com/secret-manager/pricing).

FCM itself has no delivery charge; worker/inbox reads, writes and compute do. Email/password and Google Auth at this population should fit applicable free usage; Identity Platform/MFA/SMS have separate prices. No SMS or paid email subscription approved. Transactional email remains optional/unconfigured until sender/provider/cost approval. [Firebase pricing](https://firebase.google.com/pricing), [Identity Platform](https://cloud.google.com/identity-platform/pricing).

App Check SDK has no separate fee; reCAPTCHA Enterprise assessments do. Published billed-project tier: first 10k/month across the provider organization free; 10,001–100k costs $8 flat; beyond 100k costs $1/1k additional assessments. That aggregate is not each church's application organization. Keep one-hour TTL, SDK caching and refresh near half-TTL; never force-refresh per query or weaken risk thresholds for cost. Sessions are not equivalent to assessments. [reCAPTCHA billing](https://cloud.google.com/recaptcha/docs/billing-information), [App Check TTL](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider).

Backups remain unconfigured/unverified. Reserve $0.03–$0.04/GiB-month/retained backup and $0.15–$0.18/GiB-month PITR, approximately $0.20/GiB restore plus export/network operations; confirm actual nam5 SKU before enabling. Seven database-sized copies of a 0.25 GiB database plus PITR model $0.09–$0.12/month, not measured incremental bytes or a tested recovery policy. [Recovery billing](https://cloud.google.com/firestore/pricing).

## Reproducible scenarios

Every workload input is an **assumption**. Compute assumes one billed second/request at 1 CPU/0.5 GiB without concurrency savings, including hosting and callables. No sufficient staging consumption history exists.

| Input | Light | Normal | Active staging | VBS month | Photo-heavy | Five churches |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Reads / writes / deletes | 100k/15k/1k | 200k/25k/3k | 300k/40k/5k | 1m/150k/10k | 300k/40k/5k | 1.5m/200k/20k |
| Server requests | 10k | 20k | 60k | 150k | 50k | 200k |
| App Hosting GiB | 3 | 8 | 10 | 30 | 10 | 50 |
| Private media delivered / stored GiB | 1/0.25 | 5/0.5 | 2/0.5 | 20/1 | 50/10 | 40/5 |
| Database+indexes GiB | 0.1 | 0.25 | 0.25 | 0.5 | 0.5 | 1.25 |
| Build minutes / artifact GB | 25/1 | 50/2 | 600/5 | 100/3 | 50/2 | 100/4 |
| Gross monthly before allowances | **$1.79** | **$3.89** | **$8.64** | **$14.58** | **$10.78** | **$22.97** |
| Annualized gross, 12 similar months | $21.48 | $46.64 | $103.68 | $174.99 | $129.34 | $275.66 |
| Planning range with available allowances | $0–2 | $0–5 | $1–10 | $5–15 | $2–15 | $5–30 |

Ranges allow modest variation but exclude an $8 reCAPTCHA threshold event, backups, taxes, paid monitoring/email/SMS, substantial cross-region/database egress and abuse. Exclusions can exceed these ranges. VBS annualization is a stress comparison, not twelve expected VBS months. One VBS plus eleven normal months models about $57.34/year gross. Five churches means organizations in a shared deployment, not five new projects.

Arithmetic, before allowances:

- Compute = requests × (0.000024 + 0.5 × 0.0000025 + 0.40 / 1,000,000).
- Database = reads/100k × .06 + writes/100k × .18 + deletes/100k × .02 + databaseGiB × .18.
- Media = storedGiB × .02 + deliveredGiB × .12 + .013.
- Operations = buildMinutes × .006 + artifactGB × .10 + .10 + .06 + .03 + .25.
- Total = compute + database + media + AppHostingGiB × .20 + operations.

Media operations reserve assumes 1k Class A +20k Class B. Operations includes one scheduled job, one secret version, 10k secret accesses and 0.5 GiB logs at gross rates. Scale these with actual processing. Net bills must use daily Firestore utilization and actual remaining shared quotas, not an invented monthly Firestore allowance.

Local emulator development: $0 Firebase runtime when no cloud calls, excluding Mac power/internet and GitHub usage. Simultaneous active staging plus normal production: gross $12.53/month/$150.32 annualized; planning $2–15/month with shared allowances available, not two free tiers. Unexpected traffic has **no reliable upper bound**: 1 TiB uncached hosting traffic alone is about $203 after a 10 GiB allowance, excluding compute and other products. A $20 budget alert is not a $20 cap.

## Photo storage growth

No deletion assumed: 50–150 photos/month, 250–500 decimal KB, plus 20% thumbnails. Excludes originals, incidents, consents, curriculum, backups and soft-deleted copies.

| Horizon | Low | Mid: 100 ×375 KB/month | High |
| --- | ---: | ---: | ---: |
| One year | 0.17 GiB | 0.50 GiB | 1.01 GiB |
| Three years | 0.50 GiB | 1.51 GiB | 3.02 GiB |
| Five years | 0.84 GiB | 2.51 GiB | 5.03 GiB |

High five-year stored photos alone cost about $0.10/month before allowances. Downloads, originals, retention copies and processing often matter more than compact storage. Target ≤1600px longest edge, WebP, feed thumbnails, metadata removal, server validation, consent, quotas and original deletion only after verified processing. Pipeline is unfinished: direct uploads remain denied. Evidence/incident/consent records need distinct retention policies. No direct video uploads.

## Controls and measurement

Observed infrastructure snapshot, 2026-12-04 (not monthly usage): `firebaseapphosting-images` in us-east4 reports 58,755,340 bytes and no configured repository cleanup policy. Logging `_Default` retains 30 days; locked `_Required` retains 400 days. The media bucket has seven-day soft deletion, no lifecycle deletion rule and no separate retention policy. No artifacts or objects were deleted. Model retained/deleted bytes in future measurements; choose cleanup only after identifying active images and recovery requirements. Hosting and Firebase Admin SDK service accounts each have zero user-managed keys; application secrets have not yet been provisioned.

- Scale-to-zero permits cold starts. Measure p50/p95 and 20–40-device Sunday-like bursts before selecting warm capacity. A warm instance might be justified by failed latency goals/rehearsals, with reviewed cost.
- Maximum instances constrain concurrent scaling, not total spending; per-function limits are not a platform cap. Rate limits constrain callers, product quotas constrain resource rates, alerts notify, billing measures charges. Never auto-stop check-in/pickup/emergency on a budget alert.
- Existing consolidated expiry job: every 15 minutes, ≤400 records/run, maximum one instance. Future jobs need bounded batches, leases, idempotency, retry limits/backoff and failed-job visibility, not one schedule/user or trigger cycles.
- Scope/detach operational listeners; paginate historical/configuration queries. Audit full-directory listeners and repeated full-history aggregation. Never persist sensitive data to save reads.
- Review managed App Hosting image/build cleanup, Functions artifacts, log retention and backup access before deletion. No active/recovery artifacts removed.
- Restricted public API keys, App Check, default-deny rules, upload denial, bounded schemas and idempotency help control abuse but cannot guarantee costs.
- After one week, one Sunday rehearsal and event simulation, record actual read/write/assessment counts, retries, billed compute, build minutes, artifact retention, media egress and latency; reconcile with billing. Keep projections labeled until measured.

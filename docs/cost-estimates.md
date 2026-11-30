# Cost estimates and controls

Last reviewed: 2026-11-30. Currency: USD. These are planning ranges, not a vendor quote. Google Cloud prices vary by region, usage shape and future pricing changes; validate the selected region in the calculator before enabling billing.

Firebase App Hosting requires the Blaze pay-as-you-go plan, even when actual usage remains inside no-cost allowances. The current official [App Hosting cost guide](https://firebase.google.com/docs/app-hosting/costs) lists monthly no-cost allowances including 10 GiB App Hosting outgoing bandwidth, 2 million Cloud Run requests, 180,000 vCPU-seconds, 360,000 GiB-seconds and 2,500 Cloud Build minutes. It recommends budgets and Cloud Run spend caps. The [Firestore pricing page](https://cloud.google.com/firestore/pricing) lists one free default database per project with 50,000 reads, 20,000 writes, 20,000 deletes per day, 1 GiB storage and 10 GiB monthly outbound transfer; paid operations and storage apply beyond those quotas. FCM itself is [no-cost](https://firebase.google.com/products/cloud-messaging), but the functions/database work that prepares notifications is billable usage.

## Assumptions

| Scenario | Active users | Monthly pattern | Approximate application usage |
| --- | ---: | --- | --- |
| Griggs — normal month | 250–500 | 8–10 ministry gatherings/week, 100–175 children, moderate parent app use | 1–3M Firestore reads, 100–350k writes, <10 GiB App Hosting transfer, 2–8 GiB private media |
| Griggs — increased community engagement | 400–700 | Daily feed/inbox use and weekly image posts | 4–10M reads, 250–700k writes, 10–40 GiB transfer, 10–30 GiB media |
| Special-event month | 500–1,200 | VBS/retreat registration, forms, daily check-in and notifications | 3–8M reads, 300k–1M writes, 10–35 GiB transfer, bursty Functions workload |
| Multi-church — 10 similar organizations | 2,500–6,000 | Independent services, community, events and reports | 25–80M reads, 2–8M writes, 75–300 GiB transfer, 75–300 GiB media |

The read assumptions deliberately include real-time roster/feed listener churn. Efficient pagination and narrow listeners can reduce them materially. Printed label traffic is not a cloud cost by itself, but queue polling can become read-heavy if implemented poorly.

## Monthly planning ranges

| Scenario | Google/Firebase planning range | Likely external services | Main uncertainty |
| --- | ---: | --- | --- |
| Griggs — normal month | **$0–$10** after a billing account is attached | **$0–$25** email, depending on provider/free tier; printer supplies/hardware excluded | App Hosting transfer, media storage and whether Firestore reads stay near daily free quotas |
| Increased engagement | **$5–$35** | **$5–$40** email/image scanning if selected | Image egress and inefficient feed listeners dominate more than database writes |
| Special-event month | **$5–$40** | **$5–$50** email; SMS only if explicitly adopted | Short-lived request/notification spikes, image uploads and form/report exports |
| Ten churches | **$40–$250** | **$25–$250+** email/media scanning/support | App Hosting/media egress, per-tenant engagement, backup retention and operational tooling |

These ranges assume `minInstances: 0`, moderate SSR caching, North American traffic, no paid SMS for routine notifications and no large video hosting. A single badly scoped real-time listener, uncompressed photo feed, runaway scheduled job or abusive request source can exceed the ranges.

## Illustrative operation math

The current Firestore Standard price shown for many US regions is $0.03 per 100,000 reads and $0.09 per 100,000 writes beyond free quota. Examples, before location/storage/network adjustments:

- 5 million monthly reads with an illustrative 1.5 million monthly free-read equivalent: roughly 3.5 million billable reads, or about **$1.05**.
- 800,000 monthly writes with an illustrative 600,000 monthly free-write equivalent: roughly 200,000 billable writes, or about **$0.18**.
- 30 million reads and 4 million writes: approximately **$8.55 reads + $3.06 writes** beyond the same illustrative free equivalents.

Daily quotas reset daily, so monthly multiplication is only a planning simplification: an event spike may exceed a daily allowance even when a monthly average appears below it. Index entry reads, aggregation/query shape, storage, backups and network transfer add cost.

For App Hosting, the official example shows negligible hosting cost around 10,000 visits under its assumptions, while bandwidth becomes the dominant line item at very high visit volume. Griggs Kids should cache only public/static application assets—never authenticated child or medical content—so privacy limits how aggressively application responses can be cached.

## Potential paid services

| Service | Cost trigger | Decision/control |
| --- | --- | --- |
| Firebase App Hosting / Cloud Run | Blaze required; bandwidth/compute/requests beyond allowances | Keep `minInstances: 0`, conservative maximums, CDN static assets, budgets and spend cap |
| Firestore | Operations, index reads, storage, network, PITR/backups | Paginate, project minimal data, bound listeners, aggregate asynchronously, review indexes |
| Cloud Functions v2 | Invocations/CPU/memory/network beyond allowance | Idempotent bounded jobs, max instances, batch work and retry caps |
| Cloud Storage | Media/backup bytes, operations and egress | Compress images, strip metadata, thumbnails, lifecycle/retention policy, no video at launch |
| Secret Manager | Active versions/access beyond allowance | Small secret set, intentional rotation and runtime caching consistent with guidance |
| Cloud Logging/Monitoring | Ingest/retention beyond allowance | Structured redacted logs, sampling for routine success, short default retention unless policy requires more |
| Identity Platform | Tier 1 above 50,000 MAU; MFA SMS per message | Griggs scale is below MAU charge; restrict SMS regions and budget MFA messages |
| Email provider | Message volume/dedicated domain/features | Adapter supports provider choice; select after deliverability/privacy/cost review |
| Media safety scanning | Provider/Function processing | Decide policy before parent photo uploads; budget per image if an external scanner is selected |
| Backups/restore | Backup storage and restore GiB | Required for production despite cost; define retention and test restore |

The official [Identity Platform pricing](https://cloud.google.com/identity-platform/pricing) currently provides 50,000 Tier 1 monthly active users at no charge, then per-MAU pricing; phone/MFA messages are region-priced. Email/social sign-in at anticipated church scale should remain inside that MAU tier, but administrator SMS MFA can still create message charges.

## Cost controls required before staging

1. Attach billing only after explicit approval and set a small staging budget with alerts at 50%, 80%, 100% and forecasted overage.
2. Apply an App Hosting/Cloud Run spend cap where available, plus conservative instance maximums.
3. Keep staging synthetic and scale-test with bounded fixtures; never copy production data.
4. Add monitoring for Firestore reads/writes, Storage egress, Functions invocations/errors/retries, App Hosting bandwidth and logging volume.
5. Use cursor pagination and bounded real-time listeners; unsubscribe on organization switch/background/navigation.
6. Store thumbnails for feeds; fetch original private media only on explicit view.
7. Batch/dedupe notifications and weekly digests; never poll printers or inboxes at high frequency.
8. Put hard per-run limits and idempotency on Scheduler, migration, export and retention jobs.
9. Review indexes quarterly; remove unused composite indexes after evidence and backup.
10. Export billing data or monthly SKU reports and reconcile actual cost against these scenarios.

## Minimum infrastructure cost

There is no fixed Firebase App Hosting subscription fee described in the current pricing guide, but a billing account is mandatory and pay-as-you-go charges are possible. A lightly used Griggs deployment can plausibly remain near no-cost allowances, yet the approved operating budget must not be **$0**: set a practical alert/spend policy that allows critical Sunday operations while detecting runaway usage. External email, hardware, labels, domain registration, policy/legal review and staff time are outside Firebase estimates.

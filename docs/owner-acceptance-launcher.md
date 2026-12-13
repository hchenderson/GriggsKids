# Owner acceptance launcher

Checkpoint: `v0.10.18-functional-closure` · application `48a9910` · local project `demo-griggs-kids-local`

This is a synthetic-only owner review environment. It uses the same connected application components as staging with local Auth, Firestore, Functions, and Storage emulators. It is not approval for live ministry use and must never contain real family, child, medical, custody, contact, or attendance information.

## Start the isolated environment

From the repository root:

```bash
npm run dev:local
```

The command builds the Functions artifact, selects available emulator ports, starts Auth/Firestore/Functions/Storage for the demo-only project, verifies the bounded fixture, and starts Next.js. Open the printed application URL in Antigravity. Do not assume `3000`; use the URL printed by the command if Next selects another port.

The header must say `Local Development · Emulator data only`. If it says `Staging`, stop and close that tab. Local testing must never use a staging account or deployed Firebase resource.

The launcher intentionally does not print passwords. Local account credentials remain in `.local-emulator-access.local`, which is ignored by Git and must remain a regular owner-only `0600` file. Open that file only on the test device or retrieve the required account through the existing protected local mechanism. Never paste it into chat, tickets, screenshots, shell history, GitHub, or browser URLs.

## Local links

Replace `LOCAL_URL` with the URL printed by `npm run dev:local` (for example, `http://127.0.0.1:3000`). These links are deliberately relative to the running local session.

### Design comparison

| Concept | Availability | Review link |
| --- | --- | --- |
| Current functional baseline | Available: `v0.10.18-functional-closure` | [Open baseline](LOCAL_URL/dashboard) |
| Proposed concept A | Not implemented or supplied in this repository | Add owner-approved URL before comparison |
| Proposed concept B | Not implemented or supplied in this repository | Add owner-approved URL before comparison |
| Proposed concept C | Not implemented or supplied in this repository | Add owner-approved URL before comparison |

No design experiment is mounted in the application today. This keeps the functional baseline unchanged. When concepts are supplied, compare the same routes, synthetic records, role, and viewport against the baseline; do not compare different fixture states.

### Major application modules

| Module | Direct link |
| --- | --- |
| Sign in | [Sign in](LOCAL_URL/sign-in) |
| Registration / onboarding | [Register](LOCAL_URL/register) · [Onboarding](LOCAL_URL/onboarding) |
| Parent dashboard | [Dashboard](LOCAL_URL/dashboard) |
| Check-in | [Check-in](LOCAL_URL/check-in) |
| Pickup passes | [Pickup](LOCAL_URL/pickup) |
| Family | [Family](LOCAL_URL/family) |
| Forms and consent | [Forms](LOCAL_URL/forms) |
| Community | [Community](LOCAL_URL/community) |
| Live operations | [Operations](LOCAL_URL/operations) |
| Classrooms | [Classrooms](LOCAL_URL/classrooms) |
| Assistance | [Assistance](LOCAL_URL/classrooms/assistance) |
| Incidents | [Incidents](LOCAL_URL/classrooms/incidents) |
| Attendance corrections | [Corrections](LOCAL_URL/attendance/corrections) |
| Emergency operations | [Emergency](LOCAL_URL/emergency) |
| Families | [Families](LOCAL_URL/families) · [Registrations](LOCAL_URL/families/registrations) · [Changes](LOCAL_URL/families/changes) |
| Volunteers | [Volunteers](LOCAL_URL/volunteers) |
| Services | [Calendar](LOCAL_URL/calendar) |
| Organization and staff settings | [Settings](LOCAL_URL/settings) |
| Reports | [Reports](LOCAL_URL/reports) |
| Synthetic migration rehearsal | [Migration](LOCAL_URL/migration) |
| Offline guidance | [Offline](LOCAL_URL/offline) |

## Synthetic accounts and safe switching

The local fixture contains the existing eight synthetic accounts. Use the protected local manifest to identify the email for the role being tested; this guide intentionally omits credentials.

| Role label | Review scope |
| --- | --- |
| Owner | Organization settings, staff permissions, families, operations, reports, migration, and all authorized administrative review |
| Administrator | Delegated administration, family review, operations, reports, and permitted settings |
| Teacher / classroom staff | Assigned classroom roster, arrival, transfers, headcounts, assistance, and incidents |
| Volunteer | Assigned-room operational visibility and volunteer assignments within granted scope |
| Parent | Authorized household, check-in, pickup pass, forms, community, and family requests |
| Pending parent | Registration/onboarding only; no household or child records before approval |
| Restricted guardian | Only explicitly granted records; restricted pickup and protected records remain unavailable |
| Temporary caregiver | Narrow, time-limited pickup scope only; no household directory or unrelated child access |

For every account switch:

1. Finish or cancel any in-flight action.
2. Use the application account menu to sign out.
3. Confirm `/sign-in` is visible and protected routes do not reappear with Back or Refresh.
4. Close any previous private tab if the browser retained a stale history entry.
5. Sign in with the next synthetic role from the protected local manifest.
6. Confirm the environment indicator, organization, navigation, and authorized record scope before testing.

Do not use a short code, matching name, direct Firestore write, or browser storage edit to switch roles. The normal Firebase Auth emulator flow is the only supported sign-in path.

## Reset and recovery

The normal session reset is sign out, close the old tab, and reopen the local URL. To restore the known fixture, while the local emulators are running, use:

```bash
npm run reset:local -- --confirm
```

This removes local synthetic Auth, Firestore, and Storage data and reseeds the bounded fixture. It does not touch staging or production. Do not run it while another owner is using the same local emulator process, and do not use it merely to clear a visual preference. There is no local reset shortcut for deployed staging data.

If startup reports a port conflict, leave the unrelated process running. `npm run dev:local` selects the next available port and records the active emulator ports in the ignored `.local-emulator-ports.local` file. A missing emulator or a non-demo Firebase project must stop startup rather than fall back to cloud resources.

## Viewport comparison

Review the same route and scenario at each viewport, recording the browser/OS in the issue register:

| Viewport | Intended review |
| --- | --- |
| Desktop `1440 × 900` | Administrative tables, split directory/detail views, operations overview |
| Tablet `768 × 1024` | Staff operations, forms, classroom workflow, responsive table behavior |
| Mobile `390 × 844` | Parent check-in, pickup pass, family, forms, community, sign-out |

Use only synthetic records in screenshots. Crop or discard any image that includes a password, token, private local file, raw credential, or unnecessary sensitive child detail.

## Evidence rules

Record the environment, commit, role label, route, browser/device, viewport, expected result, observed result, and issue ID. Classify observations as visual preference, usability, functional defect, security defect, or external acceptance limitation. A local emulator result is not staging/App Check, physical-device, FCM, printer, or live-operations acceptance evidence.

See [owner acceptance scenarios](owner-acceptance-scenarios.md), [owner issue register](owner-acceptance-issues.md), and the broader [acceptance-testing guide](acceptance-testing.md).

# Owner acceptance issue register

Local owner-review register for `v0.10.18-functional-closure`. This file starts empty by design; owner observations should be added without credentials or real ministry information. The register is not a substitute for the security remediation register or production acceptance checklist.

## Classification and severity

- Classification: `visual preference`, `usability`, `functional defect`, `security defect`, or `external acceptance limitation`.
- Severity: `blocker`, `high`, `medium`, `low`, or `preference`.
- Status: `untriaged`, `needs reproduction`, `accepted`, `in progress`, `resolved`, or `deferred`.
- A local-only observation must identify itself as emulator evidence. Do not call it deployed, physical, App Check, FCM, printer, or live-operations evidence.

## Entry template

Copy this block for each observation:

```text
ID: OA-####
Screen or route:
User role label:
Design concept: Current functional baseline / Concept A / Concept B / Concept C
Environment: Local Development · Emulator data only
Device, browser, and viewport:
Scenario ID:
Classification: visual preference / usability / functional defect / security defect / external acceptance limitation
Severity: blocker / high / medium / low / preference
Expected behavior:
Actual behavior:
Screenshot reference: docs/screenshots/owner-acceptance/<filename>.png or none
Reproduction steps:
1.
2.
3.
Resolution status: untriaged
Notes:
```

## Register

| ID | Route | Role | Concept | Device / viewport | Classification | Severity | Status | Screenshot | Summary |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| — | — | — | — | — | — | — | — | — | No owner observations recorded yet. |

## Verification checkpoint — 2026-12-13

This is an engineering verification note, not an owner observation. The unified application was reviewed locally against the interface inventory and approved design-system documentation. No reproducible visual, usability, or functional defect was added to the register during this pass.

- Environment: `Local Development · Emulator data only`
- Branch: `unified-design-system`
- Connected launcher: `http://localhost:3002/design-studio`
- Authentication boundary: `http://localhost:3002/sign-in`
- Representative protected routes: `/dashboard`, `/check-in`, `/pickup`, `/operations`, `/classrooms`, `/volunteers`, `/community`, `/forms`, `/reports`, `/settings`, `/migration`
- Evidence: 52 unit, 41 rules, 47 callable, and 56 browser/accessibility tests; typecheck, lint, Functions packaging, and production build passed.
- Screenshot references: `docs/screenshots/owner-review/` and `docs/screenshots/unified-design/`
- Owner action: review the requested 375/402/768/1024/1440/1920 layouts and authenticated role workflows, then add observations using the template above. Do not treat local evidence as staging, App Check, physical-device, FCM, printer, or live-operations acceptance.

## Handling rules

- Visual preferences and usability concerns are owner-review input; do not change the baseline or design experiments before the owner selects a direction.
- Functional defects require a reproducible route, role, synthetic starting condition, and observed result.
- Security defects must be reported immediately and must not be “fixed” by bypassing authentication, App Check, rules, or server authorization.
- External acceptance limitations include physical devices, provider configuration, policy decisions, or operator-controlled gates; do not classify them as application defects without evidence.
- Keep screenshots synthetic, redact credentials and tokens, and avoid unnecessary medical, custody, emergency, or pickup details.

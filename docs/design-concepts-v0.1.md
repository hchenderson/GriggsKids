# Griggs Kids interactive design concepts

This owner-review branch contains three interactive concept surfaces plus the current baseline. They use the same synthetic preview records and remain behind the normal portal session boundary when Firebase is configured.

## Local URLs

The connected design worktree server uses the exact port selected for this session:

- Comparison launcher: http://localhost:3001/design-studio
- Current baseline: http://localhost:3001/design-studio/baseline/admin-dashboard
- Ministry Companion: http://localhost:3001/design-studio/companion/admin-dashboard
- Ministry Desk: http://localhost:3001/design-studio/desk/admin-dashboard
- Gathering Place: http://localhost:3001/design-studio/gathering/admin-dashboard

Each concept can switch between the nine equivalent screens from the launcher or by replacing the final screen segment: `admin-dashboard`, `parent-dashboard`, `check-in`, `pickup`, `roster`, `family`, `volunteers`, `community`, and `reports`.

## Concept direction

- **Ministry Companion** uses warm parchment surfaces, serif display type, generous spacing, rounded-but-restrained family actions, and a mobile-first “next safe action” hierarchy.
- **Ministry Desk** uses cool operational surfaces, compact rectangular containers, uppercase utility labels, dense tables, and a structured navigation chrome for staff workflows.
- **Gathering Place** uses editorial serif headlines, open borders, asymmetric layouts, publication-like rhythm, and community-story emphasis without turning private content into a public surface.

The baseline is included for direct comparison. The prototype controls show a non-authoritative notice; the connected workflow link on each single-concept view points to the existing application route.

## Design tokens used by the concepts

| Concept | Surface | Ink | Accent | Composition |
| --- | --- | --- | --- | --- |
| Companion | `#fbf6ef` | `#293d3e` | `#c56f52` | Mobile-first family actions |
| Desk | `#eaf0f2` | `#1e293b` | `#155e75` | Structured operations and tables |
| Gathering Place | `#f8f3ea` | `#342d2a` | `#a44b2a` | Editorial community storytelling |

## Prototype limitations

- The concept surfaces are presentation prototypes with synthetic records; buttons intentionally show a prototype notice and do not mutate application data.
- Authentication, organization membership, role permissions, private projections, pickup authorization, and safeguarding remain owned by the connected routes.
- The preview must be opened after signing in when local Firebase emulators are configured. Unauthenticated sessions receive a sign-in gate.
- The concepts do not choose a final visual direction, change the approved logo, or alter staging/production assets.
- Antigravity’s Simple Browser may retain a stale `chrome-error://chromewebdata/` surface even when the local server returns 200; the terminal server logs are the authoritative reachability check until the IDE preview host is refreshed.

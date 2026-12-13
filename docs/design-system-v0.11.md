# Griggs Kids unified design system

Status: local implementation checkpoint on `unified-design-system`.

The approved concepts are now treated as contextual inspirations inside one product system:

- Ministry Companion supplies the family tone: warm surfaces, generous spacing, clear primary actions, and mobile-first navigation.
- Ministry Desk supplies operational structure: compact tables, strong hierarchy, explicit filters, and high-signal status treatment.
- Gathering Place supplies community character: editorial headings, restrained borders, and content-led composition.

## Shared tokens

The source of truth is `src/app/globals.css`. Organization branding continues to override `--brand-primary`, `--brand-accent`, and `--brand-surface` at the authenticated application shell while safety colors remain standardized.

| Token | Default | Use |
| --- | --- | --- |
| `--gk-ink` | `#15263B` | Primary text and navigation anchor |
| `--gk-primary` | `#167F83` | Brand-aware primary actions and active states |
| `--gk-primary-strong` | `#0E565A` | Accessible active text |
| `--gk-accent` | `#C56F52` | Warm family/community accent |
| `--gk-warm` | `#F4C95D` | Attention and highlight accent |
| `--gk-success` | `#13795B` | Confirmed or completed state |
| `--gk-warning` | `#9A6700` | Pending, review, or uncertain state |
| `--gk-danger` | `#B83B2A` | Rejected, revoked, or unsafe state |
| `--gk-radius-panel` | `1rem` | Shared panels and cards |
| `--gk-radius-control` | `0.75rem` | Buttons, inputs, and navigation controls |

Shared primitives are `Card`, `Button`, `Badge`, `PageHeader`, `LogoMark`, and the `.input`/`.label` field styles. Context is selected by the application shell using `data-design-surface`:

- `companion`: parent, family, check-in, and pickup surfaces.
- `desk`: administration, classroom, volunteer, reporting, forms, migration, and settings.
- `gathering`: community and communication surfaces.

The same authentication, authorization, organization branding, safety indicators, and recovery states remain in every context.

## Owner comparison

The design studio retains the baseline and the three original explorations, and adds `Unified Griggs Kids` as the fifth comparison option. The unified concept is a composition preview only; connected routes remain the authoritative product.

Direct local routes:

- `/design-studio`
- `/design-studio/unified/admin-dashboard`
- `/design-studio/unified/parent-dashboard`
- `/design-studio/unified/check-in`
- `/design-studio/unified/pickup`
- `/design-studio/unified/roster`
- `/design-studio/unified/family`
- `/design-studio/unified/volunteers`
- `/design-studio/unified/community`
- `/design-studio/unified/reports`

## Responsive behavior

The shared shell preserves safe-area padding and the mobile quick-action bar, with a desktop sidebar at the large breakpoint. Route-level components retain their existing responsive grids and tables; the new system intentionally centralizes surface, control, focus, status, and typography treatment before any feature-specific layout refactor.

## Verification scope

This checkpoint verifies source-level integration and local route rendering. Connected authenticated workflow verification, owner visual approval, and all existing production acceptance gates remain separate from this design implementation.

## Owner-review captures

Representative synthetic captures are checked in under `docs/screenshots/unified-design/`:

- `design-studio-comparison-desktop.png` — all five comparison entries at desktop width.
- `unified-admin-tablet.png` — Unified administrator surface at tablet width.
- `unified-parent-mobile.png` — Unified parent surface at mobile width.

The captures are design-review references from the explicitly unconfigured preview server. Connected review remains available at `http://localhost:3002/design-studio` and requires normal local authentication.

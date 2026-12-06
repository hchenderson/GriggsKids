# UI/UX review

2026-12-05 deployed follow-up: `v0.8.1-deployment-hardening` sign-in returned HTTP 200 with zero axe violations at 375, 390, 430, 768, 1024 and 1440px in Chromium. Staging banner and sign-in contrast defects are corrected. Screenshots: `docs/screenshots/staging-v0.8.1/`. Unauthenticated pickup and the unfinished check-in guard remain explicit. This is browser verification, not physical iPhone/iPad/camera/printing evidence.

## Deployed staging follow-up — 2026-12-04

Chromium at 375, 768 and 1440px verified release `v0.8.0-staging-foundation` (`9144a02`) over HTTPS. Screenshots are in `docs/screenshots/staging-v0.8.0/`. Configured sign-in rejects a nonexistent synthetic account through Firebase Auth; unfinished check-in has no simulated operational controls. This is public-page verification, not authenticated role/device verification.

Axe found two defects: sign-in separator text had 2.38:1 contrast, and the staging notice sat outside a landmark. Follow-up changes darken the text and make the notice a named complementary landmark. Sign-in joins automated critical-route accessibility coverage. Physical Safari/iPhone/iPad, VoiceOver, camera and printer evidence remains pending.

Visual inspection also found the fixed desktop sidebar starting behind the staging banner. A two-column grid with a sticky, scrollable sidebar keeps branding below the notice and makes short-height navigation reachable without fixed offset guesses.

## Staging integration review — 2026-12-04

Connected unfinished modules no longer mount synthetic check-in, classroom, community or other transaction controls. They show a plain integration-state explanation and routes to existing connected workflows, never a false success. Staging build adds a persistent synthetic-only warning. Unconfigured Apple sign-in and placeholder notification counts are disabled/removed from connected mode. All 40 existing preview desktop/mobile tests pass; connected-mode guards receive separate live-emulator browser/axe coverage. Updated deployed screenshots and physical Safari/iPhone/iPad verification remain pending, not inferred from preview checks.

Reviewed through 2026-12-03 against the approved hybrid direction: **Ministry Companion** for parents, **Ministry Desk** for staff, and **Gathering Place** for community and curriculum. All captures use synthetic records; the newest pickup captures use real local emulator workflows. This is not evidence of physical-device approval.

## Verification method

- Chromium browser automation exercised 375, 390, 430, 768, 1024 and 1440 pixel viewports. The 1024 × 768 capture also covers a compact landscape layout.
- The in-product browser preview host was unavailable during this review. Screenshots were therefore captured from the running local application with Playwright Chromium, then inspected at original resolution.
- Playwright covers desktop Chrome and iPhone 13-sized Chromium emulation. Automated axe-core checks cover onboarding, registration review, check-in, pickup pass, classroom operations, attendance correction review, parent assistance, incident reporting and emergency operations at WCAG 2 A/AA and WCAG 2.1 A/AA tags.
- Browser emulation is not Safari or physical-device verification. iPhone, iPad, kiosk and assistive-technology testing remain launch gates.

## Evidence

| Surface | Viewport | Synthetic screenshot |
| --- | ---: | --- |
| Parent family registration | 375 × 812 | [`onboarding-375.png`](screenshots/onboarding-375.png) |
| Check-in operations | 390 × 844 | [`check-in-390.png`](screenshots/check-in-390.png) |
| Classroom roster | 430 × 932 | [`classrooms-430.png`](screenshots/classrooms-430.png) |
| Registration review | 768 × 1024 | [`registration-review-768.png`](screenshots/registration-review-768.png) |
| Compact operations desk | 1024 × 768 | [`dashboard-1024.png`](screenshots/dashboard-1024.png) |
| Desktop operations desk | 1440 × 1000 | [`dashboard-1440.png`](screenshots/dashboard-1440.png) |
| Attendance correction review | 390 × 844 | [`attendance-corrections-390.png`](screenshots/attendance-corrections-390.png) |
| Attendance correction review | 1440 × 1000 | [`attendance-corrections-1440.png`](screenshots/attendance-corrections-1440.png) |
| Parent assistance | 390 × 844 | [`parent-assistance-390.png`](screenshots/parent-assistance-390.png) |
| Parent assistance | 1440 × 1000 | [`parent-assistance-1440.png`](screenshots/parent-assistance-1440.png) |
| Incident reporting | 390 × 844 | [`incident-reporting-390.png`](screenshots/incident-reporting-390.png) |
| Incident reporting | 1440 × 1000 | [`incident-reporting-1440.png`](screenshots/incident-reporting-1440.png) |
| Emergency operations | 390 × 844 | [`emergency-operations-390.png`](screenshots/emergency-operations-390.png) |
| Emergency operations | 1440 × 1000 | [`emergency-operations-1440.png`](screenshots/emergency-operations-1440.png) |
| Pickup pass | 390 × 844 | [`pickup-pass-390.png`](screenshots/pickup-pass-390.png) |
| Pickup pass | 1440 × 1000 | [`pickup-pass-1440.png`](screenshots/pickup-pass-1440.png) |
| Live-emulator parent pickup | 1280 × 720 | [`pickup-live-desktop.png`](screenshots/pickup-live-desktop.png) |
| Live-emulator parent pickup | 390 × 664 | [`pickup-live-mobile.png`](screenshots/pickup-live-mobile.png) |

The circular `N` control visible in local captures is the Next.js development indicator. It is not rendered by a production build.

## Findings and changes made

### Pickup-release hardening and live sessions

- New production-build tests sign in through the real UI, issue and replace a pass through callable Functions, verify persisted credential evidence, go offline/reconnect, sign out and check that no child/pass remains. A separate delayed-response test revokes membership after backend issuance and proves the response cannot restore private UI state.
- A displayable pass now precedes selection/replacement controls on narrow screens, reducing the scroll to the QR. The desktop two-column layout is preserved.
- Sign-out is functional rather than decorative; configured accounts are no longer labeled “Demo Admin.” The account trigger's visible and accessible names match, and navigation/pass landmarks have distinct accessible names.
- Enabled controls no longer animate through low-opacity disabled colors; hover color transitions remain. Full axe checks pass in both live desktop/mobile flows without suppressing rules.
- Screenshots were recaptured after returning to the top and clearing axe-induced focus, at CSS pixel scale. They were visually inspected. Fixed mobile navigation appears at the viewport boundary in the full-page image; normal scrolling keeps the QR and controls reachable. Physical browser chrome and assistive technology still need testing.
- The QR in these captures belongs only to a disposable synthetic emulator record. No cloud child records, account credentials or production secrets are pictured.

### Parent registration

- The 375 px form remains single-column, labels do not truncate, and household matching is described without exposing a search or directory.
- The disabled synthetic-preview state is prominent and the submission action remains unavailable until Firebase and verified Auth are configured.
- Child details are grouped in a fieldset-like visual section and the second confirmation explains that staff approval is permission-specific.
- The current form is intentionally direct rather than an oversized wizard. A future authenticated usability session should determine whether long multi-child households need progressive disclosure without hiding safeguarding context.

### Staff live operations

- Check-in and classroom pages preserve action priority on narrow screens. Handoff confirmation, medical/sensory alerts and current physical-attendance state remain visible without horizontal scrolling.
- Touch actions use at least 44 px target height. Destructive or consequential actions are text-labeled rather than icon-only.
- The desktop dashboard uses a persistent operations rail, a single high-priority service summary, concise classroom status and a short attention queue. It avoids a wall of interchangeable cards.
- At 1024 px the desktop rail and live metrics remain usable in landscape; at narrower widths the rail becomes a modal drawer.

### Navigation and focus

- Fixed mobile navigation now marks the current destination with `aria-current`, a distinct background and a stronger icon stroke.
- The page reserves bottom safe-area space and the mobile bar is offset from `env(safe-area-inset-bottom)` so controls are not hidden by iOS home indicators.
- The mobile drawer now uses an accessible dialog primitive with a named dialog, focus trap, Escape dismissal and focus restoration. Browser tests verify the open state with axe-core and confirm focus returns to the menu trigger.
- The current portal shell represents the staff/administrator experience. Role-aware parent navigation with **Home, Check-In, Community, Events, Family** is not yet implemented and must not be represented as complete.
- The open-drawer scan exposed and resolved four dashboard contrast failures: the update timestamp now uses a darker neutral, and all classroom-capacity denominators meet text contrast requirements.

### Attendance correction review

- The desktop layout keeps proposal evidence and safeguarding constraints visible together, followed by a full-width independent review queue rather than hiding consequential decisions in a compact dialog.
- The 390 px layout remains single-column with labeled controls and full-width decision buttons. The fixed staff navigation remains visible while long evidence content scrolls.
- The live adapter loads organization services, attendance revisions, classrooms and pending requests only after verified Auth; the local screen is clearly synthetic and disables every mutation.
- Axe exposed three neutral-text contrast defects in the first pass. The review description and original/proposed labels now use darker tokens; the rerun passes on desktop and mobile emulation.

### Parent assistance

- The staff form keeps service, room, physically-present child and reason in a single scan line on desktop, then collapses to labeled one-column controls on 390 px mobile without horizontal scrolling.
- Safeguarding context appears before the action: neutral lock-screen behavior, authenticated-detail boundaries and the disabled synthetic-preview state are explicit rather than hidden in help text.
- Request cards distinguish acknowledgment, escalation and resolution with text as well as color. Acknowledgment is described as receipt only, preventing it from being mistaken for resolution.
- The live adapter derives room options from current membership, reads a single selected-room roster, shows guardians only requests addressed to them, and disables every mutation when Firebase is unconfigured.
- The fixed staff quick-action bar can cover a small section of a long full-page capture, but bottom safe-area padding keeps all form controls reachable during normal scrolling. Physical-device review must confirm this with browser chrome and dynamic type.
- The new screenshots were captured from the production Next.js build, so they do not contain the local development indicator.

### Incident reporting

- Reporters see service, assigned room, child-or-classroom scope, time, category, severity, observed facts, immediate actions, follow-up and the parent-notification recommendation in a direct evidence-first layout.
- The review card keeps the incident facts, actions, follow-up, notification decision and lifecycle status visible while the administrator records a review, amendment, neutral notice or resolution.
- Color is never the only status cue. Every status and notification state has explicit text, all consequential controls are labeled, and the mobile layout reflows without horizontal scrolling.
- Synthetic mode exposes the complete reviewer layout but disables every mutation. The interface states that attachments are unavailable until inspection, audit and retention controls exist rather than implying an unsafe upload path works.
- Resolution gating and neutral-notification behavior are explained before action. Physical-device and real-role usability testing remain required.

### Emergency operations

- The opening safeguard explains the authoritative boundary before any control: only physical attendance enters the snapshot, pre-check-ins are excluded, and stale/printed records remain visibly non-authoritative.
- The live summary separates snapshot totals from unresolved child and expected-staff counts. Named reconciliation and room headcounts remain separate, so a numeric match is not presented as proof that a person is accounted for.
- Assigned-room work is arranged as a phone-friendly roster with explicit status text and labeled actions; the desktop layout keeps expected staff and current headcount alongside the child roster without reducing it to a dense grid.
- The administrative resolution section exposes the offline-record declaration and independent-review requirement before submission. Synthetic preview disables every mutation.
- The interface explicitly says emergency parent broadcast is not simulated and directs operators to the approved church procedure until genuine backend delivery is verified. This avoids a false sense of delivery during a safety event.

### Pickup pass

- The parent pass leads with the authorization boundary: staff must scan the secure opaque QR and recheck the child, guardian permission and restrictions; the six-digit code is explicitly non-authoritative.
- Sibling selection is independent and shows current attendance eligibility before issue, supporting a pass for only the children the receiving adult will collect.
- The genuine QR, short code, selected child names, service and expiration remain together on both phone and desktop. The opaque secret is held only in component memory after issue/replacement and is not persisted to Firestore or browser storage.
- Lost-pass replacement is presented as a clear revoke-and-replace operation with a required reason. Synthetic mode shows the complete layout while disabling issuance, refresh and replacement.
- The mobile full-page capture shows the fixed quick-action bar at its viewport position; normal scrolling retains bottom safe-area padding. Physical Safari scanning, outdoor brightness and dynamic-type review remain required.

## Accessibility status

Forty browser checks pass across Chromium desktop and mobile emulation. Automated checks report no detected WCAG A/AA violations on the nine critical flows or the open mobile drawer. Existing controls use visible labels, semantic headings, status text in addition to color, an always-available skip link, and reduced-motion handling.

Automated scanning cannot establish full conformance. Required manual evidence remains:

- VoiceOver on current macOS Safari, iPhone and iPad.
- Complete keyboard traversal of registration review, roster overflow menus, dialogs and any future scheduling drag-and-drop alternative.
- Zoom/reflow at 200% and 400%.
- Dynamic type/text scaling on iOS.
- Outdoor/low-light kiosk contrast and touch testing.
- Screen-reader live-region review for arrival, pickup, parent-assistance and emergency updates after staging data is connected.

## Remaining design work

1. Build role-derived shells so parents receive the approved five-item navigation while staff retain the Ministry Desk.
2. Replace synthetic portal adapters with loading, empty, permission-denied, degraded-connectivity and retry states backed by Firebase.
3. Complete the staff pickup scanner/checkout confirmation, check-in QR, notification inbox and contextual parent home screen; verify the parent pass on physical devices.
4. Complete volunteer mobile assignments and the keyboard-equivalent desktop scheduling editor.
5. Complete kiosk idle-reset, privacy curtain and printer feedback states on the selected church hardware.
6. Add interactive branding preview and verify contrast for every allowed brand combination.
7. Repeat this review on production builds, Safari-compatible environments and physical devices before any operational pilot.

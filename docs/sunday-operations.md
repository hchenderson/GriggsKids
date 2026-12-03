# Sunday operating checklists — rehearsal edition

Reviewed 2026-12-03. **Griggs Kids is not approved for live child supervision or release.** These checklists are for synthetic rehearsals and planning. Keep the church's currently approved system and procedures authoritative for actual services. The remaining launch gates are in [the handoff](handoff.md) and [requirements traceability](requirements-traceability.md).

Do not mistake a realistic preview, successful backend test, or green CI run for a complete release station. Staging, staff scan-to-release UI, kiosk enrollment, guest check-in, printing, external notifications, hardware validation and policy approvals remain incomplete.

## 1. Ministry administrator

Before a synthetic rehearsal:

- Confirm everyone knows the exercise uses invented people and does not replace the current Sunday system. Name an exercise lead, classroom leads, a second administrator and a stop-work contact.
- Confirm the environment, organization, service, time zone, room assignments and active staff permissions. If configuration is absent, the app displays synthetic previews with mutations disabled; this is expected, not a connection to church records.
- Prepare representative synthetic restrictions, temporary/expired grants, siblings with different permissions, medical alerts and pending registrations. Never copy real child or custody information into fixtures, logs or screenshots.
- Verify the test devices' connection and time. Identify the approved existing paper/outage procedure; a stale screen is not a current authoritative roster.

During the exercise:

- Use `/families/registrations` to review deliberately synthetic submissions where a configured emulator environment exists. Review each child's explicit permissions; association with a household or an imported record is not automatic pickup authority.
- Stop if an unauthorized record is visible, a revoked account retains access, two release records appear, or a disconnected action claims success. Record only synthetic identifiers and technical evidence in the issue.
- Treat dashboard totals and unfinished screens as previews. Do not use them to reconcile live attendance.

Afterward, review audit evidence and failures with a second administrator, record the tested commit/environment/device, sign out of shared devices and update the backlog. Do not enable production to work around a rehearsal limitation.

## 2. Check-in volunteer

- At a real service, continue the existing approved check-in workflow. Griggs Kids `/check-in` is not a completed live check-in desk; guest registration, on-site QR and kiosk privacy/printing workflows are not ready.
- In a rehearsal, confirm the synthetic organization/service and explicitly distinguish pre-check-in from physical handoff. Preparing a pass or marking a child checked in does not establish physical presence.
- Route household claims, custody changes, unfamiliar caregivers and eligibility exceptions to the administrator; do not grant access or alter restrictions to complete an exercise faster.
- Do not use a real household directory, reusable administrator account, browser autofill or saved pickup token on a shared test device. Browser sign-out is functional, but kiosk enrollment, idle reset and full shared-device review are still launch gates.
- Record missing/uncertain printing feedback as an unimplemented or failed operation; do not describe a browser preview as a printed label.

## 3. Classroom teacher

- Confirm actual room responsibility and staffing through the currently approved ministry process. The Griggs Kids classroom roster/arrival/release screen is not yet a complete live operational workflow.
- During synthetic exercises, verify assigned-room access and denial of unrelated-room records. A child's presence must be confirmed by authorized staff, not inferred from a parent's pre-check-in or pass.
- Rehearse `/classrooms/assistance`, `/classrooms/incidents` and `/emergency` only in the configured synthetic environment. These have backend/rule tests, but staging and physical-device verification remain outstanding.
- Parent assistance and incident notices currently support restricted in-app records; no external push/email delivery guarantee exists. Use the church's established real-world communication route for actual assistance, incidents or emergencies.
- Compare synthetic physical-attendance records with the exercise headcount. Emergency mode excludes pre-check-ins; it is not a substitute for observing the people in the room.

## 4. Classroom volunteer

- Confirm the current assignment and required clearance using the existing approved process. The displayed Griggs Kids volunteer schedule is not a published, eligibility-enforced operational schedule.
- Rehearse only the actions granted to the test account and assigned room. Do not borrow a teacher or administrator login to bypass a denied action.
- Escalate roster mismatches, restricted pickup warnings, unexplained transfers and any uncertain release to the classroom lead. No short security code alone authorizes release.
- During a connection-loss exercise, report the outage and follow the exercise lead's approved contingency; do not repeatedly submit a mutation to force a success message.
- Keep screens and any test paper records private. Sign out before handing a device to another operator.

## 5. Closing and checkout personnel

- Continue the approved current release procedure for actual children. The Griggs Kids parent QR pass is tested with real emulator backends, but the staff scanner, receiving-adult confirmation UI and printed credentials are unfinished.
- For backend-led synthetic tests, verify the current source credential, guardian grant, restrictions, actual assigned room, staff identity/version and attendance revision at final release. A scan is not the release itself.
- Test separate sibling releases, lost-pass replacement, expiry, permission revocation after a scan and simultaneous devices. Replaced or used credentials must not create another checkout record. Use automated fixtures until a staff UI exists; do not ask church personnel to invoke backend commands manually as an operational workaround.
- Reconcile physically present children, checked-out records, unresolved exceptions and any paper exercise notes. Do not inflate attendance with pre-check-ins, cancelled/no-show records or transfers.
- Review corrections through the two-person correction workflow; review offline emergency reconciliation with a different active administrator. Never silently edit historical release evidence.
- Confirm shared-device sign-out, secure or dispose of synthetic paper under the exercise plan, and record unresolved issues before ending the rehearsal.

## Internet loss and emergency exercise

The service worker provides an offline shell, not authoritative offline check-in or release. A timestamped cached view can be stale. No disconnected check-in, scan, transfer or checkout may be treated as successful.

For actual services, use the church's existing approved outage and emergency procedures while Griggs Kids is unfinished. Before any future production pilot, leadership must approve the paper roster format, custody-sensitive information handling, release evidence, emergency contacts, record custody and later reconciliation process. No offline credential override is introduced by this document.

For a synthetic drill: record when connectivity was lost, distinguish acknowledged server results from uncertain commands, track observations on the approved exercise sheet, reconnect without bulk replaying actions, and have two authorized administrators reconcile differences. The emergency workflow supports distinct-administrator offline review, but paper import, reliable printed evacuation rosters and external parent broadcast remain incomplete.

## Evidence required before these become live checklists

Complete the live UI/backend workflows, staging role tests, MFA/App Check deployment, backup/restore rehearsal, print/scanner/kiosk validation, actual device accessibility review and leadership policy approval. Record the rollout decision and keep the previous approved system available according to the [transition guide](planning-center-transition.md). Only then publish a separately approved live edition of these checklists.

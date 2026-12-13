# Synthetic staging acceptance

The role-by-role procedure and Sunday rehearsal are maintained in [acceptance-testing.md](acceptance-testing.md). This page remains the short staging gate checklist.

URL: https://griggskids--griggskids-abe36.us-east4.hosted.app. v0.11.0-unified-design-system is serving from rollout `build-2026-12-13-001` / revision `griggskids-build-2026-12-13-001` at 100% traffic. Connected role-account/App Check verification remains pending. No live ministry authorization.

- [x] Deployed Chromium confirms the staging/synthetic warning, configured sign-in, invalid-account rejection and disabled unfinished check-in. Recheck these on your device.
- [x] Eight synthetic role accounts are provisioned in the private local `staging-access.local` manifest; never put passwords in GitHub.
- [ ] Verify email/password, Google, email verification/recovery and sign-out using authorized test accounts, never actual families' contacts.
- [ ] Parent sees only granted children; pending parent cannot view households; restricted parent cannot pick up; teacher cannot view another room; revoked membership denies existing sessions.
- [ ] Complete pre-check-in → on-site → physical handoff → scan → explicit checkout, including siblings, replacement, restrictions, replay, offline failure and two-device concurrency. The connected arrival queue and staff checkout are implemented; supported-browser/App Check and physical release evidence remain open.
- [ ] Verify assistance, incident, correction and emergency with independent reviewers. Distinguish backend writes from unavailable modules.
- [ ] Sign out on a shared device and back-navigate/reopen; no protected details or pickup credentials may reappear.
- [ ] Verify App Check positive/negative requests, Firestore/Storage isolation and service-worker caches.
- [ ] Physical iPhone/iPad: Safari → Share → Add to Home Screen → launch installed app. Check orientations, large text, VoiceOver, camera and reconnection.
- [ ] When push is implemented: explicit enable button, no repeated prompt after denial, neutral lock-screen content, safe taps, preferences, logout and revocation. Not yet verified.
- [ ] Test actual printer/driver/labels separately when identified; browser emulation is not hardware verification.
- [ ] Check $20 budget alerts, cold starts, Sunday-like peak and failure recovery. No automatic budget shutdown of safeguarding.

Record device/OS/browser, commit, date, role and expected/observed result. No passwords, raw pickup credentials, medical details or real records in screenshots/issues. Keep production and Planning Center unchanged.

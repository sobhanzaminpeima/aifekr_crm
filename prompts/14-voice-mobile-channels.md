# Stage 14: Telephony, voice, mobile app, Instagram, WhatsApp and signature (end of phase 3)

Read `CLAUDE.md`, `docs/GAP.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md` and `docs/PROGRESS.md` first. Check that stage 13 is complete; if its tests fail, stop and tell me. Show a short plan, then do the work.

## Goal
The owner can run the business from a phone.

## From AIFekr
Use as a source: voice agent and call-log ideas. An optional link to AIFekr's voice tools goes only through its public API. See `docs/GAP.md`.

## Build
1. Telephony interface: incoming call card, log, recording only after the announcement, transcript, summary and follow-up task. Retention period setting.
2. Voice messages: transcription in the inbox and spoken morning report under two minutes. Voice models obey the region policy.
3. Mobile app with Expo, sharing the API: inbox, approvals, customers, tasks, orders, report, notifications, biometric lock. Remote logout and safe local storage. Prepare store builds; do not publish without my approval.
4. Instagram and WhatsApp adapters from current official docs: connection, permissions, reply window, templates, limits, disconnect. Keep off per region until I confirm access is allowed.
5. Digital signature interface with evidence record and tamper check. State its legal level honestly; a drawn signature is not a certified one.
6. Notification centre with settings per person, quiet hours and channel.
7. Voice commands to the Team lead agent.

## Acceptance
- A recording cannot start when the announcement failed.
- Automated messages are blocked outside the allowed window in tests for each channel.
- A changed signed document fails verification.
- The mobile app handles slow network, expired session and repeated taps correctly.
- A misheard sensitive command cannot run without approval of the written version.

## Finish
Run `npm run verify` and `npm run e2e`. Fix every failure at its cause. Then:
1. Compare the result with each acceptance line above and mark it pass or fail, with evidence (test name or steps).
2. Compare every new screen with `docs/DESIGN.md` using screenshots at 360 and 1440 px, light and dark, and fix what does not match.
3. Update `docs/PROGRESS.md` and `docs/DECISIONS.md`, and commit.
4. Report in Persian: what works, how I can try it (address and demo login), what is missing, what I must provide.
5. Stop. Do not start the next stage.

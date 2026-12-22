# Stage 04: Unified inbox and channels

Read `CLAUDE.md`, `docs/GAP.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md`, `docs/PROGRESS.md` and `docs/SUPER-ADMIN.md` first. Check that stage 03 is complete; if its tests fail, stop and tell me. Show a short plan, then do the work.

## Goal
Every message arrives in one place and staff can answer.

## From AIFekr
Use as a source: three SMS adapters, Instagram connection rules, consent records and inbox states. Telegram for customers is new. See `docs/GAP.md`.

## Build
1. Channel adapter interface with contract tests, signature or secret verification, stored raw events and safe repeats.
2. Web chat widget: one script tag, RTL, unread state, reconnect, files, allowed domains, abuse limits.
3. Telegram bot per business: connect by token, encrypted token, webhook secret, text, photo, file, voice and buttons.
4. SMS and email adapters behind fakes. Implement a real provider only when I name it and give credentials.
5. Inbox UI: list, conversation, customer panel, assignment, status, internal notes, canned replies, search, live updates and delivery status.
6. Link a sender to a contact by verified identity; suggest a merge when only the name matches. Never merge automatically by name.
7. Reply windows, opt-out and human-only rules enforced from `capabilities`.
8. Notifications in the app and in the staff member's linked Telegram.
9. SMS management in `/admin` from SUPER-ADMIN: providers, lines, templates, priority, fallback, credit, limits, delivery and cost. Channel status page.
10. Working hours, holidays and away message per branch.

## Acceptance
- The same webhook sent five times creates one message.
- Messages stay in order; provider outage leads to retry and a clear failed state with a resend button.
- A forged webhook and a disallowed web-chat domain are rejected.
- End-to-end test: customer writes in web chat, staff answers, customer sees it.
- When the first SMS provider fails, login codes use the second; a campaign of 50,000 messages does not delay login codes.
- Provider keys cannot be read back through UI, API or logs.
- Outside working hours the away message is sent once per conversation, not after every message.

## Finish
Run `npm run verify` and `npm run e2e`. Fix every failure at its cause. Then:
1. Compare the result with each acceptance line above and mark it pass or fail, with evidence (test name or steps).
2. Compare every new screen with `docs/DESIGN.md` using screenshots at 360 and 1440 px, light and dark, and fix what does not match.
3. Update `docs/PROGRESS.md` and `docs/DECISIONS.md`, and commit.
4. Report in Persian: what works, how I can try it (address and demo login), what is missing, what I must provide.
5. Stop. Do not start the next stage.

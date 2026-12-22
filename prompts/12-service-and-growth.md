# Stage 12: Support, loyalty, campaigns, content and projects

Read `CLAUDE.md`, `docs/GAP.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md` and `docs/PROGRESS.md` first. Check that stage 11 is complete; if its tests fail, stop and tell me. Show a short plan, then do the work.

## Goal
Keep customers and grow.

## From AIFekr
Use as a source: follow-up rules, consent, SMS broadcast and content pipeline ideas. See `docs/GAP.md`.

## Build
1. Tickets with priority, response targets, working hours and holidays, escalation, customer view, public knowledge pages.
2. Loyalty: earn and spend rules, levels, expiry, birthday, coupon, append-only ledger, fraud limits.
3. Survey after purchase or service; a bad score alerts the manager and creates a task.
4. Segments with live count. Campaigns by SMS, email and allowed channels: test, schedule, consent, opt-out, limits, results. Sending always needs human approval.
5. Forms and landing pages that create leads, with source tracking and spam protection.
6. Retention agent and Content agent, with the business's tone, content calendar and approval. No invented claims about a product.
7. Projects: tasks, milestones, timeline, time records and customer portal with separate safe login.
8. Suggested reply and summary tools for support.

## Acceptance
- A person who opted out never receives a campaign, tested at the moment of sending.
- Points balance is right after purchase, return, expiry and repeated events.
- A portal user sees only their own projects, files and tickets.
- A paused campaign stops within one batch and can resume without duplicates.

## Finish
Run `npm run verify` and `npm run e2e`. Fix every failure at its cause. Then:
1. Compare the result with each acceptance line above and mark it pass or fail, with evidence (test name or steps).
2. Compare every new screen with `docs/DESIGN.md` using screenshots at 360 and 1440 px, light and dark, and fix what does not match.
3. Update `docs/PROGRESS.md` and `docs/DECISIONS.md`, and commit.
4. Report in Persian: what works, how I can try it (address and demo login), what is missing, what I must provide.
5. Stop. Do not start the next stage.

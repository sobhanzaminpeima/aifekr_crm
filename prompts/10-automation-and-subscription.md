# Stage 10: Automation, reports, sales agents and our own subscription

Read `CLAUDE.md`, `docs/RETENTION.md`, `docs/GAP.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md` and `docs/PROGRESS.md` first. Check that stage 09 is complete; if its tests fail, stop and tell me. Show a short plan, then do the work.

## Goal
The team works proactively, and the platform earns money.

## From AIFekr
Use as a source: follow-up policy engine, automation rules and quote logic for billing. The subscription and AI wallet belong only to this product and are not shared with AIFekr. See `docs/GAP.md`.

## Build
1. Automation builder: trigger, condition, wait, action; visual on desktop, simple list on mobile; test run, history, versions; loop and rate protection.
2. Report builder with ready reports and filters; questions in Persian become a safe query description, never raw SQL from the model; show how the number was calculated.
3. Sales agent and Follow-up agent from SPEC, with quiet hours, frequency limit, consent and channel windows.
4. Adviser agent: alerts and suggestions, each with numbers, reason and expected effect; an approved suggestion runs through normal tools.
5. Subscription: plans, limits, trial, monthly and yearly, upgrade, downgrade to read-only excess, grace period, platform invoice.
6. AI credit wallet: included credit, extra credit, cap, 80% warning, transparent list of every charged unit with a dispute button.
7. Super admin: revenue, overdue, churn, AI cost and margin per business, price and plan editor with history. Existing customers keep their price until I change it.
8. Public Persian landing and pricing pages with self sign-up.
9. Public API and webhooks as in SPEC section 10, for the modules that exist now.
10. Sales targets. Cancellation, refund rule and full export without contacting support.
11. Renewal, failed-payment, pause, smaller-plan and cancellation journeys from RETENTION.

## Acceptance
- An automation that triggers itself is stopped and reported.
- Every report total equals an independent query on the seeded data.
- Wallet and invoice totals match the ledger after retries and reversals.
- A suspended or overdue business can still export its data.
- An API key cannot exceed its scopes, tenant or plan; a repeated request with the same idempotency key has one effect.
- A webhook receiver that is down gets events later, in a documented way, and can verify the signature.
- Cancelling takes at most three steps, works without support, and leaves the data export available.

## Finish
Run `npm run verify` and `npm run e2e`. Fix every failure at its cause. Then:
1. Compare the result with each acceptance line above and mark it pass or fail, with evidence (test name or steps).
2. Compare every new screen with `docs/DESIGN.md` using screenshots at 360 and 1440 px, light and dark, and fix what does not match.
3. Update `docs/PROGRESS.md` and `docs/DECISIONS.md`, and commit.
4. Report in Persian: what works, how I can try it (address and demo login), what is missing, what I must provide.
5. Stop. Do not start the next stage.

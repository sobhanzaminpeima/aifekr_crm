# Stage 11: Online store, point of sale, branches and shipping

Read `CLAUDE.md`, `docs/GAP.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md` and `docs/PROGRESS.md` first. Check that stage 10b is complete; if its tests fail, stop and tell me. Show a short plan, then do the work.

## Goal
Sell on the web and in person from the same products and stock.

## From AIFekr
Use as a source: nothing. Decide the shop domain first; customer shops never run on `*.aifekr.com`. See `docs/GAP.md`.

## Build
1. Store site per business: themes, own domain, pages, search, filters, cart, checkout, tracking, SEO and good speed on slow mobile networks.
2. Abandoned cart with consent and a limited number of reminders.
3. Point of sale: barcode, quick search, hold sale, mixed payment, receipt, return, open and close cash drawer with difference report, cashier permissions.
4. Offline point of sale: queue sales locally, synchronise once, show conflicts. State clearly what is not possible offline.
5. Branches: stock, staff, prices, cash and reports per branch; stock transfer with approval.
6. Shipping interface: price, label, tracking and status; zones and free-shipping rules. Real carrier only from official docs and with credentials.
7. Extend agents to answer order-status questions across channels.

## Acceptance
- The same last item sold in store, Telegram and point of sale cannot be oversold online; offline conflict is shown to the manager.
- Two hundred offline sales synchronise exactly once after an interrupted connection.
- Cash drawer totals match the ledger.
- A custom domain cannot be claimed without proof of ownership.

## Finish
Run `npm run verify` and `npm run e2e`. Fix every failure at its cause. Then:
1. Compare the result with each acceptance line above and mark it pass or fail, with evidence (test name or steps).
2. Compare every new screen with `docs/DESIGN.md` using screenshots at 360 and 1440 px, light and dark, and fix what does not match.
3. Update `docs/PROGRESS.md` and `docs/DECISIONS.md`, and commit.
4. Report in Persian: what works, how I can try it (address and demo login), what is missing, what I must provide.
5. Stop. Do not start the next stage.

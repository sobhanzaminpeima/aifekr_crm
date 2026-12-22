# Stage 15: Inventory, purchasing, staff and production

Read `CLAUDE.md`, `docs/GAP.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md` and `docs/PROGRESS.md` first. Check that stage 14 is complete; if its tests fail, stop and tell me. Show a short plan, then do the work.

## Goal
The first half of the ERP.

## From AIFekr
Use as a source: purchase orders, average cost, payroll rules. See `docs/GAP.md`.

## Build
1. Several warehouses and locations, transfer, count with approval, batches, serials and expiry. Migrate existing stock without a changed total.
2. Suppliers, purchase request, order, partial receipt, return, landed cost and supplier balance.
3. Valuation by moving average; explain in DECISIONS how negative stock and late receipts are handled.
4. Forecast with a simple transparent method first, accuracy measured on past data, and «داده کافی نیست» when history is short. Stock agent suggests purchase orders.
5. Employees, contracts, attendance, shifts, leave. Commission rules by sale, margin, product, target and return.
6. Payroll calculation with configurable, dated rules. Ship no legal rate as fact; I must enter and confirm them with an accountant.
7. Optional production and distribution, off by default: bill of materials, work order, consumption, output, waste, delivery route.

## Acceptance
- Stock quantity and value equal the ledger after random sequences of operations.
- A partial receipt, return and transfer cancelled midway leave no wrong balance.
- Commission is corrected when an order is returned.
- An employee sees only their own pay; managers only with permission.

## Finish
Run `npm run verify` and `npm run e2e`. Fix every failure at its cause. Then:
1. Compare the result with each acceptance line above and mark it pass or fail, with evidence (test name or steps).
2. Compare every new screen with `docs/DESIGN.md` using screenshots at 360 and 1440 px, light and dark, and fix what does not match.
3. Update `docs/PROGRESS.md` and `docs/DECISIONS.md`, and commit.
4. Report in Persian: what works, how I can try it (address and demo login), what is missing, what I must provide.
5. Stop. Do not start the next stage.

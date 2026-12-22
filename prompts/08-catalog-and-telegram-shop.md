# Stage 08: Products, orders and Telegram shop

Read `CLAUDE.md`, `docs/GAP.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md` and `docs/PROGRESS.md` first. Check that stage 07 is complete; if its tests fail, stop and tell me. Show a short plan, then do the work.

## Goal
Products are entered once and sold in Telegram and CRM.

## From AIFekr
Use as a source: average-cost stock logic. Variants, carts, orders and the Telegram shop are new. See `docs/GAP.md`.

## Build
1. Products, categories, images, options, generated variants, SKU, barcode, price, compare price, cost, tax and status. Bulk edit and Excel import.
2. Discounts: percent or amount, code, dates, limits, minimum order, clear order of calculation. All calculation on the server.
3. Stock per variant from an append-only ledger, with timed reservations. One default warehouse now, designed for several.
4. Orders from every channel in one list: status flow, manual order, edit rules, cancel, return, partial refund record, print.
5. Telegram shop: categories, search, product, choose only available variants, cart, address, order, my orders, talk to a person.
6. Payment step through the payment interface with a fake provider; the real one comes in stage 09.
7. Agent tools: find product, check variant, build cart, create order draft. Prices and stock only from tools.
8. Shop report: sales, best sellers, margin, channel, returns.
9. Import products, variants, stock and images with the same smart import. Barcode labels.

## Acceptance
- Fifty simultaneous buyers for the last item: exactly one succeeds.
- An expired reservation returns stock once; cancel and return never count twice.
- Price changed while the cart is open: the buyer is told before paying.
- Property tests for discount, tax and rounding; totals always match line sums.
- End-to-end Telegram purchase with simulated updates, including choosing a sold-out variant.
- Importing the same product file twice updates by SKU and does not double stock.

## Finish
Run `npm run verify` and `npm run e2e`. Fix every failure at its cause. Then:
1. Compare the result with each acceptance line above and mark it pass or fail, with evidence (test name or steps).
2. Compare every new screen with `docs/DESIGN.md` using screenshots at 360 and 1440 px, light and dark, and fix what does not match.
3. Update `docs/PROGRESS.md` and `docs/DECISIONS.md`, and commit.
4. Report in Persian: what works, how I can try it (address and demo login), what is missing, what I must provide.
5. Stop. Do not start the next stage.

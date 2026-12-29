# Stage 11 · review evidence

Base: develop at 89e71f2 (PR #11). Scope: the eight commerce slices since eae0d11.
This is the slice 9 review of that work, not the owner's final Mac gate.
All businesses, messages, transactions, carrier events and DNS answers in these checks are fixtures.

## Acceptance checks

The paths below are relative to tests/. Run npm run verify before npm run e2e on the isolated test database.

| Check | Evidence and boundary |
| --- | --- |
| Last item | integration/till.test.ts, “allows exactly one claim to the last piece”. Promise.allSettled races checkout, Telegram quote/insertOrder/placeCore and sell. One success, only stock errors for losers, one order and zero free. This tests the real database paths without a live bot. |
| Offline shortage | integration/offline-till.test.ts reserves first, verifies the missing quantity for the branch manager and denies other scopes. e2e/offline-till.spec.ts checks the visible shortage and resolves it. |
| Interrupted 200 | e2e/offline-till.spec.ts, 1440 light, disconnects Chromium, queues 200 cash sales, loses a committed reply and reloads. Checks sale keys, order IDs, payments, ledger positions, amounts, stock and shortage. The schema replay test alone would not establish this. |
| Cash | integration/till.test.ts compares expected cash to the sum of cash entries after split tenders, repeated withdrawal and deposit. Checks the counted difference and a single refund under concurrent retries. The new test changes the split, total, revision, movement direction and amount under existing keys and checks the ordered ledger. |
| Domain | integration/commerce-schema.test.ts rejects pre-proved and first-party hosts. integration/store.test.ts tests wrong and correct TXT answers, two tenants, changing and releasing the claim. Pending names do not resolve. No real DNS request. |
| Owner only | integration/order-status.test.ts covers original Telegram chat, four inbox channels, guessed details, tenant and branch mismatch, expiry, replacement, concurrent consumption and checks at confirmation. e2e/store.spec.ts verifies that the reply appears only after staff confirmation. |

## Review of the merged implementation

- Compared the twelve commerce tables to the fixtures in tests/support/isolation-registry.ts and the policy checks in tests/integration/isolation.test.ts. Checked forced RLS, tenant scope, composite links and the restricted grants for the store and ledger. No new schema in this slice.
- Traced host resolution through store-host.ts, store.ts, the shared reseller proof helper and the database guard. Checked the public route's origin checks, private cookies, tenant entry and escaped HTML. The store remains a local showcase. No production launch or real domain verification was exercised.
- Checked server permissions and branch selection in transfers, shipping, parcels, till, offline and order-status. Transfer dispatch requires a second actor. Parcel positions, transfer versions, cash positions and offline cart versions determine transitions. Inbound position and the bound conversation/message determine the inquiry. No assistant auto-send.
- Followed branch quote, reservation and drawing down stock through the business lock. Reviewed integer currency amounts, the cash-only sum and the distinction between an original payment and a later return. A retry now compares the original posted tenders and revision. A repeated movement must agree with its shift, direction and signed amount.
- Related regression suites: shop-branches, shop-shipping, cart-reminders, commerce-schema, isolation, store, till, offline-till and order-status under tests/integration.

## Screen review

Chromium, Persian RTL, 360 × 740 and 1440 × 900, each light and dark.
Run node tools/e2e.mjs shop.spec.ts shipping.spec.ts store.spec.ts till.spec.ts on the production build after database preparation.
The till pattern includes offline-till.spec.ts. Inspect test-results/look before another Playwright run clears it. Keep captures local. The inquiry code is masked.

| Flow | Screenshot names (before width and theme) |
| --- | --- |
| Branches and draft | shop-transfer-source, shop-transfer-destination, shop-draft-delivery |
| Shipping | shipping-zones, shipping-choice, shipping-packing, shipping-label, shipping-history |
| Shop and inbox | store-settings, store-home, store-filtered, store-page, store-product, store-cart, store-reminder, store-waiting, store-track, store-code, store-inquiry |
| Till | till-open, till-split, till-receipt, till-return, till-report, offline-waiting, offline-conflict |
| Existing product and order pages | shop-products, shop-product, shop-orders, shop-order-who, shop-order-new, shop-order-waiting, shop-order-confirmed |
| Shared test payment | shop-pay, shop-pay-bank, shop-pay-done |

Reviewed these 144 captures with the side-scroll and accessibility checks. The printable label stays on white paper in both themes. Store links now have at least 44 × 44 CSS pixels. The store tests check RTL, link size and the absence of extra resource loads on the fixture pages.

Navigation Timing decoded HTML bytes, garden fixture, same values across the four configurations: home 4683, filtered 4654, content 3729, product 4193, cart with checkout 7219, reminder 6203, waiting for payment 4204, paid tracking 4045. The 32 KiB regression ceiling applies to this fixture. These are decoded sizes, not bandwidth or latency measurements. No physical device, real printer or external payment service was used.


## Execution

Node 24.24.0, isolated Compose services and example seed. Local npm run verify passed typecheck, lint, 1,250 unit tests, 896 integration tests and the build. All 20 targeted browser cases passed, including the interrupted 200, plus four runs with the added draft delivery step. See the pull request checks for the full production and preview runs. The final Mac gate is separate.

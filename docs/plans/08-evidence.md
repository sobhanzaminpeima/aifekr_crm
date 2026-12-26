# Stage 08 evidence

Products are entered once and sold in the CRM and in a Telegram chat. Nothing real was connected: Telegram is played by tests and by a page for developers, the bank is a test bank, and no message, payment or customer left this computer.

## Acceptance
| Line of the stage | Result | Evidence |
| --- | --- | --- |
| Fifty simultaneous buyers for the last item, exactly one succeeds | pass | `shop-orders.test.ts`: "of fifty buyers at the same moment exactly one gets it", and "is decided by the stock itself, also without the lock of the business" |
| An expired reservation returns the stock once; cancel and return never count twice | pass | `shop-orders.test.ts`: "goes back once when the time is over, however often it is said", "puts the goods back once when it is cancelled, before and after the sale", "takes returned goods back once". Every test compares the shelf with the sum of the ledger. |
| The price changes while the cart is open: the buyer is told before paying | pass | `shop-telegram.test.ts`: "hears of a new price before the order, and nothing is ordered at the old one", "tells a price that changed also when the buyer presses add once more" |
| Property tests for discount, tax and rounding; totals equal the sum of the lines | pass | `src/lib/shop/pricing.test.ts`: "the lines add up, no amount is negative and nothing is below a toman or a cent" and "pieces that come back are together worth exactly what was paid for the line", both with random carts; the database checks the sum of every line as well |
| A purchase in Telegram from end to end with simulated updates, with a sold-out variant | pass | `shop-telegram.test.ts`: "from the first word to the paid order, past a variant that is sold out"; the same in a browser in `shop.spec.ts` |
| The same product file twice updates by SKU and does not double the stock | pass | `shop-import.test.ts`: "brings goods in with their sizes, and the same file again changes nothing" |

**Full gate** at `d976f3d` on a fresh database: 1,173 unit, 650 integration, 155 browser and 257 preview tests, none failed, none skipped. GitHub Actions ran the same commit: all four jobs green.

The run before it, at `68c7b78`, failed in one browser test, here and in GitHub Actions. The test looks for texts of the old prototypes in the production build. It found three titles of columns, such as "نام محصول", that the import of goods has to know. `tests/e2e/preview-traces.ts` now leaves out exactly the words of that list; it still looks for 1,369 traces.

## Independent check
A second Claude without the history of this work read the database, money, rights, assistants and outgoing messages. It found two high, four medium and some low points. All are repaired, each of the high and medium ones with a test. Of the low ones, three have no test of their own: an order that costs nothing, copying the order of a customer who was joined with another, and an unreadable message in the queue. Two points were decided and not only repaired:
- whoever may write orders may also change the cost of sending;
- a real server never gets the test bank (`CRM_PILOT=on` switches it off).

The check read the code; the attacks on concurrent work were run by the tests, not by the checker. After the repairs there was no second check.

## Screens
All new pages were opened by the browser test at 360 and 1440 px, light and dark, with a check for accessibility and side scrolling, and looked at against `docs/DESIGN.md`. One printed page of labels was read back by the recognition of macOS: 21 of 21 codes. No real scanner or label printer was used.

## What is missing or was not tried
- No real Telegram bot, bank or message. The sending job for Telegram is not connected; it comes with the owner's yes. The confirmation of a pressed button must then be added.
- Pictures of products stay locked, because there is no real scanner for files. The bot therefore sends no pictures.
- One warehouse. The tables can hold several, the pages show one.
- The order slip is not an official tax invoice.
- A payment that the bank still calls "pending" when the time of the order ends is not asked about again by itself, only when the buyer comes back. This belongs to the real provider in stage 09.
- No load test of the shop, no Safari, Firefox or real phone.

## What the owner must provide
A Telegram bot with its token, a contract with a payment provider (stage 09), a scanner for files, and the tax rate to use. Until then the features stay off.

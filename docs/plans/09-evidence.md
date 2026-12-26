# Stage 09 evidence

From the quote to the money in the bank, with a paper at every step. No real money moved: the only bank that was reached is the public sandbox of Zarinpal, with a random merchant id and invented customers.

## Acceptance
| Line of the stage | Result | Evidence |
| --- | --- | --- |
| Repeated, late, out-of-order and forged callbacks never make a wrong or double payment | pass | `zarinpal.test.ts`: "succeeds only after verify, once, whoever and however often asks", "takes the money of one visit when a buyer pays in two windows", "does not take the money of an old link when the invoice is paid already", "gives an old link no second life when there is a newer one", "cannot use the reference of one payment for another" |
| Two people who issue together get unique numbers in a row | pass | `invoices.test.ts`: "has no gap and no twin when many people issue at the same time", "has only the number that the series gave, also behind the back of the program" |
| Payments, credit notes and balance always agree | pass | `invoices.test.ts`: "always agrees: invoice, credit notes, payments and balance, in any order", with random steps |
| A payment uses only the merchant id of that business; a missing or wrong one gives a clear message and never falls back to ours | pass | `zarinpal.test.ts`: "is the only one that is used, and without one nobody can pay", "that only the sandbox has tried takes no real money". The program knows no merchant id of its own. |
| Zarinpal: success, cancel, timeout, closed browser, repeated callback, wrong amount, already verified | pass | `zarinpal.test.ts`, one test for each, against a double written from the official documentation |
| A sandbox payment from start to end | pass | Done twice in a browser at `sandbox.zarinpal.com`, the second time on the code of the gate: link, bank page, return, "پرداخت انجام شد", receipt number, and the invoice paid in the database |
| Persian text in the PDF looked at by eye | pass | Invoice, quote, credit note and contract from the running program: joined letters, right to left, Persian digits, embedded font. The final text of the contract to begin with was looked at in a file made by the test. |

**Full gate** at `40fb273` on a fresh database: 1,183 unit, 709 integration, 160 browser and 257 preview tests, none failed, none skipped.

## Independent check
A second Claude without the history of this work read the database, money, permissions and assistant. It found no way to book money twice, to pay into the account of another business or to read its data. It found two high, eight medium and four low points. All are repaired. The high, medium and three of the low ones have a test; the fourth, the rollback script, was run by hand.
- High: an order from a quote lost the promised price when it was placed; one very long word in a contract could stop the server for everybody.
- The check read the code and tried only the speed of the PDF. After the repairs there was no second check.

The rollback was run inside a transaction on a database full of test data and compared with the one of stage 08: 3,052 parts of the schema are the same, and one constraint is marked "not validated".

## Screens
All new pages were opened at 360 and 1440 px, light and dark, with a check for accessibility and side scrolling, and looked at against `docs/DESIGN.md`. What the repairs added later (closing an unclear payment, two notes of warning) was not looked at in a picture.

## What is missing or was not tried
- No real payment, no real merchant id. `CRM_ZARINPAL` stays off or on the sandbox.
- Outside Iran there is no online payment. Stripe is proposed in `docs/DECISIONS.md`, not built.
- Money goes back by hand and is written down; the program moves none.
- The tax system of Iran (سامانه مؤدیان) has a queue, a check of fields and a double, no real connection.
- Quotes, invoices and reminders leave the program only as a file, a link or a message in a chat; no real channel, SMS or e-mail is connected.
- Contracts are signed on paper until stage 14. The texts to begin with are not legal advice.
- The font on paper has one weight; bold is drawn with a thin line around it.
- No Safari, Firefox or real phone.

## What the owner must provide
A merchant id of Zarinpal for each business and a written yes for real payments; a tax adviser for the tax system; a lawyer for the texts of contracts; a yes and a company abroad for Stripe.

# Stage 10 evidence

Automations, reports and targets, the sales, follow-up and adviser assistants, our own subscription with credits, the money pages of the owner of the platform, the public API with webhooks, and the public page with prices. No real money moved, no message left the computer and no model was asked: test bank, simulated Telegram, invented customers.

## Acceptance
| Line of the stage | Result | Evidence |
| --- | --- | --- |
| An automation that triggers itself is stopped and reported | pass | `automation.test.ts`: "that starts itself is stopped, switched off and reported", "that starts another one, which starts the first, is stopped too" |
| The total of every report equals an independent query on the same data | pass | `reports.test.ts`: "every ready report has the total of an independent count of the stored rows" |
| Wallet and invoices match the ledger after retries and reversals | pass, after repairs | `billing.test.ts`: "come once a month, are charged once, and come back after a reversal", "without a cap touch nothing that was bought, and survive many reversals", "goes back once: an order that counted on it is void", "goes back whole after an upgrade, with what the first plan had left" |
| A suspended or overdue business can still export | pass | `pilot.test.ts`: "still gives its data to an owner, and to nobody else"; `billing.test.ts`: "waits for the money for some days, and then works as the free plan"; the browser test opens the export after cancelling |
| A key cannot exceed its scopes, tenant or plan; the same idempotency key has one effect | pass, within 24 hours | `api.test.ts`: "a key does only what its scopes say, and only in its own business", "a key has never more rights than its person, and dies with them", "all keys together keep to the number of the plan, and one key to its minute", "the same idempotency key has one effect, also at the same moment" |
| A receiver that is down gets the events later in a documented way and can check the signature | pass, after repairs | `api.test.ts`: "a receiver that is down gets the event later, signed, with the same number", "what an address misses after it was switched off is kept, and goes out with one press"; `api-guide.test.ts` runs the code of the guide |
| Cancelling takes at most three steps, works without support and leaves the export | pass, after repairs | `growth.spec.ts`: a link and a button, at 360 and 1440; `billing.test.ts`: "on its way stops nobody from leaving, and a wrong report can be taken back" |

**Full gate** at `d9ccb75` on a fresh database: 1,214 unit, 779 integration, 170 browser and 257 preview tests, none failed. The first run of the gate, at `329aca2`, failed in three browser tests: the test that attacks `/admin` did not know the new money actions and the new fields of a plan, and two sentences of the prototypes stood in comments that reached the build. No money action could be used without the right. All three are repaired.

## Independent check
A second Claude without the history of this work read the database, money, permissions, API, automations, assistants and reports, and tried to break them with tests of its own. It found no way to read the data of another business, to write a plan or credits, or to get past the scopes of a key. It found five high, seven medium and four low points.
- High: money given back could still pay for an upgrade; a refund after an upgrade left out what the first plan had paid; a planned change to a plan that was retired stopped the daily work of that customer; a follow-up that waited for the morning kept back every later answer; "stop" and the weekly limit counted for a chat and not for the customer.
- Fourteen are repaired. Two are decisions in `docs/DECISIONS.md`: follow-ups in the web chat of the shop appear at once, and the days of grace can be used by whoever pays late every time.
- All high and medium points have a test. That one part of the daily work fails alone, and the page of the invoice while the bank has no answer, were read and not tested.
- After the repairs there was no second check.

The rollback was run inside a transaction on a database with invented data and compared with the one of stage 09: 4,392 parts of the schema are the same, none is missing, none is left over.

## Screens
All new pages were opened at 360 and 1440 px, light and dark, with a check for accessibility and side scrolling, and looked at against `docs/DESIGN.md`. Of the two states that the repairs added to the plan pages one picture each was looked at; the line and button for missed webhook events were not looked at in a picture.

## What is missing or was not tried
- No real payment for the subscription: `CRM_ZARINPAL` stays off or on the sandbox, and a transfer is confirmed by a person.
- Money goes back by hand and is written down.
- Coupons and the sale of single modules are not built.
- No prices in dollars are in the invented data; the page of prices then says "ask us".
- Questions about reports are read by known words. No model is connected.
- What an assistant collects counts as a unit only for invoices without an order.
- The source of a customer is only "by hand" or "import".
- One test of the clock (`platform-product.test.ts`, both admin pages) failed once in a full parallel run and passed in every run since. The cause is not proven.
- No load test of this stage, no Safari, Firefox or real phone.

## What the owner must provide
The final prices, limits and refund rule; an account for transfers (`CRM_PLATFORM_ACCOUNT`) and a merchant id of ours with a written yes for real payments; the lawyer's text of the terms; the decision about the days of grace.

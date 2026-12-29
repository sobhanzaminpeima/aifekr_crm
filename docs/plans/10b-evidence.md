# Stage 10b evidence

Resellers with their panel, money and brand, the messaging centre, keeping customers, the adviser of the platform, coupons, credit for recommending, and the rest of SUPER-ADMIN for the modules that exist. No real money moved, no message left the computer, no contract was made, no DNS was changed and no model was asked: invented resellers and customers.

## Acceptance
| Line of the stage | Result | Evidence |
| --- | --- | --- |
| A reseller cannot see, guess or change the businesses of another, or read customer data without a grant | pass, after repairs | `resellers.test.ts`: "reads no table of a business, also when it names the business itself", "sees nothing without a living session, and only its own rows with one", "cannot act on a business of another reseller or of us"; `provider-unpaid.test.ts`: "is held to the roles of its people also by the database"; `partner-site.spec.ts`: "opens only the businesses of the reseller" |
| Discount, minimum, balance and settlement agree with the ledger after upgrade, refund, cancellation and transfer | pass, after repairs | `resellers.test.ts`: "sells with the discount of the day, once for each key, and the account says the same", "takes the lower discount below the minimum, after the time to start", "gives back the unused part at an upgrade, and the whole sum at a refund"; `platform-resellers.test.ts`: "moves only after a yes of its owner, with its paid time and a history"; `provider-unpaid.test.ts`: "gets no higher discount from sales that can still be given back", "may also come when the reseller ended the plan" |
| A business whose reseller did not pay can still export | pass | `provider-unpaid.test.ts`: "has the days of grace, hears it once and may come to us", which makes and opens the export after the plan has ended |
| A message for one region or level reaches exactly that group, once | pass | `platform-resellers.test.ts`: "for one region and level reach exactly that group, once"; `partner-panel.test.ts`: "reaches each business of this reseller exactly once, also when batches run together" |
| The numbers of the adviser equal an independent query, and it has no tool that changes anything | pass | `platform-home.test.ts`: "the adviser gives the same numbers as a second, independent question", "the brief comes once a day, not before the morning, and changes nothing else" |
| Every sensitive action asks for a fresh proof and leaves an audit entry | pass | `admin-attacks.spec.ts` sends every action of `/admin` without a sign-in, without the role and without a proof; `platform-resellers.test.ts`, `platform-agents.test.ts`, `coupons.test.ts` |
| Recommending oneself and unpaid sign-ups give no credit | pass | `coupons.test.ts`: "gives credit once, after a real payment and after the days of refund", "gives nothing for the own second business, a colleague or a refund" |
| The limit of the week holds, and choice and quiet hours are checked when sending | pass, after repairs | `care.test.ts`: "sends two in a week when many come at once, and the most important ones", "looks at quiet hours and at the choice of the person when it sends", "tells every owner outside of the own quiet hours, once, and counts it as one message" |
| Renewal and leaving match an example worked out by hand | pass | `tests/unit/care.test.ts`: "is the same as the example that was worked out by hand"; `care.test.ts`: "are the same as a second question to the database" |
| A journey stops at once at its goal or an answer | pass | `care.test.ts`: "stops at once when the goal is reached or the business writes" |
| The retention agent cannot send, give a discount or change a plan without a yes | pass | `care.test.ts`: "cannot be sent by the program of a business without a yes", "come once a day from the agent, which writes nothing else" |

**Full gate** at `a0bda78` on a fresh database: 1,248 unit, 856 integration, 178 browser and 257 preview tests, none failed. Three runs before failed. At `d8d9abd`: two kinds of buttons on the page «ماندگاری مشتری» had a name for screen readers without their visible text, and two integration tests depended on what others had left in the shared database. At `5ac48dd`: the share of leaving customers on the money page counted customers who had come within the same month, so it could be missing or above 100 %; and the order of the events of an assistant came from the clock of the database, which stepped back by up to a quarter of a second on this computer (measured). At `07f7724`: one test of the automations did not see an event that was due a moment later; the helper that plays the worker in tests now looks again for up to a second, as the real worker does. All are repaired, the two faults of the program with a test that failed before. Two more tests that depended on the time of the day or on two clocks were made independent of them; no expectation was lowered.

Between the third run and the last one the integration tests failed four times in one repetition: twice in the order of rows, probably because of the same clock, and twice because the computer had neither memory nor disk left. The cause of the clock was the machine of the database: two services set its time against each other. The owner allowed switching one off (`systemd-timesyncd` inside Colima) and restarted the computer. After that 220,000 readings showed no step back, and all 856 integration tests passed twice in a row before the gate. A fourth run was cut off when the session of the tool ended: its unit and integration tests had passed, its browser tests had not finished. The run above was started again from the beginning. The program still sorts some lists, such as the movements of the stock, by ids that come from the clock; a server whose clock steps back could show two rows in the wrong order.

**GitHub Actions** at `c4003a0`: the container image, the code scan and the search for weaknesses and secrets passed. Two of 856 integration tests failed, so its browser tests did not start. One test met the brief that the real worker of another test had written the same day; the other took the code of an authenticator exactly at the edge of its 30 seconds. Both were reproduced and only the tests were changed, with the same expectations. After that all 856 passed on the Mac; the full gate was not repeated there, because no code of the program changed. The result of the next run stands in GitHub Actions.

## Independent check
A second Claude without the history of this work read the code of the stage and tried to break it with tests of its own. This was also the review of the money and separation parts of phase 2. It found one critical, one high and five medium points, and some low ones. It found no way into the data of another business or reseller, the credit limit held against 16 sales at the same time, and refunds and coupons counted once.
- Critical: when the plan of a customer was not renewed by its reseller, the daily work of that business stopped, the plan stayed open without an end and the owners heard nothing.
- High: a customer whose reseller had reached its credit limit could neither go on nor come to us.
- Medium: a volume discount could be kept after giving back the sales it came from; time paid by a reseller was lost at a change of plan after a move; somebody who had only applied could already add staff; the roles inside a reseller were checked by the program and not by the database; maintenance left some pages open.
- The critical, the high and all medium points are repaired. Each of them failed in a test first, except maintenance, which has a browser test now. The low points about the domain list, our name in a brand, codes, quiet hours of two owners, the end of the month, the order of the adviser and large mailings are repaired as well. The one that stays is in the next section.
- After the repairs there was no second check.

The rollback was run inside a transaction on a database with invented data and compared with the one of stage 10: 5,101 parts of the schema are the same, none is missing, none is left over.

## Screens
The panel of a reseller was opened at 360 and 1440 px, light and dark, with a check for accessibility and side scrolling. Of the new pages of `/admin` pictures were looked at against `docs/DESIGN.md`. After the last repairs, which changed texts and no layout, no new pictures were taken.

## What is missing or was not tried
- The proof of a domain is not asked for again later. That belongs to the release (stage 12). No real DNS and no real certificate was tried.
- The playground and the test of a connection with a real model, the routing table by plan and the state of each single channel wait for real providers.
- The sale of single modules is not built.
- The product sends no email. The sender line of a reseller is only stored until a sender of SMS is connected.
- Files in conversations stay locked until a real scanner exists.
- A reseller pays by transfer, which a person of ours confirms. There is no online payment for resellers.
- After a move to us a larger plan begins only when the time that the reseller had paid is over.
- The highest number of recommendations in a month has no test of its own.
- No load test of this stage, no Safari, Firefox or real phone.

## What the owner must provide
The lawyer's contract for resellers; the discount levels, minimum, credit limit and days for paying that shall really count; the final prices and refund rule; an account for transfers; a domain and a server for the first white-label; the decision about the first resellers.

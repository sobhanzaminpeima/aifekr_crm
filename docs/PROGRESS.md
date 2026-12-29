# Progress
Update at the end of each stage.

| Stage | Status | Date | Verify result | Known gaps |
| --- | --- | --- | --- | --- |
| 00 | passed | 2026-12-22 | no code yet; gate checks Git and files only | Docker is missing on the build computer; its memory is 5.8 GB. The live site's cookies were not checked. |
| 01 | passed | 2026-12-23 | gate passed: 427 unit, 110 integration and 55 browser tests, build; a clean clone installs and passes `verify` | No independent review yet: it comes after 07 (owner). Lunar holidays must be entered from the official calendar. First CI run on GitHub: scans, image, types, unit and integration tests passed, the browser tests failed; they pass on Windows and in a Linux container, cause unknown. Not tested: Safari, Firefox, real phones, screen readers, a real transaction-mode pooler, `global-error.tsx`. Claiming an event takes about 170 ms with 50,000 waiting. |
| 01b | passed | 2026-12-23 | gate passed: 519 unit, 110 integration, 57 browser tests on the production build and 264 on the preview build; 19 fixes in `docs/screens/CRITIQUE.md` | Everything is a prototype with invented data in `/preview`. The owner approved the look, and the test with three real people (`docs/screens/TRY-IT.md`) has not happened; the five tasks were tried only by us. Not tested: real phones, screen readers, Safari, Firefox, 200% text on the shared parts. Colour or spacing changes are noticed only on Windows. After an approval on a phone, what stands below moves when the next slip arrives. |
| 02 | gate passed | 2026-12-25 | Mac gate at 4b2dfe7, 1078 unit, 517 integration, 104 production and 257 preview browser checks. See docs/plans/02-evidence.md. | Independent review outstanding. Support shows counts only. Windows pixel checks and physical devices not exercised on macOS. |
| 03 | gate passed | 2026-12-25 | Mac gate b2edceb, 1081 unit, 537 integration, 121 production and 257 preview browser tests. See docs/plans/03-evidence.md. | Scanner double only. Real spreadsheet application and independent review pending. |
| 04 | gate passed | 2026-12-25 | Stage 04 passed on macOS at 5e2a5d2 with 1089 unit, 544 integration, 129 production and 257 preview checks. Local channel doubles only. Apply inbox and inbox_hours migrations. | See docs/plans/04-evidence.md for gaps. |
| 05 | gate passed | 2026-12-25 | Stage 05 passed on macOS at 376e807 with 1094 unit, 553 integration, 137 production and 257 preview checks. Live models and Telegram remain disconnected. | See docs/plans/05-evidence.md for gaps. |
| 06 | gate passed | 2026-12-25 | Stage 06 passed on macOS at 84e3420 with 1096 unit, 555 integration, 141 production and 257 preview checks. Automatic execution remains locked. | See docs/plans/06-evidence.md for gaps. |
| 07 | gate passed, **no-go for release** | 2026-12-26 | On the production images: 150 browser tests, installation, release, rollback, restore, damaged copy and load target (500 sign-ins a minute, 1,000 active people, 95 % under 0.5 s). See docs/plans/07-evidence.md. | Needs the owner: SMS sender, server, second storage, lawyer's text, outside penetration test, written approval. |
| 08 | gate passed | 2026-12-26 | Mac gate d976f3d, 1173 unit, 650 integration, 155 production and 257 preview browser tests. Test bank and simulated Telegram only. Apply the shop and shop_pay_token migrations. See docs/plans/08-evidence.md. | Needs the owner: Telegram bot, payment contract, file scanner, tax rate. |
| 09 | gate passed | 2026-12-26 | Mac gate 40fb273, 1183 unit, 709 integration, 160 production and 257 preview browser tests. A payment in the public sandbox of Zarinpal from start to end. Apply the invoices migration. See docs/plans/09-evidence.md. | Needs the owner: merchant ids and a written yes for real payments, tax adviser, lawyer. |
| 10 | gate passed | 2026-12-26 | Mac gate d9ccb75, 1214 unit, 779 integration, 170 production and 257 preview browser tests. Test bank and simulated Telegram only. Apply the automation_and_subscription migration. See docs/plans/10-evidence.md. | Needs the owner: final prices and refund rule, account and merchant id of ours, lawyer's text. The sale of single modules is not built. Coupons came with 10b. |
| 10b | gate passed | 2026-12-27 | Mac gate a0bda78, 1248 unit, 856 integration, 178 production and 257 preview browser tests. Invented resellers only. Apply the resellers_and_care migration. See docs/plans/10b-evidence.md. | Needs the owner: contract and terms for resellers, prices. Stage 12: ask for the proof of a domain again from time to time, real DNS and certificate. Later: online payment for resellers, sale of single modules, playground with a real model. |
| 11 | in progress | 2026-12-30 | Slices 1–9. Commerce schema, branch stock and transfers, shipping, test storefront, opt-in reminders, online and offline tills, and owner-scoped order status suggestions. See docs/plans/11.md. | Slice 9 review recorded in docs/plans/11-evidence.md. Merge and final Mac gate pending. |

## Stage 11 · shipping update, 28 December 2026

Slice 3 adds branch shipping zones, free thresholds, collection, printable parcel labels and staff tracking on the existing commerce schema. The shipping adapters are manual and simulated. Slice 4 adds a private buyer receipt. Slices 6 and 7 add the online till, offline cash sales and manager conflict review. Slice 8 adds human-confirmed order status replies in all four inbox channels. Slice 9 reviews the screens and commerce controls, enlarges storefront links and checks till retries against the original entries. The final Mac gate remains open. See `docs/plans/11.md` for slice checkpoints.

## Credentials still needed
None up to stage 03. Later: see the table in `START-HERE.md`.

## Behind feature flags
`/showcase` and the pseudo-language: only in development, or with `CRM_SHOWCASE=on`.
`/preview`: not a flag. It is absent from the production build; only `npm run preview` and the development server have it.

The CRM itself (`/app`: customers, sales, tasks, inbox, agents, data of the business) is open in development and where `CRM_PILOT=on` stands. `CRM_SHOWCASE=on` opens it too, together with the pages for developers. `ops/pilot/compose.yaml` sets only the first.

# Where the work stands

For another Claude on another computer. `docs/STATE.json` and `docs/private/` are not on GitHub, so this file says what is needed to go on. The conductor updates it before every push. If it disagrees with the Git history, the history is right.

## Now (26 December 2026)
- On 26 December 2026 the owner ordered in writing: **start stage 10** (automation, reports, sales agents, our own subscription). **Do not start stage 10b and release nothing** without a new written command.
- Stage 07 passed its full gate at `17a0d15`, on this computer and in GitHub Actions; its release and restore were practised on this computer only.
- Stage 08 is built: products, stock, orders, discounts, a test payment, the shop inside a Telegram chat (played by tests and by `/app/orders/try`, nothing leaves the computer), import, labels, report and all pages. Code: `src/lib/shop`, `src/app/app/{products,orders}`, `src/app/pay`. Tests: `tests/integration/shop-*.test.ts`, `tests/e2e/shop.spec.ts`. One independent check was made and its findings are repaired. After a pull: `npm run db:migrate`, then `npm run db:seed:shop` for goods to try. It passed its full gate at `d976f3d`; what was not tried stands in `docs/plans/08-evidence.md`.
- Stage 09 is built: quotes, invoices with credit notes, instalments, cheques, contracts, PDF, payments through Zarinpal's sandbox, the finance assistant. Code: `src/lib/{invoices,payment,pdf}`, `src/app/app/{invoices,quotes,contracts,cheques,settings/money}`. Tests: `tests/integration/{invoices,zarinpal,finance-agent}.test.ts`, `tests/e2e/money.spec.ts`. Demo: `npm run db:seed:shop`, then `npm run db:seed:money`. Real payments (`CRM_ZARINPAL=live`) and the tax system stay off. One independent check was made and its findings are repaired. It passed its full gate at `40fb273`. After a pull: `npm run db:migrate`. Evidence: `docs/plans/09-evidence.md`.
- Stage 10 is built, was checked independently once, its findings are repaired, and it passed its full gate at `d9ccb75`: automations, reports and targets, follow-up, sales and adviser, plans, bills, credits and disputes, the owner's money pages, the public API with webhooks, the landing and the prices. Code: `src/lib/{automation,events,reports,outreach,billing,api,plans}`, `src/lib/platform/money.ts`, `src/app/(site)`, `src/app/app/{automations,reports,agents,settings/plan,settings/api}`, `src/app/admin/(work)/{money,disputes}`, `src/app/help/api`. Tests: `tests/e2e/growth.spec.ts` and the integration tests of these names. After a pull: `npm run db:migrate`; demo: `npm run db:seed:growth` after the shop and money seeds. Plan: `docs/plans/10.md`, evidence: `docs/plans/10-evidence.md`.
- What was built, measured and not tried: `docs/plans/07-evidence.md`, with the go or no-go list. The verdict is no-go: a sender of SMS, a server, a second storage, the lawyer's text and the owner's yes are missing.
- How to run the platform: `docs/RUNBOOK.md`. Limits, keys, data and logs: `docs/SECURITY-FACTS.md`. Decisions: `docs/DECISIONS.md`, last section.
- For local development after a pull: `npm ci`, `npm run db:setup` `npm run db:migrate`. For the full gate use fresh databases.
- Restore `STATE.json` and `docs/private/` from the local backup. Stages 00 to 10 passed.
- Everything that acts by itself stays locked, attachments stay locked without a scanner, and no real channel, model or payment is connected.

## Open points
- Two tests failed once each under load and passed alone and in later runs: "uses the database clock on both admin pages when the app clock is behind" (`platform-product.test.ts`) and "ends for good when the account is closed" (sign-in). Probably the clock; not proven.
- The browser test "answers a touch in time" (`tests/e2e-preview/speed.spec.ts`, limit 200 ms) fails at times on the first computer, on changing pages. Cause not proven. Compare with GitHub Actions. Never raise the limit.
- `docs/private/security-notes.md` holds the open security findings. It is only on the first computer and in the transfer package. Without it, the checker of step 4 must look again at the sign-in, recovery and `/admin` by itself.
- `/admin` answers 404 until `CRM_ADMIN`, `CRM_ADMIN_DATABASE_URL` and `CRM_ADMIN_ADDRESSES` are in `.env`; then `npm run first-owner`.
- `../aifekr-source` (read-only) is needed from stage 03 on, where `docs/GAP.md` says to port.

## Next, only after the owner's yes
1. Connect the sender of SMS that the owner chose (`docs/plans/07-evidence.md`, go or no-go list).
2. Install on the real server with `docs/RUNBOOK.md`, repeat the load test, one release, one rollback and one restore there.
3. The points in the private notes, first those of the security checklist that were not met.

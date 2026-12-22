# Stage 16: Accounting and module marketplace (end of phase 4)

Read `CLAUDE.md`, `docs/GAP.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md` and `docs/PROGRESS.md` first. Check that stage 15 is complete; if its tests fail, stop and tell me. Show a short plan, then do the work.

## Goal
Complete the ERP and open the platform to others.

## From AIFekr
Use as a source: the accounting module with double entry, assets, bank matching, Holoo and Sepidar import, and the OAuth design of AIFekr Connect. See `docs/GAP.md`.

## Build
1. Connect to the customer's existing accounting software first: interface, mapping, export file, status. Ask me which product; write from official docs.
2. Internal double-entry ledger: chart of accounts, fiscal year, automatic entries from sales, purchase, payment, stock and payroll, closing, reversal entries, trial balance, profit and loss, balance sheet.
3. Tax settings by date, bank statement import and matching.
4. Extend the public API of stage 10 to the ERP modules and to what third-party modules need.
5. Module manifest: permissions, events, tools, pages, settings, compatible version. Third-party modules run outside our server and use only the public API and embedded sandboxed pages.
6. Marketplace: developer account, submission, automatic checks, human review, versions, install with clear permissions, remove, revenue share record, emergency switch-off.
7. Two sample modules and a Persian developer guide.

## Acceptance
- Every journal entry balances; posted entries cannot be edited, enforced in the database.
- Statements match a hand-worked example that is stored as a test.
- A malicious sample module cannot get data beyond its scopes, reach another tenant or run code on our server.
- Removing a module leaves the business's data readable.

## Finish
Run `npm run verify` and `npm run e2e`. Fix every failure at its cause. Then:
1. Compare the result with each acceptance line above and mark it pass or fail, with evidence (test name or steps).
2. Compare every new screen with `docs/DESIGN.md` using screenshots at 360 and 1440 px, light and dark, and fix what does not match.
3. Update `docs/PROGRESS.md` and `docs/DECISIONS.md`, and commit.
4. Report in Persian: what works, how I can try it (address and demo login), what is missing, what I must provide.
5. Stop. Do not start the next stage.

# Stage 09: Quotes, invoices, payments, cheques and contracts

Read `CLAUDE.md`, `docs/GAP.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md` and `docs/PROGRESS.md` first. Check that stage 08 is complete; if its tests fail, stop and tell me. Show a short plan, then do the work.

## Goal
Money is correct, traceable and collected.

## From AIFekr
Use as a source: quotes, invoice ledger, partial payments, cheques, contract templates, and Zarinpal with reconciliation. The gateway for Iran is Zarinpal, as described in ARCHITECTURE section 7, including each customer's own merchant id. See `docs/GAP.md`.

## Build
1. Quote to invoice or order with versions, validity, templates, and Persian PDF with correct RTL text and embedded font.
2. Invoices with gap-free numbering per business and fiscal year; issued invoices are immutable; correct with a credit note.
3. Payment interface with verification, amount and order match, retries, refunds, and reconciliation of unclear payments. Iran: Zarinpal. Check the current address, amount unit and codes in its official documentation. Outside Iran: propose one method with reasons.
4. Payment links usable by staff and agents, with approval according to policy.
5. Instalments and cheques: number, bank, due date, status flow, bounced cheque, reminders, calendar.
6. Contracts from templates with variables, versions and PDF. Digital signature comes in stage 14.
7. Tax system (سامانه مؤدیان): interface, required fields, validation, queue, status and fake. Do not guess the official format; write the real adapter only from current official documents and after I confirm with a tax adviser. Flag off.
8. Finance agent: debt reminders, payment matching, daily summary. Permission for the accountant role.

## Acceptance
- Repeated, late, out-of-order and forged payment callbacks never create a wrong or double payment.
- Two people issuing invoices together get unique sequential numbers.
- Sum of payments, credit notes and balance always agrees (property tests).
- A customer's shop payment uses only that customer's merchant id; a missing or wrong id gives a clear message and never falls back to ours.
- Zarinpal tests cover success, cancel, timeout, closed browser, repeated callback, wrong amount and already verified; a sandbox payment is completed from start to end.
- PDF text in Persian is visually checked and attached to the report.

## Finish
Run `npm run verify` and `npm run e2e`. Fix every failure at its cause. Then:
1. Compare the result with each acceptance line above and mark it pass or fail, with evidence (test name or steps).
2. Compare every new screen with `docs/DESIGN.md` using screenshots at 360 and 1440 px, light and dark, and fix what does not match.
3. Update `docs/PROGRESS.md` and `docs/DECISIONS.md`, and commit.
4. Report in Persian: what works, how I can try it (address and demo login), what is missing, what I must provide.
5. Stop. Do not start the next stage.

# Stage 10b: Complete super admin and resellers (end of phase 2)

Read `CLAUDE.md`, `docs/RETENTION.md`, `docs/GAP.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md`, `docs/PROGRESS.md`, `docs/SUPER-ADMIN.md` and `docs/SECURITY.md` first. Check that stage 10 is complete; if its tests fail, stop and tell me. Show a short plan, then do the work.

## Goal
The platform owner controls everything from one place, and other companies can sell the product under their own brand.

## From AIFekr
Use as a source: layout ideas from the LLM and SMS admin pages. The rest is new. See `docs/GAP.md`.

## Build
1. Compare every line of SUPER-ADMIN with what exists. Build what is missing for the modules that exist now.
2. Home page: "needs attention" first, then income, new, leaving, AI margin, health.
3. Reseller data model, database role, isolation test and `/partner` panel.
4. White-label: name, logo, colours, domain with proof of ownership, sender line, emails and Telegram texts. No leak of our brand or another reseller's brand.
5. Reseller contract terms, discount levels, minimum, balance ledger, credit limit, invoice, statement and the non-payment process.
6. Move a business to another reseller or to us, with owner approval and full history.
7. Messaging centre for resellers and businesses: announcement, private conversation, files, schedule, delivery and read status, reply.
8. Platform adviser agent with the morning report. Suggestions only.
9. Business health score from clear signals, shown with its reasons.
10. A Persian operating guide for the owner: daily, weekly, monthly, and in an emergency.
11. Referral credit with fraud protection.
12. The complete «ماندگاری مشتری» section from RETENTION: health with reasons, weekly numbers, today's list, journeys, message centre and platform retention agent.

## Acceptance
- A reseller cannot see, guess or change another reseller's businesses, or read customer data without a grant, through UI, API or database role.
- Discount, minimum, balance and settlement agree with the ledger after upgrade, refund, cancellation and transfer.
- A business whose reseller did not pay can still export its data.
- A message chosen for one region or level reaches exactly that group, once.
- The adviser's numbers equal an independent query, and it has no tool that changes anything.
- Every sensitive action in SUPER-ADMIN asks for re-authentication and leaves an audit entry.
- Self-referral and unpaid sign-ups give no credit.
- The weekly message limit holds when several journeys fire together; opt-out and quiet hours are checked at sending time.
- Renewal and churn numbers match a hand-worked example stored as a test.
- A journey stops at once when its goal is reached or the person answers.
- The retention agent has no tool to send, discount or change a plan without approval.

## Finish
Run `npm run verify` and `npm run e2e`. Fix every failure at its cause. Then:
1. Compare the result with each acceptance line above and mark it pass or fail, with evidence (test name or steps).
2. Compare every new screen with `docs/DESIGN.md` using screenshots at 360 and 1440 px, light and dark, and fix what does not match.
3. Update `docs/PROGRESS.md` and `docs/DECISIONS.md`, and commit.
4. Report in Persian: what works, how I can try it (address and demo login), what is missing, what I must provide.
5. Stop. Do not start the next stage.

# Stage 17: Final audit and launch

Read `CLAUDE.md`, `docs/GAP.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md`, `docs/PROGRESS.md` and `docs/SUPER-ADMIN.md`, `docs/SECURITY.md` first. Check that stage 16 is complete; if its tests fail, stop and tell me. Show a short plan, then do the work.

## Goal
Ready for the public. No new features.

## Build
1. Test every line of `docs/SPEC.md` and produce a table: requirement, evidence, status. Fix the gaps or list them honestly.
2. Independent review as if you did not write the code: security, isolation, agents, money, privacy. Fix all critical and high findings.
3. Load test with realistic growth, slow-query review, failure tests for database, Redis, model and channel outages.
4. Accessibility and Persian language review of every screen on a phone.
5. Separate deployments for the two regions with separate databases, keys and providers. Verify the AI region rule in the deployed environment.
6. Monitoring, on-call guide, incident guide, backups with regular restore, zero-downtime migration and rollback, tested.
7. Demo business for each of the six packs with clearly invented data, resettable.
8. Launch checklist for me with what needs a lawyer, tax adviser, payment company or security company.
9. Go through `docs/SUPER-ADMIN.md` and `docs/SECURITY.md` line by line as well. Prepare scope and test accounts for an independent penetration test; do not claim it was done.

## Acceptance
- crm.aifekr.com and aifekr.com share nothing: tested with cookies, keys, database access and one of them switched off.
- No open critical or high finding.
- Rollback and restore were performed, with the time recorded.
- The report separates what was tested with real providers from what was tested only with fakes.
- Nothing was published, bought or sent to real people without my approval.
- Restore, key rotation, provider failure, lost admin device and leaked key were each practised.

## Finish
Run `npm run verify` and `npm run e2e`. Fix every failure at its cause. Then:
1. Compare the result with each acceptance line above and mark it pass or fail, with evidence (test name or steps).
2. Compare every new screen with `docs/DESIGN.md` using screenshots at 360 and 1440 px, light and dark, and fix what does not match.
3. Update `docs/PROGRESS.md` and `docs/DECISIONS.md`, and commit.
4. Report in Persian: what works, how I can try it (address and demo login), what is missing, what I must provide.
5. Stop. Do not start the next stage.

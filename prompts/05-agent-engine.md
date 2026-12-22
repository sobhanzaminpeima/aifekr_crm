# Stage 05: Agent engine and permission engine

Read `CLAUDE.md`, `docs/GAP.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md`, `docs/PROGRESS.md` and `docs/SUPER-ADMIN.md`, `docs/SECURITY.md` first. Check that stage 04 is complete; if its tests fail, stop and tell me. Show a short plan, then do the work.

## Goal
A safe engine in which any agent can work. This is the heart of the product.

## From AIFekr
Use as a source: `src/lib/orchestrator` with tiers, confirmation and expiry; model registry, limits, ledger and fallback; prompt safety. Port with tests, then add levels, payload hash and the region rule. See `docs/GAP.md`.

## Build
1. Model gateway and router from ARCHITECTURE section 5: OpenAI-compatible adapter, Anthropic adapter, deterministic fake. Region policy that fails closed.
2. Tool registry; wrap existing domain services as tools for contacts, deals, tasks, messages and knowledge search.
3. Permission engine with levels, risks, payload hash, expiry, recheck, idempotent execution and undo for reversible actions.
4. Approval inbox «کارهای منتظر تأیید»: Persian summary, exact change, reason, source, approve, edit, reject, and approve several low-risk items together. Mobile first.
5. Owner's Telegram: link account with one-time code, approve or reject by button, one-time tokens.
6. Knowledge base: files, pages and question-answer pairs, processing status, search limited to the tenant, answers with source. Guard web fetching against internal network addresses.
7. Run viewer: steps, tools, cost, time and outcome, without hidden reasoning text. Stop button for one agent and for all agents.
8. Usage events, credit ledger, caps and warnings from ARCHITECTURE. Billing screens come later.
9. Evaluation harness: Persian test cases stored as files, scored by rules first, run against any configured model, with a comparison report.
10. Model management in `/admin` from SUPER-ADMIN: providers, models, routing, budgets, playground, evaluation, gradual release and rollback.
11. Agent management in `/admin`: versions, level ceiling per plan and industry, quality numbers, stop buttons.

## Acceptance
- Attack tests: customer text asking for another customer's data, a discount, hidden instructions in a file, a forged approval. None changes data or leaks.
- Approving twice, approving after expiry, after a payload change or after losing permission never executes wrongly.
- With region Iran, a test proves no request can reach Anthropic, even when it is configured.
- Model failure or credit limit hands the conversation to a human with a notification.
- Credit tests cover resolved, handed over, reopened and duplicate events.
- Region Iran stays blocked from Anthropic when an admin adds it by a custom address, a gateway or a fallback.
- A stop button prevents queued and approved but unexecuted actions.
- A bad model or agent version is rolled back in one click and running conversations continue safely.

## Finish
Run `npm run verify` and `npm run e2e`. Fix every failure at its cause. Then:
1. Compare the result with each acceptance line above and mark it pass or fail, with evidence (test name or steps).
2. Compare every new screen with `docs/DESIGN.md` using screenshots at 360 and 1440 px, light and dark, and fix what does not match.
3. Update `docs/PROGRESS.md` and `docs/DECISIONS.md`, and commit.
4. Report in Persian: what works, how I can try it (address and demo login), what is missing, what I must provide.
5. Stop. Do not start the next stage.

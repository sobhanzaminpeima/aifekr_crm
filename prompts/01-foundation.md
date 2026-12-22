# Stage 01: Foundation

Read `CLAUDE.md`, `docs/GAP.md`, `docs/PORTING.md`, `docs/ARCHITECTURE.md`, `docs/SECURITY.md` and `docs/PROGRESS.md` first. Check that stage 00 is complete. Show a short plan, then do the work.

## Goal
A running, tested skeleton that every later stage can rely on.

## Build
1. Check Node, npm, Docker and Git. If one is missing, give me exact install steps for my operating system and wait.
2. Create the Next.js project and worker from ARCHITECTURE sections 1 and 2 in this folder, keeping the existing documents, with strict TypeScript, lint, format, Git hooks and a CI workflow that runs `npm run verify`.
3. Docker Compose for PostgreSQL, Redis and MinIO with health checks. `.env.example` with a comment for every variable; validate the environment at startup.
4. Database layer with Prisma: three roles, migration runner, `withTenant()`, UUIDv7, `npm run verify` and `npm run e2e` scripts, append-only `audit_log`, transactional outbox, idempotency keys. Create the business tables only in the stage that needs them.
5. A reusable tenant-isolation test that finds every table with `businessId` automatically and fails if RLS is not enabled and forced, or if another tenant's rows can be read, inserted, updated or deleted.
6. i18n package: Jalali dates, Persian digits, text normalisation, money from integer rials to toman, each with edge-case tests (leap year, negative, zero, very large numbers).
7. UI base, technical only (the look comes in stage 01b): RTL app shell for desktop and mobile, light and dark, Vazirmatn served locally, form, table, drawer, dialog, toast, empty, loading and error components, and a page that shows them all.
8. Worker with a sample job, retry, backoff and dead-letter queue. Health endpoints. Structured logs that mask personal data.
9. CI scans for dependencies, secrets and containers. Encryption helper for secrets with key rotation. Separate queues as in SECURITY section 6.
10. Jalali date picker and range picker, typed input included, week from Saturday, editable holiday table, Gregorian option. No runtime request to an outside CDN, font or analytics service. A pseudo-language check that proves no text or direction is hard-coded.
11. Copy the design tokens, fonts and foundation components from the source once, with their tests and font licences.
12. Host-only cookies, own keys, and environment names that cannot be confused with those of AIFekr. A startup check refuses a database address or key marked as belonging to AIFekr.

## Acceptance
- A clean clone runs with the documented commands in README.
- The isolation test passes, and fails when RLS is removed from a test table. Prove both.
- A query without tenant context returns no rows; tenant context does not leak between pooled connections.
- The shell has no horizontal scroll at 360 px and works by keyboard.
- Rotating the master key keeps old secrets readable and new ones use the new key.
- With all outside addresses blocked, the interface loads completely.

## Finish
Run `npm run verify` and `npm run e2e`. Fix every failure at its cause. Then:
1. Compare the result with each acceptance line above and mark it pass or fail, with evidence (test name or steps).
2. Update `docs/PROGRESS.md` and `docs/DECISIONS.md`, and commit.
3. Report in Persian: what works, how I can try it (address and demo login), what is missing, what I must provide.
4. Stop. Do not start the next stage.

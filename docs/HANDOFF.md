# Where the work stands

For another Claude on another computer. `docs/STATE.json` and `docs/private/` are not on GitHub, so this file says what is needed to go on. The conductor updates it before every push. If it disagrees with the Git history, the history is right.

## Now (25 December 2026)
- Command in force: go on by yourself **until the end of stage 07**, then stop (owner).
- Stages 00 and 01 passed. The owner approved the look. Full 01b gate passed on macOS at 09bd908 (1,078 unit, 516 integration, 104 production and 257 preview browser tests).
- Stage 02 full gate passed on macOS at 4b2dfe7. See docs/plans/02-evidence.md. 1,078 unit, 517 integration, 104 production Chromium and 257 preview checks passed. The idle session regression and the exact role inventory are included. An independent checker has not reviewed these changes.
- Stage 03 batch 0 in progress. Contact and identity storage, scoped domain services, audit and staff handover passed npm run verify. The first pages at /app/customers are under the development switch. The create, search, edit, archive and restore flow passed Chromium at 360 and 1440 in both themes. See the latest slice below. Other tables, quotas, imports and the remainder of docs/plans/03.md are still open. Read-only source is needed beside the checkout. Use a fresh local seed for full gate runs. Keep the normal SMS and rate limits.
- Recreate ignored STATE.json if missing with base c8e2dc2d8e5156fc1c7946aa8ad470088b319078, stages 00, 01, 01b and 02 passed, stage 03 running, step build.
- Support shows branch and staff counts only. Apply allow_support to eligible customer rows with explicit grants and audit in 03.

## Open points
- The browser test "answers a touch in time" (`tests/e2e-preview/speed.spec.ts`, limit 200 ms) fails at times on the first computer, on changing pages. Cause not proven. Compare with GitHub Actions. Never raise the limit.
- `docs/private/security-notes.md` holds the open security findings. It is only on the first computer and in the transfer package. Without it, the checker of step 4 must look again at the sign-in, recovery and `/admin` by itself.
- `/admin` answers 404 until `CRM_ADMIN`, `CRM_ADMIN_DATABASE_URL` and `CRM_ADMIN_ADDRESSES` are in `.env`; then `npm run first-owner`.
- `../aifekr-source` (read-only) is needed from stage 03 on, where `docs/GAP.md` says to port.

## Current slice
Queued import services passed typecheck, 200 unit checks and 67 integration checks. The 10,000-row case saved 9,997, skipped two duplicates, rejected one, produced a CSV of two errors, retried and undid the batch. Apply the import_customers migration and npm ci.

Next work is import screens, mappings, authenticated downloads and browser checks. Stage 03 is still running.

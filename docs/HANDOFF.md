# Where the work stands

For another Claude on another computer. `docs/STATE.json` and `docs/private/` are not on GitHub, so this file says what is needed to go on. The conductor updates it before every push. If it disagrees with the Git history, the history is right.

## Now (25 December 2026)
- Command in force: go on by yourself **until the end of stage 07**, then stop (owner).
- Stages 00 and 01 passed. The owner approved the look. Full 01b gate passed on macOS at 09bd908 (1,078 unit, 516 integration, 104 production and 257 preview browser tests).
- Stage 02 full gate passed on macOS at 4b2dfe7. See docs/plans/02-evidence.md. 1,078 unit, 517 integration, 104 production Chromium and 257 preview checks passed. The idle session regression and the exact role inventory are included. An independent checker has not reviewed these changes.
- Stage 03 passed on macOS at b2edceb. See docs/plans/03-evidence.md. Run npm ci and db:migrate for local development. Use fresh local databases for the full gate.
- Restore STATE.json and private notes from the local backup. Stages through 03 passed. Stage 04 is next.
- Support remains restricted. Private downloads stay locked without a clean scan.

## Open points
- The browser test "answers a touch in time" (`tests/e2e-preview/speed.spec.ts`, limit 200 ms) fails at times on the first computer, on changing pages. Cause not proven. Compare with GitHub Actions. Never raise the limit.
- `docs/private/security-notes.md` holds the open security findings. It is only on the first computer and in the transfer package. Without it, the checker of step 4 must look again at the sign-in, recovery and `/admin` by itself.
- `/admin` answers 404 until `CRM_ADMIN`, `CRM_ADMIN_DATABASE_URL` and `CRM_ADMIN_ADDRESSES` are in `.env`; then `npm run first-owner`.
- `../aifekr-source` (read-only) is needed from stage 03 on, where `docs/GAP.md` says to port.

## Current slice
Authenticated Telegram private updates, delivery through an injected local transport and scoped customer suggestions passed six channel unit and six inbox integration checks. Same names do not link customers. No real Telegram call.

Next work is SMS delivery lanes, platform controls and remaining channel setup. Stage 04 is still running.

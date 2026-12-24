# Where the work stands

For another Claude on another computer. `docs/STATE.json` and `docs/private/` are not on GitHub, so this file says what is needed to go on. The conductor updates it before every push. If it disagrees with the Git history, the history is right.

## Now (24 December 2026)
- Command in force: go on by yourself **until the end of stage 07**, then stop (owner).
- Stages 00, 01 and 01b are passed. The owner has approved the look.
- **Stage 02 is running.** Plan: `docs/plans/02.md`, table "Batches after part A".

| Step of stage 02 | State |
| --- | --- |
| Part A, steps 1 and 2: roles, sign-in, businesses, plans, staff, account security | built, checked, repaired |
| Step 3: database and guard of `/admin` | built, tests passed |
| Step 4: pages of `/admin`, builders d, e and f by `docs/plans/02-step4.md` | built; unit, integration and build passed; the new browser tests have never run |
| Checker of steps 3 and 4, then repairs | open |
| Step 5: demo data, attack tests, pictures, acceptance list | open |
| Gate, closing, tag `crm-stage-02` | open |

## Known gaps of step 4, for the repairs
- Closing a business sends the alert `business_suspended`; it needs its own kind `business_closed` in `alert_owners()` and in the texts.
- Health shows no waiting outbox events: `crm_platform` needs a narrow function that counts them.
- The list of businesses filters by state and plan only; region and state of the subscription are missing in `platform_businesses()`.
- Support visits show only numbers of branches and staff; rows need `allow_support()` and a narrow way to the names.
- Browser tests of `/admin`: `tests/e2e/{admin-people,admin-business,support-access}.spec.ts`.

## State file to rebuild
`docs/STATE.json` in the format of `docs/MASTER.md` section 2: `base` is `c8e2dc2d8e5156fc1c7946aa8ad470088b319078`, `stage` is `02`, `step` is `build`; 00, 01 and 01b are `passed`, 02 is `running`.

## Open points
- The browser test "answers a touch in time" (`tests/e2e-preview/speed.spec.ts`, limit 200 ms) fails at times on the first computer, on changing pages. Cause not proven. Compare with GitHub Actions. Never raise the limit.
- `docs/private/security-notes.md` holds the open security findings. It is only on the first computer and in the transfer package. Without it, the checker of step 4 must look again at the sign-in, recovery and `/admin` by itself.
- `/admin` answers 404 until `CRM_ADMIN`, `CRM_ADMIN_DATABASE_URL` and `CRM_ADMIN_ADDRESSES` are in `.env`; then `npm run first-owner`.
- `../aifekr-source` (read-only) is needed from stage 03 on, where `docs/GAP.md` says to port.

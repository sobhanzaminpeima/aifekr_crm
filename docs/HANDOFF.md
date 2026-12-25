# Where the work stands

For another Claude on another computer. `docs/STATE.json` and `docs/private/` are not on GitHub, so this file says what is needed to go on. The conductor updates it before every push. If it disagrees with the Git history, the history is right.

## Now (25 December 2026)
- Command in force: go on by yourself **until the end of stage 07**, then stop (owner).
- Stages 00 and 01 passed. The owner approved the look. Full 01b gate passed on macOS at 09bd908 (1,078 unit, 516 integration, 104 production and 257 preview browser tests).
- **Stage 02 is running.** Plan: `docs/plans/02.md`, table "Batches after part A".

| Step of stage 02 | State |
| --- | --- |
| Part A, steps 1 and 2: roles, sign-in, businesses, plans, staff, account security | built, checked, repaired |
| Step 3: database and guard of `/admin` | built, tests passed |
| Step 4: pages of `/admin`, builders d, e and f by `docs/plans/02-step4.md` | built, checked independently, all findings repaired; unit, integration, build and all 104 browser tests passed |
| Review of steps 3 and 4 | support idle timeout repaired, 76 related checks passed, independent review outstanding |
| Step 5: demo data, attack tests, pictures, acceptance list | see docs/plans/02-evidence.md, 204 local screenshots |
| Gate, closing, tag `crm-stage-02` | open |

## Local verification on 25 December
- The first stage 02 gate found the additional lastSeenAt column in the exact grant inventory. Recorded that single column, reran roles and support (38 passed) and checked rollback and reapplication on the local test database. A replaced transition also aborted one preview capture. Both phone and desktop captures passed three times each after waiting for the current animations. A fresh stage 02 gate is required.
- 1,078 unit tests passed. One of 516 integration tests mistook part of UUIDv7 for the test token. All 12 audit-search tests passed with an unambiguous marker and an extra exact redaction check. Cleared a leftover test server on 3110. Follow-up gate passed.
- A new regression reproduced an empty outbox claim with the app clock ahead. PostgreSQL now supplies the first due time. Both outbox suites passed (21 tests). CI 51695900852 passed all 104 production tests but measured 0.100525 layout shift on approval. Kept the percentage together across font changes. On macOS the three keyboard drafts, approval structure and approval speed passed (shift 0.002). Apply the nonbreaking space only at render time to preserve normalised translations. 72 message and platform checks and five preview checks passed after this correction. Use normal environment loading (do not export the local SMS setting into unit tests).
- Three keyboard draft tests and 51 production browser tests passed after fixing the Mac shortcut and checking the cursor, calendar focus, emergency form and popup opacity before proceeding. The full 01b recheck needs a clean local seed because repeated runs exhausted the shared demo phone quota. The 200 ms threshold and all acceptance checks remain in place.
- Four integration checks failed when PostgreSQL ran ahead of the app clock. New branches and the two admin price views now use the database clock. Added two tests with the app clock one minute behind.
- `npm run verify` passed (1,078 unit tests, 515 integration tests, build). All six browser tests in `business.spec.ts` and `admin-business.spec.ts` passed. The joint check of steps 3 and 4 is still next. No stage gate was run for this fix.

## Known gaps of step 4
- Support visits show only numbers of branches and staff; rows need `allow_support()` and a narrow way to the names (stage 03 opens its tables the same way).

## State file to rebuild
`docs/STATE.json` in the format of `docs/MASTER.md` section 2: `base` is `c8e2dc2d8e5156fc1c7946aa8ad470088b319078`, `stage` is `02`, `step` is `build`; 00, 01 and 01b are `passed`, 02 is `running`.

## Open points
- The browser test "answers a touch in time" (`tests/e2e-preview/speed.spec.ts`, limit 200 ms) fails at times on the first computer, on changing pages. Cause not proven. Compare with GitHub Actions. Never raise the limit.
- `docs/private/security-notes.md` holds the open security findings. It is only on the first computer and in the transfer package. Without it, the checker of step 4 must look again at the sign-in, recovery and `/admin` by itself.
- `/admin` answers 404 until `CRM_ADMIN`, `CRM_ADMIN_DATABASE_URL` and `CRM_ADMIN_ADDRESSES` are in `.env`; then `npm run first-owner`.
- `../aifekr-source` (read-only) is needed from stage 03 on, where `docs/GAP.md` says to port.

# Stage 00: New project and porting map (no product code)

Read `CLAUDE.md`, `docs/PORTING.md`, `docs/SPEC.md` and `docs/ARCHITECTURE.md` first.

## Goal
A clean, separate project, and a clear decision for every feature: port, rewrite or new.

## Do
1. Confirm that this folder is NOT the AIFekr project. If you see AIFekr's code here, stop and tell me to use a new folder.
2. This folder should be a clone of https://github.com/sobhanzaminpeima/aifekr_crm.git, which already holds these documents. Work on `develop`. If it is only an unpacked folder, connect it to that repository without overwriting anything there. Push only with `node tools/push.mjs` at the end of the stage.
3. Put a read-only copy of AIFekr at `../aifekr-source`: clone it if it is reachable, otherwise ask me to copy the folder there without `.env` files, databases and uploads. Check that none of these are inside.
4. Correct docs/PORTING.md against the source.
5. Write `docs/GAP.md`: one row per item of SPEC, SUPER-ADMIN, SECURITY and DESIGN, with the decision (port, rewrite, new), source file if any, size (small, medium, large), risk, and the stage that builds it.
6. Read each later prompt and add its notes to GAP.md.

## Acceptance
- Nothing changed in `../aifekr-source` or in the AIFekr project.
- Every item of the specification appears in GAP.md exactly once, with a stage.
- No secret, database or customer file was copied.

## Finish
Update `docs/PROGRESS.md`, commit, and report in Persian: what we can port, what is new, the biggest risks. Stop.

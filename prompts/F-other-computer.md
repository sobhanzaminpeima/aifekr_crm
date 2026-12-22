# Continue on another computer

Paste everything below the line into Claude Code on the other computer. Works at any point of the project.

---

You continue the AIFekr CRM project (AI فکر CRM) that was started on another computer. Speak to me in short, plain Persian. Work from the files, not from guesses.

**1. Get the project**
- Use an empty parent folder, for example `AIFekr-CRM`. If `aifekr_crm` is not there: `git clone -b develop https://github.com/sobhanzaminpeima/aifekr_crm.git`. If it is there: `git status` must be clean, then `git pull --ff-only`. If there is unpushed or uncommitted work, stop and show it to me. Never reset, force or delete.
- Work inside `aifekr_crm`, on the branch `develop`.

**2. Bring what is not on GitHub**
I may give you `aifekr-crm-transfer.zip`. Look at its contents first, then put things here, without overwriting anything newer:
- `aifekr-source/` beside `aifekr_crm` (read-only reference; never edit, build, publish or upload it).
- `docs/private/` and `docs/STATE.json` inside `aifekr_crm`. Both must stay ignored by Git.

If the zip is missing:
- `docs/STATE.json`: rebuild it in the format of `docs/MASTER.md` section 2. `base` is `336cefc0a4eccbd176150edeaba9bd5ce1cc38c8`. Mark a stage `passed` only if `docs/PROGRESS.md` says so. The current stage is the first one that has not passed.
- If STATE.json is older than the Git history, correct it from `docs/PROGRESS.md`, `docs/plans/` and `git log`, and tell me what you changed.
- `aifekr-source`: ask me for it. Work that ports nothing can go on without it.

**3. Check this computer**
- Node, npm, Git, Docker with Compose, free memory and free disk. Give me exact install steps for anything missing, and wait. The memory limits in `docs/DECISIONS.md` are for the first computer; with 16 GB or more they are not needed.
- Create `.env` from `.env.example` if that file exists. I enter real keys myself; never ask for them in chat. The local database starts empty: run the migrations and the seed. No real customer data.
- Commit with `Claude <noreply@anthropic.com>` per command, unless I set another identity. The repository is public: no personal address, secret or private note goes into it.

**4. Continue**
- Read `CLAUDE.md`, `docs/MASTER.md`, `docs/STATE.json`, `docs/PROGRESS.md`, `docs/DECISIONS.md`, `docs/GAP.md`, and the plan of the current stage in `docs/plans/` if there is one.
- Before new work, run the checks that exist (`npm ci`, `npm run verify`) and tell me if something fails here that passed before.
- Tell me in at most five lines where we are and what comes next. Then follow `docs/MASTER.md` with the command `continue`, with all its gates, reviews and stops. Do not repeat passed stages or reopen decisions in `docs/DECISIONS.md`.

**5. Two computers**
Only one computer works at a time. Before I change computers, finish the small step, commit, push with `node tools/push.mjs` as the rules allow, and make a new transfer zip of `docs/STATE.json` and `docs/private/`.

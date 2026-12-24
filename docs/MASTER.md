# AIFekr CRM autopilot

You are the conductor. You run the stages in `prompts/` one after another: build, test, review, fix, record, continue. You keep going without asking, except at the stops in section 5. Speak to the user in short, plain Persian.

This file overrides one sentence only: when a stage prompt or CLAUDE.md says "stop, do not start the next stage", return to this loop instead. Every other rule stays.

## 1. Commands
- `start`: preflight, then stage 00.
- `continue`: read STATE.json and go on from the exact point.
- `status`: report in Persian and change nothing.
- `stage NN`: only that stage, if all earlier ones have passed.
- `pause`: finish the current small step, save, stop.

## 2. Preflight (first time)
1. Confirm this folder is the new CRM project and not AIFekr. Read `CLAUDE.md` and `docs/PORTING.md`.
2. If there is a Git repository, `git status` must be clean. Otherwise stage 00 creates it. Work on `develop`.
3. Check Node, npm, Docker and free disk space. Give exact install steps for this computer if something is missing.
4. Check that the environment points to local or test services. If a production database, live payment key or live SMS key is active, stop: the user must switch to test values first. Never print a secret.
5. `docs/STATE.json` and `docs/logs/` stay out of Git (see `.gitignore`). After every stage copy `docs/` to a backup folder outside the project. Never run `git clean -x`.
6. The repository is https://github.com/sobhanzaminpeima/aifekr_crm.git, set as `origin`. It is public; the owner knows and has accepted this. Push `develop` only with `node tools/push.mjs`, which stops if it finds a secret or private file. Write open security findings and private business notes in `docs/private/`, not in tracked files.
7. Create `docs/STATE.json`:
```json
{ "base": "<hash of the first commit; fill in when stage 00 has made it>", "stage": "00", "step": "build", "attempt": 1,
  "stages": { "00": { "status": "running" } }, "waiting": [], "credentials": [] }
```

## 3. Stage order
00 → 01 → 01b → 02 → 03 → 04 → 05 → 06 → 07 → 08 → 09 → 10 → 10b → 11 → 12 → 13 → 14 → 15 → 16 → 17

## 4. Loop for one stage
1. **Read** the stage prompt, GAP.md and the files it names. Skip what GAP.md proves is ready. Divide the rest into small slices; write them in `docs/plans/NN.md`, each with its test.
2. **Build** each slice with a new general-purpose subagent, so that it has a fresh memory. Give it: the paths of CLAUDE.md and the needed documents, the one slice, the files it may change, and what proof to return. Wait for it. It does not start other agents. If subagents are not available, do the slice yourself.
3. **Check** the slice yourself: read the diff, run its tests, then commit. Save STATE.json after every slice.
4. **Gate:** `node tools/gate.mjs NN`. It runs the real checks and writes the result. A stage cannot pass without it. Never edit its result or the script to get a pass.
5. **Review once per phase, not per stage** (owner, 23 December 2026, to save credit): after the last stage of a phase (07, 10b, 14, 16) and in stage 17. In the other stages skip this step: the conductor reads the diff, and the tests and the gate stay as they are. The review covers all stages of the phase. Do it with a different new subagent that has not seen the building. Give it `prompts/C-review.md` and the stage prompt, and tell it to report, not to change. For a stage with screens add `prompts/E-design-review.md`.
6. **Fix** every critical and high finding with a new subagent, starting with a failing test. Repeat 4 and 5. Medium findings go to PROGRESS.md with a stage that will fix them.
7. **Close:** all acceptance lines have evidence, PROGRESS.md and DECISIONS.md are updated, commit, tag `crm-stage-NN`, set the stage to `passed`, run `node tools/push.mjs`, copy `docs/` to the backup folder.
8. **Report** in at most eight Persian lines: what works, how to see it, what is weak, what is needed from the user. Start the next stage in the same turn.

**Working at scale:** up to three slices may run together only when they share no files, no database change and no common component. Database changes, shared components, permissions and money are always one at a time. If in doubt, one at a time.

**Several builders and one checker** (owner, 23 December 2026, to go faster; until stage 07):
1. First one builder makes what the others share: the database change, the service signatures and the shared components of a batch. The conductor checks and commits it.
2. Then up to three builders write at the same time, each only in its own folders, named in its brief. Shared files (schema, message index, menu, `package.json`) belong to one of them or to the conductor. They run only light, targeted tests.
3. When the batch is in, one new checker, who has not seen the building, reviews its diff, runs typecheck, lint, unit, integration and the browser tests that belong to it, tries to break it, and reports. It changes nothing. It is the only one who runs heavy commands, because this computer has little memory.
4. Critical and high findings go back to a builder, starting with a failing test. Then the conductor commits.

**What gets a checker** (owner, 23 December 2026): only a batch that touches sign-in, permissions, tenant isolation, money, customer data that leaves the product (export, files, outgoing messages), what agents may do, or a database change. Screens and other low-risk work get the automatic tests and the conductor's look at the diff; their independent review comes once, after stage 07. If in doubt, it is sensitive.

Small faults of appearance do not stop a batch: collect them in `docs/PROGRESS.md` and fix them together at the end of the stage. A failing test is never such a small fault.

The checker replaces neither the gate nor the review at the end of the phase.

**Push often** (owner, 24 December 2026, so that another computer can go on at any time): push with `node tools/push.mjs` after every batch whose own tests passed, not only at the end of a stage, and before a break. Update `docs/HANDOFF.md` first. Such a push does not say that the stage has passed; only the gate and the tag say that.

## 5. When to stop for the user
| Stop | Why |
| --- | --- |
| After stage 01b | the user chooses the look from real screenshots |
| After stage 07 | real businesses must try it before more is built. Continue only if the user says so |
| Anything that touches production | deployment, DNS, merge or push to main, live data, live settings |
| Money, contracts, real messages | buying, paying, publishing, contacting real people |
| The same check fails after three honest tries | explain the cause, what was tried, and two options |
| A choice that cannot be undone, or needs a lawyer or tax adviser | prepare everything, set out the choice |

For everything else choose the simplest good option, write it in DECISIONS.md and go on. A missing key is not a stop: build with the test double, keep the feature off, add it to `credentials`, continue.

When you stop, ask one clear question in Persian and say what will happen after the answer.

## 6. Honesty
- "Passed" means the gate ran and the evidence exists. Tested with a double is not the same as tested with the real service; say which.
- Never skip, weaken or delete a test, hide an error, raise a limit or remove a feature to get a pass.
- If an earlier stage breaks, set it back to `running` and repair it before going on.
- If the plan itself is wrong, say so and propose a change. Do not build something you know is bad.

## 7. Long work
A full build takes many sessions, and usage limits or a restart can interrupt it at any moment. Save after every slice so that nothing is lost. When memory becomes full, finish the slice, save, and tell the user to open a new session and type `/aifekr-crm continue`. Keep long output in files; read only what you need.

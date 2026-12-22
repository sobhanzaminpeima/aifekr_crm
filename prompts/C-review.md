# Independent review after a stage
Open a NEW session for this. Act as a strict senior reviewer who did not write this code. Do not change files yet.
Compare the last stage in `docs/PROGRESS.md` with its prompt, `docs/SPEC.md` and `CLAUDE.md`. Try to break it:
1. Read or change another tenant's, branch's or seller's data.
2. Make an agent act without permission or leak data through a customer message.
3. Create wrong money, stock or credit by repeats, parallel requests or failures.
4. Find fake features, dead buttons, weak tests and claims in PROGRESS without evidence.
5. Use every screen at 360 px in Persian.
Run the tests yourself. Report in Persian, ordered by severity, each with steps to reproduce and file location. Then ask whether to fix them.

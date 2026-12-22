# Stage 03: CRM core

Read `CLAUDE.md`, `docs/GAP.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md` and `docs/PROGRESS.md` first. Check that stage 02 is complete; if its tests fail, stop and tell me. Show a short plan, then do the work.

## Goal
A business can run its customers, sales and tasks without agents.

## From AIFekr
Use as a source: contact and deal rules, industry fields and import batches. The data model is new. See `docs/GAP.md`.

## Build
1. Customer 360: contacts, companies, several phones and channel identities, tags, owner, files, notes and one timeline.
2. Duplicate detection by normalised phone and email; merge with preview and undo.
3. Pipelines: several per business, Kanban with drag and keyboard alternative, stages, value, expected date, loss reason, history.
4. Tasks and calendar: assignee, Jalali due date, reminders, repeat, links to customer and deal.
5. Custom fields and custom objects without code: text, number, money, date, choice, relation, file. Validation, search, filters and saved views.
6. Import from Excel and CSV: map columns, preview, row errors, duplicates policy, background job, undo of a whole import. Export with permission, audit and protection against spreadsheet formulas.
7. Search over names and phones that handles Persian and Arabic letters, half-spaces and all digit forms.
8. First dashboard: today's tasks, open deals, new customers. Add contacts, deals and tasks to the staff transfer step.
9. Import also reads phone contacts (vCard) and saved column mappings, and detects Persian and Arabic digits, Jalali and Gregorian dates and mixed phone formats. Unclear dates are asked, not guessed.
10. Mentions, watchers and handover summary.

## Acceptance
- Import a 10,000-row test file with bad rows: good rows are saved, errors are downloadable, undo restores the previous state.
- Merge keeps all history and undo works.
- Two people editing one record do not silently overwrite each other.
- Performance bar from ARCHITECTURE section 8 is measured and recorded.
- Messy sample files (merged cells, title rows, mixed dates, duplicate phones) import correctly or show a clear reason per row.

## Finish
Run `npm run verify` and `npm run e2e`. Fix every failure at its cause. Then:
1. Compare the result with each acceptance line above and mark it pass or fail, with evidence (test name or steps).
2. Compare every new screen with `docs/DESIGN.md` using screenshots at 360 and 1440 px, light and dark, and fix what does not match.
3. Update `docs/PROGRESS.md` and `docs/DECISIONS.md`, and commit.
4. Report in Persian: what works, how I can try it (address and demo login), what is missing, what I must provide.
5. Stop. Do not start the next stage.

# Stage 13: Specific features of the six packs

Read `CLAUDE.md`, `docs/GAP.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md` and `docs/PROGRESS.md` first. Check that stage 12 is complete; if its tests fail, stop and tell me. Show a short plan, then do the work.

## Goal
Each industry gets the feature it cannot work without.

## From AIFekr
Use as a source: the real-estate module, the most complete one. Port what fits the match-and-renew pack. See `docs/GAP.md`.

## Build
1. Online sales: Instagram-style catalogue flow, order from a post code, returns.
2. Company sales: inquiry, multi-item quote, price lists, sales representative, serial number and warranty.
3. Booking: services, staff and resource calendars, online booking, deposit, reminders, waiting list; dispatch for repairs; classes, sessions, enrolment, tuition instalments and attendance for schools.
4. Case: types, stages, document checklist, secure customer upload, deadlines with several warnings, access per case.
5. Project and contract: stages, progress billing (صورت‌وضعیت), retention amount, change orders, subcontractors.
6. Match and renew: property and policy records, matching with reasons, visits, commission split, renewal calendar.
7. Clinic and lawyer protection: restricted fields, view log, shorter sessions, no advice by agents, AI access to restricted fields off by default.
8. Upgrade templates and evaluation cases for all 17 industries.

## Acceptance
- Two people cannot book the same slot, including across time-zone changes.
- A deadline warning is sent even after a worker restart, and only once.
- Access to a restricted case is denied to other staff and to agents, and attempts are logged.
- One realistic end-to-end story passes for each of the 17 industries.

## Finish
Run `npm run verify` and `npm run e2e`. Fix every failure at its cause. Then:
1. Compare the result with each acceptance line above and mark it pass or fail, with evidence (test name or steps).
2. Compare every new screen with `docs/DESIGN.md` using screenshots at 360 and 1440 px, light and dark, and fix what does not match.
3. Update `docs/PROGRESS.md` and `docs/DECISIONS.md`, and commit.
4. Report in Persian: what works, how I can try it (address and demo login), what is missing, what I must provide.
5. Stop. Do not start the next stage.

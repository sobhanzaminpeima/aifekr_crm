# Stage 02: Accounts, roles, staff and super admin

Read `CLAUDE.md`, `docs/GAP.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md`, `docs/PROGRESS.md` and `docs/SUPER-ADMIN.md`, `docs/SECURITY.md` first. Check that stage 01b is complete; if its tests fail, stop and tell me. Show a short plan, then do the work.

## Goal
The access levels for super admin, owner, staff and buyer work and are enforced on the server.

## From AIFekr
Use as a source: the permission idea in `src/lib/organization/context.ts` and password upgrade tests. Accounts, roles and admin are new here. "Sign in with AIFekr" stays off. See `docs/GAP.md`.

## Build
1. Phone OTP login: normalised numbers, hashed codes, expiry, attempt and rate limits, no hint whether a number exists. SMS provider behind an adapter; the development fake shows the code in the local log only.
2. Create a business: name, region, industry, first branch. Switch between businesses for a user with several memberships.
3. Roles and permissions exactly as in SPEC section 1, with custom roles, branch scope and own-records scope. One permission function used by API, pages, jobs and later agent tools.
4. Staff: invite by phone, accept, change role, deactivate. Provide a registry so each later module can add its records to the transfer step.
5. `/admin` with separate login, MFA and staff roles: list and search businesses, create, suspend, plan and limits, module flags, announcements, health.
6. Support access: owner grants it for a limited time, visible banner, automatic end, full audit.
7. Plan limits read from the database through one service. Seed the four plans from SPEC section 7.
8. Audit log screen for the owner with filters.
9. Sign-in, password, passkey, session, recovery and device rules from SECURITY section 1.
10. The `/admin` frame with the sections of SUPER-ADMIN; a section appears in the menu only when its stage has built it. Re-authentication, second-person approval, typed confirmation and emergency account.
11. Security page: sign-ins, sessions, alerts, audit search.

## Acceptance
- A permission matrix test covers every role against every action, including direct API calls.
- A super admin without a grant cannot read customer content, through UI, API or database role.
- A deactivated or suspended user loses access at once; the last owner cannot be removed.
- A seller cannot read another branch or another seller's records by changing an id.
- Session theft, code guessing, code reuse, account discovery and lockout abuse are covered by tests.
- A mass action shows how many businesses it affects and can be stopped halfway.

## Finish
Run `npm run verify` and `npm run e2e`. Fix every failure at its cause. Then:
1. Compare the result with each acceptance line above and mark it pass or fail, with evidence (test name or steps).
2. Compare every new screen with `docs/DESIGN.md` using screenshots at 360 and 1440 px, light and dark, and fix what does not match.
3. Update `docs/PROGRESS.md` and `docs/DECISIONS.md`, and commit.
4. Report in Persian: what works, how I can try it (address and demo login), what is missing, what I must provide.
5. Stop. Do not start the next stage.

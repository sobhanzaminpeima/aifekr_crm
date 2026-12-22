# Stage 07: Pilot release (end of phase 1)

Read `CLAUDE.md`, `docs/DEPLOY.md`, `docs/RETENTION.md`, `docs/GAP.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md`, `docs/PROGRESS.md` and `docs/SUPER-ADMIN.md`, `docs/SECURITY.md` first. Check that stage 06 is complete; if its tests fail, stop and tell me. Show a short plan, then do the work.

## Goal
Safe enough for five to ten real businesses. No new customer features; only what is needed to operate safely.

## From AIFekr
Use as a source: ideas from the release and uptime scripts. The deployment is new: crm.aifekr.com on its own process and database. Prepare DNS and certificate steps for me; do not change DNS yourself. See `docs/GAP.md`.

## Build
1. Review the whole code against CLAUDE.md. List problems by severity and fix all critical and high ones.
2. Security: authorization, isolation, sessions, CSRF, file upload, SSRF, injection, secrets, dependency scan, rate limits, security headers.
3. Production Docker images, HTTPS, and a deployment guide for the pilot: two web instances and separate workers, even on one machine, plus the path to several machines. State which single points of failure remain. Backup goes outside the main server.
4. Error tracking and alerts for failed jobs, channels, model and disk. A Persian status page.
5. Data export and full deletion for a business. Draft Persian terms and privacy pages, clearly marked as needing a lawyer.
6. Pilot tools: feedback button, per-business weekly numbers (response time, conversations handled without a human, approvals, orders or deals).
7. Persian help pages: start, connect Telegram, invite staff, approve agent work.
8. Run the load test on a machine like the planned server. Do not deploy to a public server or buy anything without my approval.
9. Complete SECURITY sections 3 to 6: checklist, platform backup, business backup, load and failure tests.
10. The Backups, System, Security, Messages and Settings sections of `/admin`, with alerts on two independent routes.
11. From RETENTION: record the health signals from the first day, the welcome and first-result journeys, and the weekly value report.
12. Prepare the first deployment to crm.aifekr.com by DEPLOY, up to the last step before anything public. Then stop, list what I must do (server, DNS, keys), and wait for my written approval.

## Acceptance
- The release and the rollback were both practised on the preview environment.
- Restore from backup works on a clean machine.
- All end-to-end tests pass on the production images.
- A new person can follow the help pages from sign-up to the first answered message.
- You give me an honest go or no-go list.
- A deleted customer list of one business is restored from its own backup while another business keeps working unchanged.
- Restore sends no message, payment or agent action.
- The load target in SECURITY section 6 is reached, and the measured breaking point is reported.
- The weekly restore test runs by itself and a deliberately damaged backup raises an alert.
- Every number in the weekly report equals an independent query, and a weak week is not presented as a success.

## Finish
Run `npm run verify` and `npm run e2e`. Fix every failure at its cause. Then:
1. Compare the result with each acceptance line above and mark it pass or fail, with evidence (test name or steps).
2. Compare every new screen with `docs/DESIGN.md` using screenshots at 360 and 1440 px, light and dark, and fix what does not match.
3. Update `docs/PROGRESS.md` and `docs/DECISIONS.md`, and commit.
4. Report in Persian: what works, how I can try it (address and demo login), what is missing, what I must provide.
5. Stop. Do not start the next stage.

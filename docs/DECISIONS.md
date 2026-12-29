# Decisions
Format: date · decision · reason · how to reverse it.

- 2026-12-22 · The source copy is an export (`git archive`) of AIFekr commit `1e55843`, not a clone. It holds code folders and `docs/`; the top-level report, audit and marketing folders were left out. Never quote files from the source's `docs/` here. · Untracked environment files, databases and uploads cannot come with it, and the commit is the one PORTING.md was written for. · Delete `../aifekr-source` and export again, also from a newer commit.
- 2026-12-22 · GAP.md also has rows for RETENTION and a table for shared engine parts. · SUPER-ADMIN refers to RETENTION, and the engine parts serve many items. · Remove sections 5 and 6.
- 2026-12-22 · Each item has one stage: the stage that builds it first. Later stages extend it. · Every item must appear exactly once. · Change the stage column.
- 2026-12-22 · Notes about the inner workings of AIFekr are written only in `docs/private/`. · This repository is public. · None needed.
- 2026-12-22 · Copies of `docs/` go to `../aifekr_crm-docs-backup`. · MASTER asks for a folder outside the project. · Choose another folder; it is on the same disk, so it does not protect against losing the disk.
- 2026-12-22 · Commits use the identity of the first commit (`Claude <noreply@anthropic.com>`), given per command and not saved in Git settings. · No identity was set here and the repository is public, so no personal address is published. · The owner sets `user.name` and `user.email` in this repository.
- 2026-12-22 · For stage 01, before the first migration. Ids are PostgreSQL `uuid` columns holding UUIDv7, and the policy of ARCHITECTURE section 3 compares with `nullif(current_setting('app.tenant_id', true), '')::uuid`. · Text against uuid would be a type error. · Change the column type before the pilot.
- 2026-12-22 · Row-level security stays forced on every table with `businessId`. Reads that happen before a business is chosen (own memberships, invitations, webhook connection lookup) use a listed, separate policy by `app.user_id` or a narrow `SECURITY DEFINER` function that returns only ids. The outbox worker claims rows through such a function (id and business), then works inside `withTenant()`. Backfills loop over businesses and set the tenant. The isolation test checks this list and fails for an unlisted exception. These functions belong to a separate `NOLOGIN` role, `crm_definer`, used for nothing else, with BYPASSRLS (or explicit policies where the host does not allow it) and only the table rights they need, because forced security also binds a table owner. Each function fixes `search_path`; EXECUTE is revoked from PUBLIC and granted only to the role that needs it. No application or migration role is a superuser or has BYPASSRLS, also locally, and a test checks this. The `app.user_id` policy is `FOR SELECT` only and set per transaction. · ARCHITECTURE does not say how these cases work. · Replace a function by another policy.
- 2026-12-22 · Events without a business (sign-in, super admin work) go to a separate append-only `platform_audit_log`, and to a platform outbox if one is needed, both without `businessId`. · `businessId` stays required in every business table. · Merge them before the pilot.
- 2026-12-22 · No code folder is named `uploads`, `backup` or `backups`; use `file-intake` and `recovery`. · `.gitignore` and `tools/push.mjs` refuse those names to protect private files, and we do not loosen the guard. · The owner may allow `src/` in both.
- 2026-12-22 · The owner has only this computer (5.8 GB of memory, 1 GB free when measured). Local services run on Docker Engine inside WSL 2 (Ubuntu), without Docker Desktop, with a memory limit for WSL. Services, build and browser tests run one after another where memory is short; no check is skipped for it. Load tests are not measured here. · Docker Desktop adds its own programs in memory. · Install Docker Desktop, or move to a stronger computer; the Compose file stays the same.
- 2026-12-22 · The owner approved: the design keeps PostgreSQL and Redis; production goes to a VPS bought after stage 07, not to the current shared hosting plan. · Shared hosting has no PostgreSQL or Redis, and MySQL has no row-level security. · Would need a new tenancy and queue design; costly after stage 01.
- 2026-12-23 · The independent review agent runs once at the end of each phase (after 07, 10b, 14, 16, and in 17), not after each stage. Tests and gates run as before. · The owner wants to use less credit. · Problems may be found later and cost more to fix, most of all in 01, 02 and 05; put step 5 of MASTER back to every stage.
- 2026-12-23 · Local file storage is Versity S3 Gateway (`versity/versitygw`), not MinIO. · MinIO's repository is archived and its Docker Hub image is gone; Versity is maintained, Apache-2.0 and light. · Change the image in `compose.yaml`; the application only knows the S3 protocol.
- 2026-12-23 · TypeScript 6.0 and ESLint 9 instead of 7 and 10. · `typescript-eslint` and the plugins of `eslint-config-next` do not accept the newer ones yet; ESLint 9 no longer gets support. · Raise both when their peer ranges allow it.
- 2026-12-23 · A wrong environment ends the process with code 1 before any request is served. · Next.js keeps running with status 500 when instrumentation throws. · Change `src/lib/env/startup.ts`.
- 2026-12-23 · The startup guard refuses our private values when they also appear under a name without `CRM_`, or are marked `aifekr` or `ai-platform` without `crm`. · It catches mixed-up settings. · Change `src/lib/env/aifekr-guard.ts`.
- 2026-12-23 · Local ports: application 3100, browser tests 3110, PostgreSQL 15432, Redis 16379, storage 19000, only on 127.0.0.1. · Not the default numbers, and below the ranges Windows reserves. · Change `compose.yaml`, `.env` and the scripts.
- 2026-12-23 · Prisma 7.10.1, not npm `latest` of the CLI, which is a release candidate of 8. `overrides` raise `effect` and `mysql2` inside the Prisma CLI. · The pinned ones have known vulnerabilities. · Remove the overrides when Prisma raises them.
- 2026-12-23 · Tables and models are PascalCase, columns camelCase, without `@map`. Names in ARCHITECTURE section 4 are concepts. · One naming style. · Rename before the pilot.
- 2026-12-23 · `crm_owner` may `SET ROLE crm_definer`, without inheriting it, and `crm_definer` gets CREATE on the schema only during a hand-over. · Migrations must give functions to it. · Hand functions over with the setup administrator instead.
- 2026-12-23 · `db:setup` makes `aifekr_crm_test`, emptied by every integration run, and `aifekr_crm_shadow`. New migrations come from `db:new` (`prisma migrate diff`), not `migrate dev`. · `crm_owner` needs no CREATEDB, and it never offers to erase data. · Give CREATEDB and use `migrate dev`.
- 2026-12-23 · `User` has row-level security without FORCE, and `crm_app` can only read people of a visible membership. · Otherwise one business could list all people. · Stage 02 adds the policy or function that creates users.
- 2026-12-23 · Nested `withTenant()` or `withUser()` is refused; the scope is passed on. · A second connection inside the first can block a small pool and mix businesses. · Allow it for the same business in `src/lib/db/database.ts`.
- 2026-12-23 · The admin, owner and platform database addresses are in `.env` only for tools, and the application removes them at startup. · One file for developers. · Move them to a separate file.
- 2026-12-23 · Slices 3 and 4 of stage 01 are built by one subagent. · Saves the owner's credit; they share the environment and the worker. · Split them again.
- 2026-12-23 · Work of one business is always an outbox event, handled straight from PostgreSQL; BullMQ runs only scheduled platform jobs. Only the outbox decides about retries. This refines "Jobs: Redis queue" in ARCHITECTURE. · One retry layer, and events continue without Redis. One claim takes about 170 ms with 50,000 waiting events, so measure it before the load test. · Let the dispatcher put events into BullMQ queues.
- 2026-12-23 · The worker is in `src/worker`, and `npm run build` bundles it and the operator tools into `dist/`. · Same aliases, lint and types as the application; no TypeScript runner on a server. · Move the folder and change `vite.worker.config.ts`.
- 2026-12-23 · Businesses take turns in `claim_outbox_events`, with luck between equal turns. · By age, the longest line would always win. · Change the function.
- 2026-12-23 · Clean-up over all businesses uses `SECURITY DEFINER` functions that delete small batches and return only a count: finished events after 7 days, idempotency keys 1 hour after they expire. Dead events and audit rows stay. · `crm_app` needs no right to delete events. · Give the right and loop over businesses.
- 2026-12-23 · One current master key and a read-only list, each with a name. Data keys are never cached and cannot be deleted by `crm_app`. · Rotation without a pause. · Add a short cache if measurements ask for it.
- 2026-12-23 · Production refuses the example master key; only `npm start` and `npm run start:worker` allow it, so a server starts `node tools/next.mjs start` and `node dist/worker.js`. · A copied `.env.example` must not protect real secrets. · Change `src/lib/env/master-keys.ts`.
- 2026-12-23 · The log masks every finished line and hides too much when in doubt. · A phone number in a log cannot be taken back. · Change `src/lib/log/mask.ts`.
- 2026-12-23 · Own small typed message code with TypeScript message files, not next-intl. · Typed keys, parameters and plurals in little code. · Replace `src/lib/i18n`.
- 2026-12-23 · Theme, language and menu state are `__Host-` cookies read by the server; light without a choice, "like the device" is a third choice. · No flash and no inline script of ours. · Change `src/lib/preferences`.
- 2026-12-23 · Base UI for popups, dialogs and tabs; native controls for the rest; lucide for icons. · Keyboard, focus and RTL in one library. · Replace files in `src/components/ui`.
- 2026-12-23 · Jalali dates use jalaali-js, years 1200 to 1500 only; names come from Intl. · Node 24 has no Temporal; in this range both calendars agree on every day. · Change `src/lib/time/day.ts`.
- 2026-12-23 · Toman has one decimal digit (half a toman is 5 rials) and typed amounts are never rounded. Percentages round half away from zero; splits give leftover units to the largest fractions, the earlier part first. · Exact and repeatable. · Change `src/lib/money`.
- 2026-12-23 · Saving keeps vowel marks and digits; only the search form folds them and removes half-spaces. · The owner's text is not changed visibly. · Change `src/lib/text/normalize.ts`.
- 2026-12-23 · Ported from AIFekr commit `1e55843`: token values and contrast test, Vazirmatn subsets with licence, ideas of the foundation components. Dates, money and phones were rewritten. · Porting rule. · None needed.
- 2026-12-23 · `/showcase` exists in development, and in production only with `CRM_SHOWCASE=on`. · Browser tests need it, customers do not. · Change `showcase/rule.ts`.
- 2026-12-23 · `services:up` leaves one hidden program in WSL until `services:down`. · Without it WSL sleeps after some seconds and stops the containers. · Remove it from `tools/services.mjs`.
- 2026-12-23 · `CRM_APP_URL` is the only source for the origin check, HSTS and later links; the Host header is never used. · A visitor can write any Host. · Change `src/lib/http`.
- 2026-12-23 · All security headers are set at runtime in `src/proxy.ts`. The CSP uses a nonce for scripts and style elements; the only exception is one hashed style attribute of Base UI. Later embeds get their own Area with a test. · One image serves every environment. · Change `src/lib/http/security-headers.ts`.
- 2026-12-23 · A changing request with a foreign Origin gets 403; without an Origin it passes only if it carries no cookie. Bodies are limited to 1 MB; files go to the storage directly. · Protects sessions, and lets signed webhooks in. · Change `src/lib/http/request-guard.ts`.
- 2026-12-23 · Date fields send the typed text and the server reads it again. Years always have four digits. · «۰۵» could be 1305 or 1405. · Change `readDay()`.
- 2026-12-23 · Fixed solar holidays come from a rule; a person enters the lunar ones every year from the official calendar. Only `crm_platform` writes platform holidays, with audit. · Lunar dates depend on seeing the moon, and the official site could not be read. · Import them from a verified source.
- 2026-12-23 · The pseudo-language works only by cookie, in development or with `CRM_SHOWCASE=on`. · Customers do not need it. · Change `src/lib/developer.ts`.
- 2026-12-23 · One Dockerfile with targets `app` and `worker`; Alpine updates are installed at build time. CI scans with gitleaks, CodeQL and grype and fails on High findings that have a fix. · Two builds can differ slightly, but known holes are closed sooner. · Remove `apk upgrade`.
- 2026-12-23 · Prototypes are routes ending in `.preview.tsx`, known only to the dev server and `tools/preview.mjs`, which write to `.next-preview`. A test searches the production build for traces. The production build uses `tsconfig.build.json` and has no Turbopack build cache, because both could name preview files. · Absent, not only hidden. · Remove `withPreview` from `next.config.ts`.
- 2026-12-23 · `npm run e2e` makes two builds and tests them one after the other. · The build for customers is tested as it is, with one server in memory. · Change the script in `package.json`.
- 2026-12-23 · Preview texts are Persian only and outside `messagesOf`. · They serve one decision. · Add an English file.
- 2026-12-23 · A reseller gives one colour; `src/lib/brand` computes the action tones, darkens a colour that is a little too light, and refuses grey, too light, or too close to lapis or red. · Readable, and signals stay clear. Many resellers may want blue, so look at the limit again in the reseller stage. · Change the limits in `src/lib/brand/index.ts`.
- 2026-12-23 · Six agent colour families are tokens, never used for states or buttons. A test limits lapis to named files. · DESIGN sections 1 and 2. · Change `tokens.css` and `look.test.ts`.
- 2026-12-23 · The owner chooses the direction after slice 1 of stage 01b, not at its end. · The other two are then not built further, which saves credit. · Keep all three until the end.
- 2026-12-23 · The look is direction A with the messages screen of B. The owner saw all three and answered "go on" without naming one; final approval is at the end of stage 01b. · One decision at a time fits a busy owner on a phone, and everyone knows a messenger. · Another direction is still in the preview area; rebuild the shared parts from it.
- 2026-12-23 · One `WorkFrame` serves the app, `/admin` and `/partner`; the admin bar is the inverse of the page. · Same behaviour, and nobody mistakes the admin area for a business. Access is still checked on the server. · Split it by `area` in `src/components/shell/work-frame.tsx`.
- 2026-12-23 · The command box is not in the shipped shell until there is something to search. · No dead buttons. · Pass `command` to `WorkFrame` in `app-shell.tsx`.
- 2026-12-23 · Charts are our own SVG without a library: one neutral colour, a conclusion, a table, and time from right to left in Persian. · The security policy allows no inline styles, and it is small. · Replace `src/components/report/chart.tsx`.
- 2026-12-23 · Choosing a file checks its first bytes too and shows no thumbnail. The server must check again. · The security policy has no `blob:`. · Change the policy and add thumbnails.
- 2026-12-23 · `bg-agent-` is no longer a trace of the preview. · The agent seal is now a part of the product. · Move the seal back and restore the trace.
- 2026-12-23 · The business prototype shares its data between screens only in the memory of the browser, sells one product per order, and fills a new order from what the customer wrote. · That makes an order possible in three taps; for other customers the quantities are typed. · `src/preview/business/store.tsx`, `order-new.tsx` and `wants` in `data.ts`.
- 2026-12-23 · In the prototype, agents for money or group messages can never be set to "does it alone". · The permission rules. · The `locked` flag in `src/preview/business/data.ts`.
- 2026-12-23 · Digits have their natural width in sentences and equal width in tables, and codes stay in one piece from left to right. · Easier to read, and "L، ۱۲ عدد" was shown in the wrong order. · `src/lib/text/codes.ts` and `theme.css`.
- 2026-12-23 · `/design` stays in the preview area. · The docs do not say that customers may see it. · Move the page out of `src/app/preview`.
- 2026-12-23 · Prototype of AI routing: an unknown location counts as Iran, a new provider has no permitted region until a source is recorded, and a changed route starts with 10% of the work. Stage 05 builds the real rule on the server with its own tests. · Fails closed, safer release. · `src/preview/areas/admin/`.
- 2026-12-23 · Prototype of the till: only card payment stops while offline; cash sales wait in the device. An overdue reseller cannot add or renew businesses, but existing ones go on. · Customers should not suffer. · `src/preview/areas/till/pay.tsx` and the state `owing`.
- 2026-12-23 · Prototype values that the docs do not give: sign-in code of 5 digits, sent again after 60 seconds, 10 minutes blocked; the region is fixed after setup. The stages that build them decide again. · Something had to be shown. · The texts and constants of the prototype.
- 2026-12-23 · Pictures in `docs/screens` are compared only on Windows; GitHub compares the structure of the same 14 screens as text and prints that the picture part did not run there. · Linux draws fonts differently. A change of colour or spacing alone is noticed only on Windows, so run `npm run e2e` there before a push. · `hasPixels` in `playwright.preview.config.ts`.
- 2026-12-23 · Preview tests use three workers, and axe runs in legacy mode, which differs only for frames; the helper fails if a page has one. · 262 tests in 7 minutes instead of 112 in 10. · `workers` in the same file, `tests/e2e/support.ts`.
- 2026-12-23 · The slow phone of the speed tests is calibrated by a timed sum. · A fixed factor would be a different phone on every computer. · A fixed rate in `speed.spec.ts`.
- 2026-12-23 · Fallback fonts are fitted to Vazirmatn, and in windows lower than 32rem the fixed bars scroll away. · The page jumped when the font arrived, and at 200% text the bars covered it. · `theme.css` and `tokens.css`.
- 2026-12-23 · The sample phone number is the usual placeholder 0912 123 4567. · Iran has no range reserved for examples, and it belongs to nobody we know. Nothing is ever sent to it. · Replace it in `src/preview` and take the pictures again.
- 2026-12-23 · The fallback fonts are also fitted for Android (Noto Naskh Arabic, UI variant first) and Linux (FreeSerif), and for Roboto and Liberation Sans, which draw Latin letters and spaces there. `font-display: swap` stays. · Pages jumped there when Vazirmatn came (0.12 on the approval page, limit 0.1; now 0.006 on Linux). Fonts of phone makers are not fitted. · Remove the new `@font-face` blocks and their names in `--font-body`.
- 2026-12-23 · Stage 02 is built in five parts instead of nine slices; builders run only the tests of what they touch, and the conductor runs the full set once per part. · The owner wants to go faster; nothing is left out. · Go back to one builder per slice in `docs/plans/02.md`.
- 2026-12-23 · Until stage 07 up to three builders write at the same time in separate folders, and one checker reviews and tests each batch. Logic that needs no database may be built ahead of its stage. · The owner wants to go faster and asked for this way; one checker also keeps heavy commands from running together. It uses more credit per hour than one builder. · Remove the section in `docs/MASTER.md`.
- 2026-12-23 · Passwords use Node's own Argon2id with 19 MiB, 2 passes, 1 lane, at most 2 at a time and 40 waiting, without a pepper. · An OWASP setting with little memory and no new package; a lost pepper would lock everybody out. · `CURRENT` in `src/lib/credentials/argon2.ts`; old hashes are upgraded at sign-in.
- 2026-12-23 · In passwords, Persian, Arabic and Latin digits and both forms of ی and ک are the same. · People see only dots and change keyboards. · Hard to undo: stored hashes depend on `normalizePassword`.
- 2026-12-23 · If the leaked-password service does not answer in 2 seconds, a small local list is used and the password is accepted as partly checked. · An outage must not stop people. · Refuse `leakCheck: 'partial'` in the caller.
- 2026-12-23 · Recovery codes are ten times 20 digits, hashed with Argon2id and one salt per set. · Easy to read aloud and to type on every keyboard. · `src/lib/credentials/recovery-codes.ts`.
- 2026-12-23 · Words that recognise the columns of other people's files are in `src/lib/import/header-words.json`, not in the messages. · They are never shown. · Move them to a table or to the messages.
- 2026-12-23 · In an import, 03/04/05 and an amount without a unit are always questions. 03/04/2026 is settled only when other cells of the column prove the order and none contradicts it; 2/10/1405 is read day first, as `parseDay` does. · A wrong guess is invisible later. · `src/lib/import/dates.ts`.
- 2026-12-23 · Exported cells that could start a formula get a leading ', also after a separator inside the text; phones are written as +98 912 123 4567. · CSV injection, and Excel turns a long number into 9.89E+11. Not yet opened in a real Excel. · `src/lib/import/write-csv.ts`.
- 2026-12-23 · Excel files will be read with `yauzl` and `saxes` through a small reader of our own that fills `Grid`; it refuses zip bombs by size and ratio. · The usual packages are old, or unpack a whole file in memory. · Put another reader behind `Grid`.
- 2026-12-23 · The ideas for column names and safe cells come from `leadImport.ts` and `accounting/importer.ts` of AIFekr commit `1e55843`, rewritten. · Amounts are floats there. · Nothing to undo.
- 2026-12-23 · When memberships got roles, the earliest member of each business became its owner and all others inactive sellers. · Nobody gets rights by accident. · Change roles by hand.
- 2026-12-23 · Beyond SPEC section 1: support sees customers; seller, cashier and storekeeper see products; the seller has tasks. Members limited to branches change nothing for the whole business. · Their work needs it. · `src/lib/access/roles.ts`.
- 2026-12-23 · `User.phone` may be empty. · Older rows have none. · Make it required before the pilot.
- 2026-12-23 · Known and unknown numbers take the same way at the sign-in; an account is made after the right code. · Nobody can find out who has an account. · `src/lib/accounts/codes.ts`.
- 2026-12-23 · A code has 6 digits, 5 minutes and 5 attempts, and belongs to one browser; a known browser has its own limits. A session ends after 7 days without use or after 30 days, and its token changes every hour. · A stranger cannot use up the code of the owner. · `codes.ts`, `limits.ts`, `known-device.ts` and `session.ts`.
- 2026-12-23 · The limits of the sign-in are counted in PostgreSQL. · Exact, and in one transaction with the code. · Replace `countAll()`.
- 2026-12-23 · The business area is at `/app`; `/` stays public. · The address of a shop or a page about the product can take `/`. · Move the folder and `HOME` in `redirect.ts`.
- 2026-12-23 · `CRM_SMS` knows only `log`, which is refused in production and at a public address; `CRM_PROXY_HOPS` is 1 to 5. · There is no real SMS before stage 04. · Remove the variables.
- 2026-12-23 · Until stage 07 only sensitive batches get an independent checker; screens and low-risk work get the automatic tests, and one review after stage 07. Small faults of appearance are collected. · The owner agreed, to go faster; some faults of screens are found later. · Give every batch a checker again in `docs/MASTER.md`.
- 2026-12-23 · For IPv6 the sign-in counts a /56 as one address (100 codes in 30 minutes) and a /48 as one network (300); codes for one number are counted per /48. · One customer can own a whole /48. · `LIMITS` in `limits.ts`, `networkOf` in `address.ts`.
- 2026-12-23 · A member with own records only cannot do anything for the whole business, as with limited branches, except the `open` actions. · Export and audit log would show the records of others. · `grantOf` in `src/lib/access/index.ts`.
- 2026-12-23 · While a business is set, the database hides sessions, tokens, codes and counters. · They belong to no business. · Drop the policies `no_tenant` and disable row-level security there.
- 2026-12-23 · The first request with a session of a closed account ends all sessions of that person. A service that closes accounts must call `signOutEverywhere` as well. · Opening the account again must not bring them back. · `open()` in `session.ts`.
- 2026-12-23 · In an import, a phone cell has at most 500 letters, an email cell 5,000, an amount 200, a date 100, and a phone or email cell 20 values and reasons; a card has at most 100 lines with values and 100 problems. More is refused with a reason. · No file may keep the processor busy. · `CELL_LIMITS` in `src/lib/import/values.ts`, `LONGEST` in `dates.ts`, `MOST` in `vcard.ts`.
- 2026-12-23 · Imported text keeps at most 30 marks and invisible signs in a row, the limit of Unicode for safe streams. · Sorting thousands of them takes seconds. · `fewMarks` in `src/lib/import/cell.ts`.
- 2026-12-23 · An invitation is bound to the phone number and has no secret link. · A link can be forwarded; the sign-in already proves the number. · Add a hashed token to Invitation.
- 2026-12-23 · A business and its members are added only by `create_business()` and `accept_invitation()`. · Free INSERT rights would allow a business without an owner. · Grant INSERT to crm_app again.
- 2026-12-23 · The last active owner is kept by a database trigger that locks the business. · Two requests at once cannot see each other. · Drop the triggers owner_changes and owner_goes.
- 2026-12-23 · Basic has invoices; Professional all nine optional modules; Enterprise also the ERP, which starts off. A year costs ten months. · SPEC does not place support, projects, shop, point of sale and telephony. · Change PlanModule and add prices as crm_platform.
- 2026-12-23 · Secrets of persons share one platform data key and are bound to their row. · They belong to no business. · Encrypt again with another key.
- 2026-12-23 · A proof of identity counts for 10 minutes, also the sign-in itself. · Long enough for one task. · Change PROOF_SECONDS.
- 2026-12-23 · A new phone number waits at least 24 hours, enforced by the database. · The real person needs time to stop it. · Change the check PhoneChange_waits.
- 2026-12-23 · One person makes a business only while owning fewer than 5, and one per minute. · Against misuse and double clicks. · `MAX_OWN`, `SECONDS_BETWEEN` in `src/lib/business/own.ts`.
- 2026-12-23 · A branch that is somebody's only one cannot be closed; a closed one is not reopened. · Nobody loses access as a side effect. · `closeBranch` in `src/lib/business/branches.ts`.
- 2026-12-23 · At most 100 open branches, with different names. · No plan limits them. · `MAX_BRANCHES`.
- 2026-12-23 · Modules without pages can be switched but are marked "not ready". · The choice counts later. · Each stage adds its module to `BUILT_MODULES`.
- 2026-12-23 · Changes of staff, invitations and roles of one business run one after the other, by a lock on its row. · Two requests at once could pass a limit or use a right that is being taken away. · Remove `lockStaff`.
- 2026-12-23 · A business sends at most 30 invitations in 24 hours; each is open for 7 days. · Against misuse of strangers' numbers. · Constants in `src/lib/staff/invitations.ts`.
- 2026-12-23 · A proof is also needed to invite or reopen a branch manager, or a custom role that can change staff or the whole business. · They have power like a manager. · Change `isPowerful`.
- 2026-12-23 · After a transfer of ownership the old owner is a manager; several owners are possible through a change of role. · Simplest form of SPEC section 1. · Change `transferOwnership`.
- 2026-12-23 · Closing an access always asks for a receiver, also without records. · SPEC section 1. · Make it optional in `closeAccess`.
- 2026-12-23 · With an authenticator or passkey, SMS and password are only a first step; a passkey with PIN or biometrics is enough alone. · SIM theft must not open the account. · `afterFirstProof` in `src/lib/accounts/finish.ts`.
- 2026-12-23 · A passkey whose counter does not grow is refused, with an alert. · It may be a copy. · `use` in `src/lib/security/passkeys.ts`.
- 2026-12-23 · Recovery needs a recovery or authenticator code and waits 72 hours; without either there is no automatic way. · Otherwise anybody who knows a number could start a takeover. · `src/lib/security/recovery.ts`.
- 2026-12-23 · The first authenticator or passkey also makes 10 recovery codes; at most 10 passkeys. · A lost phone must not lock people out. · `saveIfNone`, `MOST_PASSKEYS` in `src/lib/security/account.ts`.
- 2026-12-23 · Account recovery accepts only a recovery code. · A 6-digit app code with only a phone number can be guessed over time. · `src/lib/security/recovery.ts` begin().
- 2026-12-23 · An owner's number change waits 72 hours, needs the second factor if there is one, and the other owners are told. · This account opens a whole business. · `OWNER_HOURS`, `requireStrongProof`, `tellOwners` in `src/lib/security/phone-change.ts`.
- 2026-12-23 · The first second factor ends all other sessions; a change of password, codes or factors ends begun steps, recoveries and proofs elsewhere. · Older sessions showed less. · `beforeNewFactor` in `src/lib/security/account.ts`, `begun.ts`.
- 2026-12-23 · Signing out another device needs a fresh proof. · A stolen session must not push out its owner. · `endSession` in `src/lib/security/account.ts`.
- 2026-12-23 · A known browser counts only while its UserDevice row exists. · A removed device must lose its own limit. · `src/lib/accounts/known-device.ts`.
- 2026-12-23 · The own account needs no business; ways between the two frames load a new document. · A removed member must be able to stop a number change. · `memberForFrame`, `FrameLink`.
- 2026-12-23 · The QR code is drawn on the server with `qr` 0.7.2. · No outside service sees the key. · `src/components/ui/qr-picture.tsx`.
- 2026-12-23 · A branch manager cannot reuse an old invitation of another branch. · It would show or overwrite foreign data. · `src/lib/staff/invitations.ts`.
- 2026-12-23 · Marking alerts read is not audited. · It changes only the person's own view. · `src/lib/alerts/index.ts`.
- 2026-12-24 · Our staff are PlatformStaff, not User; sign-in by password and authenticator, or passkey, never SMS. · A stolen number must not open `/admin`. · New migration and `src/lib/platform`.
- 2026-12-24 · `/admin` exists only with CRM_ADMIN, its own database address and allowed addresses; otherwise 404. · Fails closed. · The three variables in `.env`.
- 2026-12-24 · Only an owner opens support access, 1 to 72 hours; the database checks each transaction. · A mistake in the code then shows nothing. · `allow_support()` and SupportAccess_hours.
- 2026-12-24 · A second person is needed for a new platform owner and for closing a business, once another active colleague exists; every role may decide. · Two people never block each other. · `src/lib/platform/actions.ts`.
- 2026-12-24 · Finished invitations stay; one waiting per number. · An old one of another branch blocked a new one. · Index Invitation_one_waiting.
- 2026-12-24 · The account of the last owner of an active business does not close; suspend the business or add an owner first. · Nobody could sign in there. · Trigger account_closes.
- 2026-12-24 · `develop` is pushed after every tested batch, with the state in `docs/HANDOFF.md`, not only after a passed stage. · The owner must be able to go on with another Claude at any time. · Section 4 of `docs/MASTER.md`.
- 2026-12-24 · An invitation to our staff never gives the owner role; an owner is a colleague raised with a second person's yes. · One stolen session makes no owner. · PLAIN_ROLES in `src/lib/platform/people/staff.ts`.
- 2026-12-24 · Opening a closed platform owner, or a new link for one, also needs a second person, except a link made from the emergency account. · Otherwise a way around the rule; the exception saves an only owner who is locked out. · OWNER_KINDS in `src/lib/platform/people/staff.ts`.
- 2026-12-24 · The setup link of a colleague lasts 24 hours, its value stands behind "#". · It reaches no server log. · `src/lib/platform/people/steps.ts`.
- 2026-12-24 · The emergency account has only offline codes, cannot change or close itself, and is closed for good. · A found sheet cannot be made permanent. · `src/lib/platform/people/emergency.ts`.
- 2026-12-24 · Last sign-in and last emergency use are read from the audit log. · Sessions are removed. · `src/lib/platform/people/staff.ts`.
- 2026-12-24 · Accepting or opening support access needs a proof; refusing and ending do not. · Closing must be easy. · `src/lib/support/access.ts`.
- 2026-12-24 · Who may read the audit log may also see support access; only owners decide. · Same information, no new action. · Add an action to the catalogue.
- 2026-12-24 · One untaken open support access per business. · A double click opened two. · `openSupport()`.
- 2026-12-24 · Only a platform owner ends a colleague's session. · A colleague could keep the owners out. · `endColleagueSession()`.
- 2026-12-24 · No CSV export of the audit log yet. · There is no download route with its own audit entry. · Add the route with `src/lib/import/write-csv.ts`.
- 2026-12-24 · A mass action saves its list first; the worker does one business per transaction together with its mark, with the present rights of the person who started it. · A crash never does one twice. · `src/lib/platform/business/mass.ts`.
- 2026-12-24 · Mass actions run only in a worker with CRM_ADMIN on and CRM_ADMIN_DATABASE_URL. · Other workers need no platform access. · Pass `platform` in `src/worker/index.ts`.
- 2026-12-24 · A flag's share is sha256(flag:business) mod 100; an own choice wins. · Same business, same answer, and a growing share keeps who is in. · `placeOf` in `src/lib/flags`.
- 2026-12-24 · A search by phone number is sent as a form, never in an address. · Logs keep addresses. · Use a GET form.
- 2026-12-24 · Queue numbers reach `/admin` through Redis, written by the worker. · `/admin` needs no BullMQ. · Read the queues in `health.ts`.
- 2026-12-24 · Closing a colleague or changing the role withdraws their approvals and ends their support access in the database itself. · Nothing of it may outlive the right, or come back with the account. · Trigger `staff_loses_work()`.
- 2026-12-24 · Closing the account of a customer writes a line without the reason into the log of each of their businesses. · The reason may be about another business. · `set_account_status()`.
- 2026-12-24 · Unknown addresses are led to the same place as a closed `/admin`. · A header of Next.js told them apart. · `isUnknownPage()`; a new first folder of `src/app` goes into `PAGES`.
- 2026-12-24 · Only a platform owner ends sessions of colleagues; the technical role lost `security.end_session`. · Matches `endColleagueSession()`. · `src/lib/platform/actions.ts`.
- 2026-12-24 · The answer to a touch is the best of three fresh pages; the limit stays 200 ms. · On a computer with other programs the same work took 8 to 369 ms. The price: something that is slow only now and then is not seen here, only in the printed numbers. · `TRIES` in `tests/e2e-preview/speed.spec.ts`.
- 2026-12-25 · New branches and admin price views use PostgreSQL time, matching the first branch and the subscription price query. · A small clock difference reversed branch order and showed active prices as future ones. · Replace databaseNow with a shared time source for all readers and writers.
- 2026-12-25 · Test the native shortcut for the end of the draft (Command and Down on macOS, Control and End elsewhere) and verify the cursor position. Check focus, destination form and full popup opacity before the next interaction or contrast measurement. · Base UI mounts the popup before its animation starts. · Revisit these readiness checks if the controls change.
- 2026-12-25 · Use databaseNow for the first due time of an outbox event, matching the claim and retry clocks. The extra query avoids delaying immediate work when the application clock runs ahead.
- 2026-12-25 · Keep the percentage and its unit together in the preview question. The fallback font put the number on a different line from Vazirmatn. Layout shift must stay below 0.1.
- 2026-12-25 · Audit tests use a non-hex marker and assert the exact redacted object as well as absence of the marker. The previous marker occurred inside UUIDv7 timestamps on a correctly redacted row.
- 2026-12-25 · Both the support entry function and subsequent row policy use the same 30-minute idle rule as the platform session. Only the function owner gets the additional last-seen column. Keep this cutoff aligned with ADMIN_IDLE_SECONDS.
- 2026-12-25 · Preview pictures wait for the current set of animations to finish on each frame. A replacement transition cancels its predecessor's finished promise, so waiting for the original set could abort before the screenshot.
- 2026-12-25 · Contact and ContactIdentity use composite tenant keys. Two people may share a phone, so identity uniqueness applies within a contact. Company links stay inside the same business. Staff handover includes archived rows so restoration cannot reassign work to an inactive colleague. Audit entries use ids and versions and omit the raw addresses.
- 2026-12-25 · Expose customer pages and their server actions only in development or the local showcase until stage 03 is complete. Use the active membership for every call. Reject a form opened in a different business before applying any changes.
- 2026-12-25 · Link duplicate contacts instead of deleting records or rewriting activity. Preview and save require view, contact details, edit and delete rights and matching owner, branch, company and kind. The person confirms both versions. Merged notes and addresses keep their original parent. Undo removes the link without losing later work. An active merged set must be undone before merging its primary as a secondary record.

### 03 · Sales and tasks

Creating a pipeline changes definitions for the whole business and needs both field.edit and deal.edit. Each move compares a version and keeps a separate history entry. A loss requires a reason. A task repeats at the same wall time when completed, with the original lead time. Links remain on the source of a customer merge. The combined view checks the reader's grants on both the customer and the work.

### 03 · Board, calendar and health checks

Use the existing radio group to move a deal by keyboard. Clicking an option and dropping a card both submit the same versioned action. On phones the stage buttons filter a single list. A reminder inside the product is derived from the assignee's open task until completion, so refreshing creates no additional event. Sales and task links resolve the visible parent of a merged customer.

The health test checks an empty queue, then two businesses with known pending, processing, done and dead events. The owner connection is also subject to row policies. A tenant-free query on that connection can never measure a nonempty platform queue.

### 03 · Import processing

A preview belongs to its initiating member. Store the validated data, original cells for errors and column mapping in tenant tables. Preview and error rows are closed to support. Confirming queues an outbox event containing only the batch ID. Each page of up to 500 rows rechecks the initiating user's grants under the business lock. Matches can be kept as separate records or skipped. Neither choice overwrites a customer. Undo archives the created rows in one transaction and refuses the entire operation after later edits or linked work.

For XLSX, read-excel-file 9.3.32 reads detailed cells with decimal strings. Count expanded bytes and check XML coordinates before reading sheets. Reject macros and formula rows. The isolated dependency check and repository installation reported no npm advisories on 25 December.

### 03 · Private attachments

The local development interface resumes an interrupted upload by matching the member, business, customer and file digest. Each part goes to private S3-compatible storage. The 512 KiB part size fits the current same-origin request limit. The download handler rechecks customer access before redeeming a 60-second storage URL server-side. The browser never sees that credential. No scanner means a locked attachment. Tests inject clean and blocked results and use the actual local storage. The production scanner and separate download host remain unconfigured.

## Customer forms and records

A form definition can allow one entry per customer or several. The business lock serializes creation and version checks protect updates. Restricted fields are removed before rendering or filtering. Edits patch the submitted fields, preserving values the editor cannot see. Personal views store a filter and recheck access on every read. The customer CSV has a fixed column list and excludes custom data.

## Stage 04 local channel delivery

A webhook secret belongs to one connection. The web widget uses a separate cookie-free path, requires an exact configured origin and isolates each random browser token by connection and site. Its attachment limit is 512 KiB and PDFs and images remain quarantined. The admin SMS form accepts test credentials only for the local simulation. Login codes do not wait for the campaign worker. A provider rejection permits fallback, while an ambiguous result blocks another send. No live provider is enabled.

Provider balances and counters for the simulation reset when the process or configuration changes. Production billing needs durable reservations. The shared staff Telegram linking and one-time confirmation flow belongs with stage 05. Until it is linked, notifications stay inside the application.

## Stage 05 agent approvals

Each approval binds to a payload, target version, initiating member, expiry and platform release revision. Rollback rotates that revision so old approvals cannot be revived. The offline evaluator uses invented Persian inputs. Incomplete evaluations leave the previous route active. A stop still takes effect. Remote transport requires independent deployment permission. The simulated score cannot unlock automatic actions.

## Stage 06 setup and reporting

Seed the pipeline and custom form once in the owner's transaction, retaining a versioned snapshot. Clearing practice content has no effect on customer totals. Human corrections enter review. The morning job runs through the tenant outbox with a database-clock lower bound, owner recheck and a daily idempotency key. Synthetic evaluations are a regression aid only. The proposed threshold in docs/plans/06-evidence.md requires owner approval.

## Stage 07 operation and pilot

- 2026-12-26 · The platform is copied by a program of its own (`src/copies`) with the tools of PostgreSQL: a whole copy each night, and the stream of changes at all times. · A dump once a day loses up to a day; the aim is 15 minutes. · A managed database with its own copies takes its place; then only the weekly test stays.
- 2026-12-26 · What leaves the server is sealed for a public key of age. The secret part is only with the program that tests, which copies nothing. · Whoever breaks into the part that writes copies cannot read them. · `CRM_COPIES_RECIPIENT`, `CRM_COPIES_KEY_FILE`.
- 2026-12-26 · The role crm_backup may read the stream and no table. It reports through functions of the database. · Least rights; the stream itself holds everything, so its password is as secret as the data. · `prisma/migrations/20261226120000_copies`.
- 2026-12-26 · A test counts only when it starts a server from the copy, compares the counts at an exact transaction, opens data keys, signs in and opens files. · A copy without a successful restore is no proof. · `src/copies/drill.ts`.
- 2026-12-26 · A restore to a time follows the life of the server that the copy is from. · After a first restore to a wrong time, PostgreSQL would follow that one and silently bring less. · `goalOf` in `src/copies/restore.ts`; the release script prints the time of the last change.
- 2026-12-26 · After a restore everything that waited is held back and everybody signs in again. · What was waiting at that moment was probably done afterwards. · `ops/pilot/after-restore.sql`; a new table with outgoing work must be added there.
- 2026-12-26 · Every change of the tables also works with the version before. · Then going back means only starting the older image. · Destructive changes need two releases.
- 2026-12-26 · The inbox asks a small question every four seconds and renews the page only when there is news. · Renewing the whole page for everybody took most of the processor in the load test. · `inboxStamp()`; replace with a push channel when there are many more people.
- 2026-12-26 · Each website may use 320 MB for objects, with 48 MB for young ones. · Short-lived objects of rendering no longer moved to the old part, which halved the slowest answers. · `NODE_OPTIONS` in `ops/pilot/compose.yaml`.
- 2026-12-26 · CRM_PILOT opens the CRM on a server. CRM_SHOWCASE stays for developers. · One switch for both also opened pages that fail on purpose. · `src/lib/developer.ts`.
- 2026-12-26 · The browser tests can run against the production image: `CRM_E2E_IMAGE=crm-app:<version> npm run e2e`. · What is tested must be what runs. · `tools/local.mjs`, `tools/e2e.mjs`.
- 2026-12-26 · A business may ask for deletion; it happens 30 days later, after our approval, by a tool outside the website. · No server of the application has the right to delete everything. · `tools/erase-business.ts`.
- 2026-12-26 · A restored server writes nothing into the copies until a person says `take-over`. · A rehearsal, or an old server that comes back, would lead a later restore to the wrong life of the database. · `checkServer` in `src/copies/index.ts`.
- 2026-12-26 · A restore writes down its steps, and no release starts the parts before the guard has run. · A failure in the middle must not lead to a server that does old work a second time. · `restore` in `ops/pilot/release.mjs`.
- 2026-12-26 · Where changes are missing, a restore stops and says until when they are whole. · PostgreSQL would open the database there and say nothing. · `checkRow` in `src/copies/restore.ts`.
- 2026-12-26 · Events that a restore held back are tried again one by one or closed, never with "try all". · Most of them were done before. · `tools/dead-events.ts`.
- 2026-12-26 · A copy or export of a business is written and read page by page, and one export holds at most 25 MB of customer files. · The worker is shared: a business with 50,000 customers took more memory than it has. · `src/lib/pilot/archive.ts`; larger files need an export of their own.
- 2026-12-26 · Only the restore of a customer list may take two minutes in one transaction. All other work keeps its 10 seconds. · All customers come back or nobody. · `isLong` in `src/lib/db/database.ts`.
- 2026-12-26 · A request to delete a business from before a restore stays, but the tool refuses it without `--asked-again`. · The owner may have taken it back since, or the business was already deleted and is there again. · `tools/erase-business.ts`.
- 2026-12-26 · The part that writes the copies counts as healthy only when the changes of the database really arrive. · A rehearsal showed it healthy while nothing arrived. · `isReceiving` in `src/copies/changes.ts`.
- 2026-12-26 · Statements that change many rows get the ids page by page and never join two large tables of one business. · Right after an import the database believes the tables are nearly empty and then compared every row with every other one: 10,000 rows ran into the time limit in CI. · `undoImport`, `recovery.ts`; `outdateStatistics()` makes that state in a test.
- 2026-12-26 · `age` is compiled in our own image. · The package of Alpine came with an older Go that has a known weakness. · `Dockerfile`; go back to the package when it is built with a repaired one.

## Stage 08 products, orders and Telegram shop

- 2026-12-26 · Everything of the shop belongs to the module `shop`. Every service asks for the right, the lock and the module. · Off means gone from menu, pages, bot and assistants, while the data stays. · `src/lib/shop/common.ts`.
- 2026-12-26 · Locks are always taken in this order: business, order or cart, number of the order, discount, stock sorted by variant. · Two buyers can then wait for each other but never block each other. · Keep the order in every new service.
- 2026-12-26 · The last piece is given by one conditional update of the shelf. The ledger of movements only grows, and shelf and ledger are compared in the tests. · Fifty buyers at once, one piece. · `src/lib/shop/stock.ts`.
- 2026-12-26 · One pure calculation makes every total. Only one discount counts, the best for the buyer; a discount by hand replaces it. Amounts in rials are whole tomans. · Shops could not explain stacked discounts, and nobody pays half a toman. · `src/lib/shop/pricing.ts`.
- 2026-12-26 · The amount of a discount and a tax rate are never changed, only ended and replaced. · Old orders must stay explainable.
- 2026-12-26 · Stock leaves at the confirmation, not at the order. Before that a timed reservation holds it. · A cancelled or late order then gives back exactly once.
- 2026-12-26 · Before a waiting order ends, the provider is asked once more. A payment that comes too late wakes the order up if the goods are still there; otherwise the shop owes the money and a colleague is told. · The buyer may have paid without coming back.
- 2026-12-26 · What the browser of a buyer brings back from a bank is not believed; our server asks the provider. · `src/lib/shop/payments.ts`.
- 2026-12-26 · The pay page has no sign-in. The secret in its address is stored only as a hash; the page is not indexed and sends no referrer. The address itself also stands in the message of the inbox. · A buyer has no account.
- 2026-12-26 · The only payment provider is the test one. It exists where the pages for developers do; elsewhere, and always with `CRM_PILOT=on`, the pieces are held for a day and a colleague arranges the payment. · The real one belongs to stage 09.
- 2026-12-26 · A phone number that a buyer types never opens the data of an existing customer in the chat. · Anybody can type any number.
- 2026-12-26 · A buyer in Telegram has at most three unpaid orders, 20 lines and 99 pieces of a variant. · One person could otherwise reserve the whole shop.
- 2026-12-26 · The assistants read the shop with tools and may write only a draft, after an approval. The total they give must equal the total of the shop. · No price may come from a model.
- 2026-12-26 · Products are archived and variants switched off, never deleted. · Orders point to them.
- 2026-12-26 · The import finds goods by code, then barcode, then name and options, and takes the stock of the file as the counted number. · The same file twice then changes nothing the second time.
- 2026-12-26 · Labels are drawn as Code 128 or EAN-13 by our own code. · Two hundred lines instead of a package; scanned from a printed page with the recognition of macOS.
- 2026-12-26 · Support reads the goods and orders of a business only during a visit that its owner permitted, and never payments, refunds or carts. · The same rule as for customers and deals.
- 2026-12-26 · `/app/orders/try` plays a buyer without Telegram. Its chats have numbers above those of Telegram, so it can never speak for a real person. · Only where the pages for developers are.
- 2026-12-26 · The bot does not confirm a pressed button to Telegram (`answerCallbackQuery`). · The phone then shows a small clock for some seconds; to be added when the real bot is connected.
- 2026-12-26 · Money that has come in is always written down, also when the goods are missing or it came twice. The order then waits for a person, who is told, and the list "refund" shows what the shop owes. · Refusing the payment would lose the trace of real money. · `confirmPaid` in `src/lib/shop/payments.ts`.
- 2026-12-26 · Somebody who counts the shelf may write fewer pieces than are promised to buyers. · The shelf is the truth; an order that cannot be served must be seen, not hidden.
- 2026-12-26 · Only the newest link of an order can be paid, and only for the amount that is still open. Every begun payment is asked about before a new one starts and when the time of the order ends. · Nobody should pay twice.
- 2026-12-26 · An order from a chat whose buyer only typed the number of a customer is marked, gives no address to later orders, and shows the customer's name only to those who may see that customer. · `isGuess` in `src/lib/shop/orders.ts`.
- 2026-12-26 · Whoever may write orders may also change the cost of sending, without the limit for discounts. · Picking up in the shop is everyday work; the change is in the history. · The owner may want a limit.

## Stage 09 quotes, invoices, payments, cheques and contracts

- 2026-12-26 · Everything belongs to the module `invoices`. Locks are always taken in this order: business, order, invoice. · The same rule as in the shop. · `src/lib/invoices/common.ts`.
- 2026-12-26 · An invoice gets its number only when it is issued, in the transaction that locks the counter of its kind and fiscal year. Drafts have none. Quotes and contracts may have gaps. · A number that was given away must exist. · `InvoiceSeries`, with triggers that refuse steps other than one.
- 2026-12-26 · The database itself refuses to change or delete an issued invoice, its lines and a quote or contract that was sent. · A mistake is corrected by a credit note with its own number. · Migration `20261226200000_invoices`.
- 2026-12-26 · The money of an order stays on the order and is mirrored to its one invoice by the database. · Two places that count would disagree one day.
- 2026-12-26 · Every business pays into its own merchant id of Zarinpal, sealed with its key; only the last four signs are shown. Without one that works nobody can pay online, and there is no way back to an id of ours. A change needs a fresh proof of the person and warns every owner. · Order of the owner. · `src/lib/invoices/account.ts`.
- 2026-12-26 · A payment has many visits to the bank and only one of them may bring money: it is claimed before `verify`. Money of a visit that is never verified goes back to the buyer by itself, by the rules of Zarinpal. · A buyer with two windows cannot pay twice.
- 2026-12-26 · A visit without a clear answer is asked about again after 5, 15, 30, 60, 180, 720 and 1440 minutes. After that a person is told, and the page "deposits" shows it. · The buyer may have closed the browser.
- 2026-12-26 · Only the newest link of an invoice can be paid. A visit that failed leaves the link usable. · The buyer presses once more.
- 2026-12-26 · Refunds are written down by hand. · The public documentation of Zarinpal has no page for refunds, and we do not guess. · Build it when the owner has the official one.
- 2026-12-26 · Outside Iran: Stripe is proposed, not built. Hosted payment page, so no card data reaches us; signed webhooks; idempotency keys; the same three steps as our interface; a test mode without a contract. Not available to a company in Iran. · Needs the owner's yes and a company abroad.
- 2026-12-26 · A PDF is made on request from what the invoice kept when it was issued, never from the customer of today, and it shows no payments. · The same paper every time; the balance changes. · `src/lib/pdf`, `pdfkit` and `bidi-js`, Vazirmatn embedded.
- 2026-12-26 · Texts of contracts to begin with are not legal advice, and every page says so. An empty place stays visible as `{{name}}`. The signature is on paper until stage 14.
- 2026-12-26 · The tax system of Iran has an interface, a check of fields, a queue and a double. There is no real adapter, and the switch knows only `off` and `fake`. · The owner has to ask a tax adviser first, and the format is not guessed. · `src/lib/invoices/tax.ts`.
- 2026-12-26 · The finance assistant finds late invoices and deposits that fit; a person says yes; the program writes the words and the amounts. Nobody is reminded twice in a week. · No model has a part in it. · `src/lib/invoices/assistant.ts`.
- 2026-12-26 · The accountant sees and writes invoices, payments and links and decides about the finance assistant, and does not see quotes, contracts and the list of customers. · Least right; a role of the business can add more.
- 2026-12-26 · An order made from a quote is placed at the prices of the quote, even when the goods cost something else today. Changing its goods by hand makes it an ordinary order at the prices of today, and the page says so first. · The customer has accepted those prices. · `Order.pricesAgreed`.
- 2026-12-26 · While an answer of the bank to `verify` is lost, nobody can begin another online payment of the same invoice or order. If nobody can clear it up, a person with the right to write down payments looks at the panel of the gateway and closes the visit. · The second money would only wait for its way back.
- 2026-12-26 · Money of a cheque or a deposit is written down also for a cancelled order, and a person is told. Cash and cards typed by hand are not. · That money is in the bank already.
- 2026-12-26 · Debts and reminders leave out goods that came back and cancelled orders, also before the credit note is made. The invoice itself changes only through the credit note, and its page asks for one. · Nobody is asked for money that is not owed.
- 2026-12-26 · A merchant id counts only in the mode, sandbox or live, in which it was tried. When Zarinpal refuses the id, online payment closes; when it refuses only the address, it stays open. The owners hear of both.
- 2026-12-26 · Quotes, invoices, cheques and contracts go to the colleague who gets the work of somebody who leaves. An alert for a person who is gone goes to the owners.
- 2026-12-26 · The filled text of a contract has at most 100,000 signs. · A place that is repeated thousands of times could keep the server busy for everybody.

## Stage 10 automation, reports, sales agents and our own subscription

- 2026-12-26 · A plan, a price, a paid invoice and new credits come only from functions of the database; the application writes open invoices and wishes. · No fault in a page can give a plan away. · Migration `20261226230000_automation_and_subscription`.
- 2026-12-26 · Existing customers keep the price they agreed to. A new price is a new row. · `PlanPrice.validFrom`.
- 2026-12-26 · A refund within the promised days, once a year, returns everything that was paid: the invoice, what an earlier plan had left and was counted, and what was paid ahead. Open orders are void then, because they may count on that money. · Money is never used twice. · `billing_refund()`.
- 2026-12-26 · Money for an invoice that is void, or whose credit is gone, is written down as money to give back. Nobody of us has to decide. · `billing_settle()`.
- 2026-12-26 · Cancelling works also while a payment is on its way; that money goes back. A reported transfer can be taken back by the owner. When a trial or the days of grace end while we look for a transfer, the invoice stays open and the plan begins when we have found the money.
- 2026-12-26 · A wished plan that is not sold any more by then is dropped: the present plan goes on and the owners are told.
- 2026-12-26 · The parts of the daily work of a business fail alone. The event is tried again. · One fault must not stop the copy of the data.
- 2026-12-26 · Large refunds of ours, from 500,000,000 rials, need a second person. The number of the bank trace is always needed.
- 2026-12-26 · The cost of the assistants is counted in rials, so a margin is shown only for income in rials.
- 2026-12-26 · Above a smaller plan people can look and customers can be read and exported. The places are given out again when somebody leaves; customers are counted at the moment of the work.
- 2026-12-26 · An export of a suspended business is for an active owner with a fresh proof, and nobody else.
- 2026-12-26 · A plan without a cap takes nothing from bought credits. When it gets a cap in the middle of a month, the month begins anew.
- 2026-12-26 · Consent, "stop" and the number of messages a week count for the customer over all chats and merged records, not for one chat. · Whoever says stop means the business.
- 2026-12-26 · A follow-up that waits for the morning keeps no answer back, and is not sent when the customer has written meanwhile. In the web chat of the shop it appears at once, also at night. · Nothing rings there: the visitor sees it when they open the page.
- 2026-12-26 · Questions about reports are read by words that we know, become a checked description and never SQL. They do not stand in the address. No model has a part in it yet.
- 2026-12-26 · Reports of orders do not take off returns, and say so; targets do.
- 2026-12-26 · A webhook tells only the kind and the id. An address that is down for about three days is switched off; what it misses in the 30 days after that is kept and goes out with one press. One event that fails alone switches nothing off.
- 2026-12-26 · An idempotency key of the public API counts for 24 hours, and the guide says so.
- 2026-12-26 · `/` is the public page and `/pricing` reads the present prices in a read-only transaction without a business. The tests of the shell moved to `/showcase`. The settings and the guide of the API exist only where the pilot is on.
- 2026-12-26 · Open, for the owner: whoever lets a plan run out and buys it again later has had the days of grace for nothing. Kept, because these days are there for honest delays; the other way is to begin the new period at the end of the old one.

## Stage 10b resellers, super admin, keeping customers

- 2026-12-27 · The role `crm_partner` has no right on a table of a business. The database finds the reseller from the session, not the program. · A fault in a page cannot open the customers of somebody else. · Migration `20261227100000_resellers_and_care`.
- 2026-12-27 · Our messages to many businesses are service messages only and go to our own customers. A reseller writes to its own customers, at once and in batches, without a schedule. · Marketing needs a consent that nobody has asked for yet.
- 2026-12-27 · The margin of a customer of a reseller counts what the reseller owes; the income of the month counts its confirmed payments.
- 2026-12-27 · An announcement is hidden from customers of resellers unless it says so, and then it does not name us.
- 2026-12-27 · When the contract of a reseller has ended, its customers may come to us without asking. An owner may also invite a person of the reseller as a member. · The customer decides.
- 2026-12-27 · Passkeys belong to our address and are not offered on the domain of a reseller. A new domain reaches the proxy within a minute. The question about certificates is open only inside the proxy.
- 2026-12-27 · The product sends no email. Care messages appear only inside the product, and wait for quiet hours.
- 2026-12-27 · Saved time is counted as 4 minutes for each finished conversation, and the page says so.
- 2026-12-27 · Credit as a gift is only for the journey "bad experience", within its limit, after a yes with a fresh proof. The retention agent works by fixed rules, without a model.
- 2026-12-27 · Reasons for leaving come from our list. "The reason is put right" is proposed by the daily work and needs a yes.
- 2026-12-27 · Rate of renewal: of those who paid at the beginning of the month, how many pay at its end.
- 2026-12-27 · The adviser compares the cost of 30 days with the monthly price in rials. It has no tool that writes.
- 2026-12-27 · A coupon lowers only the first invoice of a plan, 1 to 90 %, and is never changed, only retired. Every refusal of a coupon or a recommendation gives the same answer. · Nobody can guess codes from the answers.
- 2026-12-27 · Every active member sees the names of colleagues on `/app/team`, without numbers and without a ranking. At most ten thanks a day.
- 2026-12-27 · We stop assistants by name, business, provider or all, in a setting apart from their versions. A stop takes no approval back; a lower highest level does. The platform can only lower a level. · `src/lib/agents/rules.ts`.
- 2026-12-27 · Maintenance closes `/app`, `/partner` and the API at once and ends only when a person ends it. `/admin`, the status page and incoming messages stay open. · A forgotten switch is seen; work that opens by itself is not. · `src/lib/maintenance.ts`.
- 2026-12-27 · Maintenance is checked in one place for everything a person does after signing in. The page of a payment, the chat of a website, Telegram and the work in the background go on, so that no money and no message is lost. Whoever must stop these too stops the program (`docs/RUNBOOK.md`).
- 2026-12-27 · A customer may also come to us when its reseller did not renew its plan, for whatever reason, or when what the reseller sold has ended. A trial that is over stays with the reseller. · Nobody is held by the credit limit or the debt of somebody else.
- 2026-12-27 · Only customers whose first sale can no longer be given back count for the volume discount of the next sale. · Otherwise sales that are given back would leave a high discount behind.
- 2026-12-27 · After a move to us the time that the reseller had paid stays. It has no price with us, so nothing is given back for it, and another plan begins at its end. · For a customer in a hurry a person of ours can help.
- 2026-12-27 · Whoever applied to be a reseller adds no staff before the yes. A no frees its people for another application.
- 2026-12-27 · Each owner hears a care message outside of the own quiet hours. It counts once for the limit of the week.
- 2026-12-27 · Thirty codes of coupons or recommendations an hour for each person.
- 2026-12-27 · The playground with a real model waits for a real model. Until then a version is tried only by the stored evaluation with invented questions.

### 2026-12-29 · Stage 11, order inquiries

- Use the responder in the shared inbox for web chat, Telegram, SMS and email. A whole order-status question takes precedence over the knowledge base. The shop tool accepts no model arguments. Its context comes from the authenticated conversation and the latest unanswered inbound message by position. The original purchase conversation can ask about a single placed order or name one of its own by number. An ambiguous request goes to a person.
- The private web receipt can issue a random single-use code for a question on another channel. The closed store cart keeps a digest for 15 minutes. Under the business lock the first valid submission replaces the digest with the conversation and message binding until the original expiry. A replacement revokes either state. Keep the browser cookie private. A phone, name, order number, shipping label or matched contact proves nothing by itself.
- Show a colleague the current fulfillment state and, while in transit, the shipment code. Check the module, responder controls, permissions, branch, proof and exact answer again before sending to that same thread. Use the existing human reply path with the inbound message as its retry key. Keep personal answers out of reusable knowledge and out of model output. No automatic agent execution or external transport.
- No schema changes. To retire this path, remove code issuance and the order tool together, let outstanding codes expire and keep the inbox history.

### 2026-12-29 · Stage 11, disconnected cash sales

- Prepare one device per open shift while online. A server-side Cart keeps the branch prices and tax settings, the device hash and the next expected position. The active page holds a copy of the catalogue in memory. No customer details, card data or sign-in tokens enter IndexedDB. Discounts, bank transfers, cards, returns and live stock require the online till.
- Key the durable browser queue by business, membership and shift. Allocate each sale position and save its lines and total together. Accept only the next position. Replaying an identical earlier sale returns the original receipt. Remove the local head only after a matching acknowledgement. Completing a session seals the local queue and checks the server position before releasing the shift. The server cannot recover a device whose only unsent copy was erased.
- Preserve the database's nonnegative stock constraints. Sell the free pieces through the same hold and ledger as other channels. Keep the full cash amount and record any remaining units in TillConflict. Never take another order's reservation. The branch manager reviews shortages and can record a decision after a count. This action makes no second stock movement.
- To retire the feature, stop starting new sessions, drain existing queues and retain recorded orders and the conflict history.

### 2026-12-29 · Stage 11, online till

- Store a held basket in the existing tenant Cart under a shift and sale UUID. Each edit checks the revision. Holding leaves stock available to other channels. Payment re-quotes branch prices and uses the normal stock hold, payment, confirmation and collection services in one transaction. The same sale key returns its receipt on retry.
- Require the cashier's own open shift and branch. Selling requires pos.sell. Counting, cash movements and closing require pos.close_shift. A return and its refund require order.cancel and payment.refund in addition to selling. A manager can use a later shift at the same branch. This preserves the existing cashier role.
- Record manual tender amounts without contacting a bank. Allocate ledger positions under the business lock. Only cash entries affect the expected drawer balance. Counted minus expected is the signed difference. A held sale must be finished or emptied before closing.
- To withdraw the feature, remove the menu entry and route together. Preserve orders, tenders and append-only shift records.

### 2026-12-28 · Stage 11, abandoned carts

- Limit reminders to one per browser cart. Require a separate unchecked opt-in with a mobile number. Simulate delivery inside the private cart. Clear the number and consent on cancellation, emptying, checkout or delivery.
- Start a two-hour delay on consent and restart it on quantity changes. Respect 21:00–09:00 in the business time zone plus the configured follow-up quiet hours. Recheck at execution so changes in policy or clock cannot bypass quiet hours.
- Use the cart revision for the outbox key under the existing business lock. Only the cart ID and revision enter the queue. This invalidates stale work without depending on timestamp order. Allow the buyer to cancel from an older tab.

### 2026-12-28 · Stage 11, storefront

- Serve a single selected branch per business. Reuse business.edit for publication and pricing from the branch. The store uses plain text, three fixed themes and no buyer scripts. Quarantined files stay private.
- Keep the storefront on a separate HTTPS host during development. An enabled shop uses a slug below CRM_STORE_URL or a proved domain. A pending challenge reserves nothing. Serialize proof across stores and resellers by domain. Use the existing TXT format and a server-side simulator. Real DNS and certificates remain outside this slice.
- Issue host-only secure cookies. Only the cart token hash is stored. The latest receipt stays available in the same browser for 30 days. The customer can return to the test bank from that receipt. No cross-device recovery or reminders here.
- The selected branch determines stock, prices and collection. Store orders are assigned to an active owner. Recheck the displayed total and revision before holding stock. A retry returns the existing order without issuing another payment.

### 2026-12-28 · Stage 11, shipping

- Each branch has its own list of zones. A city or neighbourhood belongs to at most one active zone at that branch. Staff choose the zone explicitly when entering an order. Free-form addresses are insufficient for automatic matching. Keep the shop rate and the existing manual charge for other destinations.
- The existing price.change right controls rates. The server checks the order branch, the currency and the current rate. As with the shop setting, the free threshold includes equality and uses the goods subtotal before discounts and tax. A change to a draft's price needs a fresh decision. A placed order keeps its fee even after a zone is archived.
- Collect a confirmed pickup at its branch with no fee or parcel. For shipping, one parcel per order is enough here. The manual service accepts a supplied code or issues a local one. The simulator uses a TEST prefix. Neither contacts a carrier. Print the barcode from its stored code and fetch the address only with fresh order and contact permissions.
- The order lock serializes each change. A document key deduplicates preparation. A transition key and a monotonically increasing position on each parcel order its immutable events independently of clocks and ids. Staff can search by code within their order access. Buyer-facing tracking belongs to later slices.

### 2026-12-27 · Stage 11, tables

- A shop will use a separate CRM_STORE_URL or a proved buyer-facing domain. A pending challenge reserves nothing. Until slice 4 adds the shared reseller claim and proof path, PostgreSQL refuses every shop proof. Business copies omit challenge and proof. No proxy lookup or public route is live.
- Keep the existing Cart, Order and inventory. Sales have a per-business key independent of receipt number. Keep the current nonnegative stock checks until the conflict service can account for shortages. Transfer approval and movements belong together in slice 2.
- A till is the physical drawer. Each shift fixes its currency. Cash in is positive, cash out negative and a closing marker moves zero. Store the count separately. Allocate positions under the parent lock in the writing service. An entry key identifies one payment component. Parcel events also have explicit positions.
- Restrict new tables to the tenant role with column-specific changes. Keep support out until there is an explicit support use case. No service permissions are added in this slice.

### 2026-12-28 · Stage 11, branches

- A branch uses one sales warehouse. Derive it from the branch on the authorized customer, order or conversation. Never take an independent warehouse id from a browser. Keep the existing default for imports. An empty branch has zero free pieces. Create its shelf on the first write under the business lock.
- A branch price overrides a variant's base price before discounts, tax and shipping. Zero is a valid price. Only the existing price.change permission can set it. Reset by soft deletion and keep the version so a stale tab cannot overwrite a new price. The global price editor still edits base prices.
- The requester needs stock.edit at both ends. Another owner, manager or branch manager with stock.edit at the source approves or refuses. Dispatch is atomic with approval. At the destination a person with stock.edit counts the delivery once. A missing unit stays on the transfer as a shortage. Each received unit takes the cost recorded at dispatch.
- Order transitions by state and version under the business lock. Request keys identify the requester, route and quantities. Ledger keys identify a line and direction. Neither clock nor id determines whether a step can run. A branch with pieces, reservations or open transfers stays open.

### 2026-12-30 · Stage 11, commerce review

- Compare a repeated POS payment with the sold basket revision and original sale lines in the drawer. Do not quote again after prices or stock have changed. A deposit or withdrawal key identifies one shift, direction and signed amount. Refuse conflicting retries and leave the ledger untouched.
- Measure decoded document bytes and resource requests on the test storefront in Chromium. Keep the small fixture under 32 KiB per HTML document with no extra resources. This budget leaves room for copy changes while catching a bundled client or large embedded payload. Keep the one-time inquiry code out of review screenshots.
- In the worker test helper, expire only the observed attempt in its expected state. A pending retry can be claimed between a poll and its SQL update. Only the explicit process-death test may shorten a processing lease. Production leases and the retry ceiling stay unchanged.

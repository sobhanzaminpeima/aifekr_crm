# AIFekr CRM

Persian-first, multi-tenant CRM. It is under construction: see `docs/PROGRESS.md`.

## You need

- Git and Node.js 24 or newer
- Docker with Compose v2:
  - **Linux:** Docker Engine with the Compose plugin
  - **Mac:** Docker Desktop
  - **Windows:** Docker Engine inside WSL 2, in the default distribution, usable without `sudo`. Docker Desktop works too.

The three local services use up to about 770 MB of memory.

## First run

The commands are the same everywhere. On Windows, run them in PowerShell or Git Bash, not inside WSL.

```
git clone -b develop https://github.com/sobhanzaminpeima/aifekr_crm.git
cd aifekr_crm
npm ci
cp .env.example .env
npm run services:up
npm run db:setup
npm run db:migrate
npm run db:seed
npm run dev
```

`npm run dev` runs the application and the worker together; Ctrl+C ends both. Open http://127.0.0.1:3100. The values in `.env.example` are for local use only. Never commit `.env`.

## Checks

```
npm run verify
npx playwright install --only-shell chromium
npm run e2e
```

`verify` runs types, lint, unit tests, integration tests and the build. The integration tests need the services and `db:setup`, and fail without them. They use only the database `aifekr_crm_test`, which they empty at every run. The browser has to be installed only once; on Linux add `--with-deps` if it does not start.

The page `/showcase` shows all components with their states. `npm run dev` always has it. A production build has it only with `CRM_SHOWCASE=on`; `npm run e2e` sets this itself and saves pictures of the page in `test-results/look`.

## Other commands

| Command | Use |
| --- | --- |
| `npm run services:status` | show the services |
| `npm run services:down` | stop the services and keep their data |
| `npm run db:setup` | make or repair the database roles and the databases |
| `npm run db:migrate` | apply new migrations and generate the Prisma client |
| `npm run db:seed` | add invented data, safe to repeat |
| `npm run db:new -- add_contacts` | write a new migration from `prisma/schema.prisma`, without applying it |
| `npm run format` | repair the format of the code |
| `npm run build`, then `npm run start` and `npm run start:worker` | run the production build on this computer |
| `npm run worker:health` | exit code 0 when the worker on this computer is alive |
| `npm run dead-events` | show the events that failed at every attempt; `-- retry <id>` or `-- retry all` tries them again |
| `npm run keys:rotate` | wrap all data keys with the current master key, see below |

## Database

| Role | Use |
| --- | --- |
| `crm_owner` | owns the tables and runs migrations |
| `crm_app` | the application and the worker; sees only the business it works for |
| `crm_platform` | the super admin; no customer data |
| `crm_definer` | nobody signs in as it; owns the few functions that look over all businesses |

- Business data is reached only through `withTenant()` of `@/lib/db`. A lint rule refuses other ways.
- To add a table: change `prisma/schema.prisma`, run `db:new`, and add to the new file the row-level security and grants, as in `prisma/migrations/20261222230100_security`. Then add the table to `tests/support/isolation-registry.ts`; without that the isolation test fails.
- `db:new` compares with the database `aifekr_crm_shadow`, which `db:setup` makes. So `crm_owner` needs no right to create databases.
- On a server, run `npx tsx tools/db-setup.ts` once, without `--dev`, and `npx prisma migrate deploy` for each release. The administrator and owner addresses never belong in the environment of the application.

## Worker

- **Work of one business** is an outbox event: `enqueue()` saves it in the transaction of the change, and the worker claims it from PostgreSQL. A handler is one `defineEvent()` in `src/worker/events.ts`, with a queue of `src/worker/queues.ts`. Each queue has its own places, and businesses take turns.
- **Work of the platform on a schedule** is a job in `src/worker/jobs.ts`. BullMQ runs it from Redis.
- Only the outbox decides about another attempt of an event: 10 attempts, with a wait from 10 seconds to 1 hour, then the event is dead and stays until a person tries it again. An event can arrive twice, so a handler uses its `idempotencyKey`.
- On SIGTERM the worker finishes its events for up to 20 seconds. Give a container at least 35 seconds to stop. When a worker dies, others take its events after the lease of the queue.
- On a server run `node dist/worker.js`, and in a container `node dist/worker-health.js` as its health check.

`/api/health/live` says that the web process runs. `/api/health/ready` answers 503 when the database, Redis or the storage is down.

The log is JSON on the standard output. It hides phone, card and national numbers, email addresses, tokens and fields with a secret name. `src` must not use `console`.

## Encryption keys

`encrypt()` and `decrypt()` of `@/lib/crypto` protect secrets of a business with its own data key. The database keeps data keys only wrapped with the master key `CRM_MASTER_KEY`. Production refuses the example key; only `npm run start` and `npm run start:worker` allow it, so a server must start `node tools/next.mjs start` and `node dist/worker.js` directly.

**Keep the master key in a second safe place, not beside the database backups. Without it all stored secrets are lost.**

To change it:

1. Make a new key with a new name, as `.env.example` shows. Add it to `CRM_MASTER_KEYS_READONLY` and restart every process, so that all can read it.
2. Put the new key in `CRM_MASTER_KEY` and the old one in `CRM_MASTER_KEYS_READONLY`. Restart every process.
3. Run `npm run keys:rotate`, or `node dist/rotate-master-key.js` on a server. It can stop at any point and run again.
4. When it says that no data key needs an older master key, remove the old key from the environment. Keep it in the safe place as long as database backups from before step 3 exist.

## If something fails

- **"The environment is not correct"**: the message names each wrong variable; `.env.example` explains it.
- **A service does not answer on Windows**: WSL may have stopped. Run `npm run services:up` again.
- **PostgreSQL refuses the password** of `postgres`: it keeps the password of its first start. Put the old one back in `.env`. For the `crm_` roles, run `npm run db:setup` again.

Local ports: application 3100, browser tests 3110, PostgreSQL 15432, Redis 16379, storage 19000.

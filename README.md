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

Open http://127.0.0.1:3100. The values in `.env.example` are for local use only. Never commit `.env`.

## Checks

```
npm run verify
npx playwright install --only-shell chromium
npm run e2e
```

`verify` runs types, lint, unit tests, integration tests and the build. The integration tests need the services and `db:setup`, and fail without them. They use only the database `aifekr_crm_test`, which they empty at every run. The browser has to be installed only once; on Linux add `--with-deps` if it does not start.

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
| `npm run build`, then `npm run start` | run the production build |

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

## If something fails

- **"The environment is not correct"**: the message names each wrong variable; `.env.example` explains it.
- **A service does not answer on Windows**: WSL may have stopped. Run `npm run services:up` again.
- **PostgreSQL refuses the password** of `postgres`: it keeps the password of its first start. Put the old one back in `.env`. For the `crm_` roles, run `npm run db:setup` again.

Local ports: application 3100, browser tests 3110, PostgreSQL 15432, Redis 16379, storage 19000.

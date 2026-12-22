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
npm run dev
```

Open http://127.0.0.1:3100. The values in `.env.example` are for local use only. Never commit `.env`.

## Checks

```
npm run verify
npx playwright install --only-shell chromium
npm run e2e
```

`verify` runs types, lint, unit tests, integration tests and the build. The integration tests need the services, and fail if they are down. The browser has to be installed only once; on Linux add `--with-deps` if it does not start.

## Other commands

| Command | Use |
| --- | --- |
| `npm run services:status` | show the services |
| `npm run services:down` | stop the services and keep their data |
| `npm run format` | repair the format of the code |
| `npm run build`, then `npm run start` | run the production build |

## If something fails

- **"The environment is not correct"**: the message names each wrong variable; `.env.example` explains it.
- **A service does not answer on Windows**: WSL may have stopped. Run `npm run services:up` again.
- **PostgreSQL refuses the password**: it keeps the password of its first start. Put the old one back in `.env`.

Local ports: application 3100, browser tests 3110, PostgreSQL 15432, Redis 16379, storage 19000.

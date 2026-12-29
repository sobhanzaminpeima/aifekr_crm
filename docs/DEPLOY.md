# Repository and deployment

- Repository: https://github.com/sobhanzaminpeima/aifekr_crm.git
- Product address: https://crm.aifekr.com

## Branches
| Branch | Use | Who moves it |
| --- | --- | --- |
| `develop` | daily work; pushed after every passed stage with `node tools/push.mjs` | autopilot |
| `main` | what runs for customers | only after the owner's approval of a release |

The repository is public by the owner's decision, so every commit is written as if a competitor reads it. No secret, customer data, database, real price of a private contract or open security weakness goes into Git; keep those in `docs/private/`, which Git ignores. The push script refuses secrets, private files, a wrong branch, a wrong address and uncommitted work. Never go around it and never force a push.

## Environments
| Environment | Address | When | Data |
| --- | --- | --- | --- |
| Local | this computer | from stage 01 | invented |
| Preview | a separate protected address, not in search engines | optional, from stage 02 | invented |
| Production | crm.aifekr.com | first time after stage 07 | real |

## Where to read what
`docs/RUNBOOK.md` has every command: install, release, go back, watch, restore. `docs/SECURITY-FACTS.md` has limits, keys, data and logs. `docs/plans/07-evidence.md` says what was tried and what was not.

## What the server needs
Two web processes, one worker, PostgreSQL, Redis, S3-compatible storage, HTTPS, and backup outside this server. A simple web hosting plan without a permanent worker, PostgreSQL and Redis is not enough; a VPS or a service with all of these is needed. The server for aifekr.com may be used only if the CRM gets its own system user, processes, database, keys and limits; a separate server is better.

**Measured** on 2 virtual processors with 3 GB of memory that carried all parts at once: 500 sign-ins within a minute and 1,000 active people with 95 % of the answers under one second and no error. Above about 125 requests a second the waiting time rises quickly. So 4 processors and 8 GB are the least for the pilot. PostgreSQL is what fills up first.

**What fails alone:** with one server the server itself, its disk, PostgreSQL, Redis, the proxy and the line of the provider. Two websites and a worker protect only against the fall of one program and make releases without interruption possible. The copies outside the server give the data back within minutes to hours, they do not keep the site open. The way to several machines is in `docs/RUNBOOK.md`, section 11.

## How a release works
1. The gate has passed and the owner has tried the preview.
2. Autopilot prepares: list of changes, database changes, risk, rollback. It asks for approval.
3. After approval: merge `develop` into `main` with a pull request and passing CI, tag the version.
4. Build the image once in CI, then run that same image on the server. Secrets live only on the server or in the CI secret store.
5. Backup and restore check, database change, start the new version beside the old, health and sign-in check, move traffic, watch for 30 minutes.
6. If a check fails, go back to the previous image. Database changes always allow this.

## One-time preparation in stage 07
Server hardening, key-only access, firewall, containers, certificate for crm.aifekr.com, outside monitoring, backup, deployment key with the least rights. Give the owner exact DNS values to enter; do not change DNS. Write every command in `docs/RUNBOOK.md`.

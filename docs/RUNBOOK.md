# Runbook

Every command to install, release, watch and restore the CRM. All of it was tried on a developer's computer with invented data (`docs/plans/07-evidence.md`). Nothing here was run on a public server: that needs the owner's written approval first.

`HOME_CRM` below is the folder with the settings, outside the repository, readable only by the person who runs the server. In the examples: `/srv/crm`.

## 1. What runs
| Part | Image | Work | If it stops |
| --- | --- | --- | --- |
| `proxy` | `caddy` | HTTPS, certificate, spreads visitors over the websites | nobody reaches the site |
| `web1`, `web2` | `crm-app` | the website and `/admin` | the other one goes on |
| `worker` | `crm-worker` | messages, imports, reports, alerts | work waits and is done later |
| `postgres` | `postgres` | all data | the site shows an error; restore within the time below |
| `redis` | `redis` | queues of jobs, no data that exists only there | jobs wait; events stay in the database |
| `storage` | `versitygw` | files of the businesses | files cannot be opened |
| `copies` | `crm-copies` | copies everything into another storage | alert after 30 minutes |
| `checker` | `crm-copies` | restores the newest copy every week | alert after 8 days |

Only `proxy` listens to the outside. The data parts are in a network without a way out.

## 2. Prepare a server (once, needs the owner)
1. A server with at least 4 processors, 8 GB of memory and 80 GB of disk, in the region of the customers' data. Two processors carried the target of the load test with nothing left over.
2. A new system user for the CRM. Sign-in only with keys: `PasswordAuthentication no`, `PermitRootLogin no`. Automatic security updates of the system.
3. Firewall: 443 and 80 from everywhere, 22 only from known addresses, nothing else. Docker opens ports past `ufw`, so set the rules at the provider too.
4. Docker Engine with the compose plugin, Node 24 for the two scripts, an encrypted disk.
5. Another storage for the copies: **another provider or at least another account and place**, S3-compatible, with versions and *object lock* for 35 days in compliance mode, so that not even we can delete a copy. A rule that removes old versions after 400 days. Its key may read, write and list this one bucket.
6. DNS, entered by the owner: `crm.aifekr.com` A → address of the server (and AAAA, if it has one); CAA `0 issue "letsencrypt.org"`. Lower the TTL to 300 one day before.

## 3. Install
```bash
git clone https://github.com/sobhanzaminpeima/aifekr_crm.git && cd aifekr_crm && git checkout <approved tag>
for part in app worker copies build; do docker build --target $part --tag crm-$part:<version> .; done
node ops/pilot/setup.mjs /srv/crm https://crm.aifekr.com <version>
```
`setup.mjs` makes random passwords, the master key and the key pair of the copies. It lists the settings that a person must fill in: the storage of the copies, `CRM_ADMIN_ADDRESSES`, and the address that takes alerts.

**Before anything else**, put two things into the password manager of the company and on paper in a safe: `CRM_MASTER_KEY` from `settings.env`, and the whole file `copies.age`. Without the first no secret opens again, without the second no copy.

```bash
node ops/pilot/release.mjs /srv/crm first <version>
```
Then the first person of the platform, in a terminal with nobody behind you:
```bash
docker compose --env-file /srv/crm/settings.env -f ops/pilot/compose.yaml run --rm tools npx tsx tools/first-owner.ts
```
Add a second owner in `/admin` on the same day. One person alone cannot get back in after losing a phone (section 9).

## 4. Release and go back
```bash
node ops/pilot/release.mjs /srv/crm <new version>
node ops/pilot/release.mjs /srv/crm status
```
The script changes the database first (only additions, the running version goes on), then `web1`, `web2`, `worker` and the copies, one after the other. A website counts as working when it reaches its services and shows the sign-in. If a part does not work, everything goes back to the version before by itself, and the script ends with an error.

To go back later, give the older version: `release.mjs /srv/crm <older version>`. The database stays as it is, because each version also works with the tables of the next one. A `rollback.sql` next to each migration exists for the case that a change of the tables must really go; run it only with both versions stopped and after a fresh copy.

After a release watch `/admin` → «سامانه» for 30 minutes.

## 5. Watch
- **Inside:** the worker looks every minute at the database, Redis, storage, failed jobs, waiting events, channels, the model, the disk, errors, attacks on the sign-in and the copies. It tells people of the platform in `/admin`, and sends the same alert signed to `CRM_ALERT_URL`.
- **Outside:** `tools/outside-monitor.mjs` on another computer, every minute. A server that is down cannot tell you so itself.
  ```bash
  * * * * * cd /opt/monitor && CRM_WATCH_URL=https://crm.aifekr.com CRM_ALERT_URL=… CRM_ALERT_SECRET=… node outside-monitor.mjs >> monitor.log 2>&1
  ```
- The receiver of `CRM_ALERT_URL` must check the signature: `X-CRM-Signature` is the HMAC-SHA256 of `<X-CRM-Time>.<body>` with `CRM_ALERT_SECRET`. `ops/pilot/receiver.mjs` shows how.
- `/status` shows customers in Persian and English what works.

| Alert | Look first |
| --- | --- |
| `site_down`, `page_down` | `release.mjs … status`, then `docker compose logs --since 10m web1 web2 proxy` |
| `redis_down`, `storage_down` | the same for that part; disk full? |
| `jobs_failed`, `events_dead` | `/admin` → «سامانه»; `node dist/dead-events.js` in the worker lists them, `retry <id>` tries again |
| `channel_failed`, `channel_late` | the state page of the provider, then the token of the channel |
| `disk_low` | section 8 |
| `backup_*`, `files_failed`, `wal_late` | `docker compose logs --since 2h copies`; is the other storage reachable? |
| `drill_failed`, `drill_late` | `docker compose logs checker`, the reason is in `/admin` → «پشتیبان‌ها». Until the next good test there is no proven copy: make a new one with section 6 |
| `sign_in_attack` | `/admin` → «امنیت»; limits hold by themselves; section 10 if accounts were entered |

## 6. Copies
- Every change of the database leaves the server within about one minute. A whole copy each night, files every hour. Everything is sealed with the public key before it leaves: the server that writes copies cannot open them.
- Kept: 35 days, and the first of each month for 12 months. Every moment of the last 35 days can be restored. A deleted business disappears from the copies when they expire, after 12 months at the latest.
- The three copies: the disk of the server, the locked storage at the other provider, and once a month an export of the newest whole copy to a disk in the office (download the folder `base/<name>` and `copies.age` separately).
- By hand, for example before a risky change: `docker compose … exec copies node dist/copies.js base`. Test now: `docker compose … exec checker node dist/copies.js drill`.

`CRM_COPIES_SCOPE=live` only when real customers are on the server. Until then `/admin` marks every proof as a test.

## 7. Restore the whole platform
Aim: at most 15 minutes of data lost, back within 4 hours.

1. **Stop the old server** or cut it off, so that two do not work at the same time.
2. A new server (section 2) with the same version of the images. Copy `settings.env` and `copies.age` from the password manager into a new folder. Remove the line `CRM_PGDATA`, if there is one.
3. ```bash
   node ops/pilot/release.mjs /srv/crm restore <version>                       # as far as the changes go
   node ops/pilot/release.mjs /srv/crm restore <version> 2026-12-26T09:15:00Z  # or just before a mistake
   ```
   It refuses a server that has a version already. The time is in UTC, and the clock that counts is the one of the old server, so take a few seconds before the mistake. The command checks every part of the copy, brings the database to the moment, puts the files back, and holds back everything that was waiting to go out: events become *failed*, messages *not known whether sent*, mass actions stop, and everybody signs in again. Then it starts all parts. **Nothing is sent, paid or done by an agent because of a restore.**
   It prints the time of the last change that is in the restored database. **Compare it with the moment you wanted.** Was it the wrong moment? Empty the new server (`docker compose … down -v`, remove the files `version` and the line `CRM_PGDATA`) and restore again with another time: the copies still have everything.
4. Compare the numbers in `/admin` with the last known ones, sign in, open one customer and one file.
5. Look at the held-back events (`/admin` → «سامانه») and send only what really did not go out. A business that was deleted for good after the moment of the copy is there again: delete it again. So write down the id and day of each such deletion outside this server.
6. Change DNS to the new address, tell the customers from which moment work is missing, make a new whole copy (section 6).

One business that lost data does not need this: its owner restores it from its own copy in «تنظیمات» → «داده‌ها» without touching anybody else.

## 8. Usual work
- **Disk:** `docker image prune -f` removes images without a name; then remove old versions, but keep the last two. When the copies stand still, PostgreSQL keeps at most 4 GB for them and then gives up the row of changes. The program notices and makes a new whole copy.
- **Change the master key:** put a new key into `CRM_MASTER_KEY`, the old one into `CRM_MASTER_KEYS_READONLY`, release the same version again, then `docker compose … exec worker node dist/rotate-master-key.js`. Keep the old key until the oldest copy that needs it has expired (12 months).
- **Change a password of the database:** change it in `settings.env`, then `docker compose … run --rm tools npx tsx tools/db-setup.ts`, then release the same version again. At once after somebody with access has left.
- **Change the key of the copies:** a new pair with `age-keygen`; keep the old secret key for 12 months.
- **Delete a business for good** after its waiting time: `docker compose … run --rm tools npx tsx tools/erase-business.ts <id of the request>` shows the plan, and the same with `--for-good` carries it out. It refuses before the waiting time is over and without our approval.
- **Updates:** weekly look at the alerts of Dependabot and the image scan. A critical weakness that can be reached from outside: within 48 hours; high: 7 days; medium: 30 days; low: with the next release.

## 9. Somebody cannot sign in
- **A customer lost the phone, not the number:** a new SIM card for the same number is enough. With a second factor switched on they also need one of the recovery codes.
- **A customer lost the number:** «ورود» → «به شماره‌ام دسترسی ندارم» with a recovery code and a new number. It waits 72 hours and warns the old number.
- **A member of a business has neither:** an owner of the business hands the work over, removes the member and invites the new number.
- **The only owner of a business has neither:** the product has **no way**, on purpose no secret one, and support cannot open one. So on the first day of each pilot customer make sure of two things: the recovery codes are printed, and there is a second owner. Whoever asks on the phone for an exception gets the same answer.
- **A person of the platform lost the second factor:** a recovery code. Without one, another owner takes the access away and adds the person again. There is no way around it, also not for the developer.
- **The owner of the platform lost everything:** the emergency account. Make it in `/admin` → «همکاران» on the first day: a second owner marked as emergency, whose passkey and recovery codes lie in a safe that two people can open. Its use alerts everybody. Without it and without a second owner nobody can get into `/admin` again; the site for customers goes on.

## 10. Something bad has happened
1. **Contain:** take the way in away: `docker compose … stop web1 web2` in the worst case, or suspend the business or person in `/admin`. Do not delete anything.
2. **Keep evidence:** `docker compose … logs --timestamps > /srv/crm/incident-<date>.log`, make a whole copy now, write down times and who did what.
3. **Change the keys** that may be known: database passwords, keys of the storages, `CRM_ALERT_SECRET`, tokens of channels, then the master key (section 8). End all sessions: the third part of `ops/pilot/after-restore.sql`.
4. **Recover:** a known good version, if needed section 7 with a time before the event.
5. **Tell:** the owner at once; affected customers in plain words with what happened, which data, what we did and what they should do. The lawyer decides about legal duties. For people in the EU the authority must know within 72 hours.
6. Within a week: write down the cause and what now prevents it.

## 11. One server, and more
What fails alone on one server: the server itself, its disk, PostgreSQL, Redis, the proxy, the internet line of the provider. A fall of any of them stops the site until it is repaired or restored (section 7). Say so to customers who ask.

The way to more, in the order of use:
1. **PostgreSQL** to a managed service with a standby that takes over, in the same region. Set the addresses with `?sslmode=verify-full`. It must allow a role with `REPLICATION`, or its own copies replace the part `copies` and the restore test is made anew.
2. **Files** to the storage of a provider: `CRM_S3_ENDPOINT` with `https://`. **Redis** to a managed one: `rediss://`.
3. **Two or more servers with websites** behind the load balancer of the provider (`CRM_PROXY_HOPS=2`), one or more workers on another. Nothing is kept on a website: sessions are in the database and files in the storage. All use the same image, because it holds the key of the server actions.
4. From about 60 processes on, a connection pooler in transaction mode in front of PostgreSQL. `withTenant()` sets the business inside each transaction and works with it.
5. A protection against floods and a web firewall of the provider in front, if the region has one.

## 12. The load test
```bash
docker compose … run --rm -T -v "$PWD/ops/load:/app/ops/load:ro" -e CRM_SMS=log -e CRM_ALLOW_EXAMPLE_KEY=yes tools npx tsx ops/load/data.ts > people.json
NODE_EXTRA_CA_CERTS=root.crt node ops/load/run.mjs <settings> people.json 500x1000x60
```
Only on a rehearsal at `https://localhost`: both programs refuse anything else.

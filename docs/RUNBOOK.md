# Runbook

Every command to install, release, watch and restore the CRM. All of it was tried on a developer's computer with invented data (`docs/plans/07-evidence.md`). Nothing here was run on a public server: that needs the owner's written approval first.

`/srv/crm` in the examples is the folder with the settings, outside the repository, readable only by the person who runs the server. Where a command begins with `docker compose …`, the dots stand for this, given in the folder of the repository:
```bash
docker compose --env-file /srv/crm/settings.env -f ops/pilot/compose.yaml
```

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
5. Another storage for the copies: **another provider or at least another account and place**, S3-compatible, with versions and *object lock* for 35 days in compliance mode, so that not even we can delete a copy. A rule that removes old versions 40 days after they became old. Its key may read, write, list and delete in this one bucket: a deletion only hides a copy for these 40 days.
6. DNS, entered by the owner: `crm.aifekr.com` A → address of the server (and AAAA, if it has one); CAA `0 issue "letsencrypt.org"`. Lower the TTL to 300 one day before.

## 3. Install
```bash
git clone https://github.com/sobhanzaminpeima/aifekr_crm.git && cd aifekr_crm && git checkout <approved tag>
for part in app worker copies build; do docker build --target $part --tag crm-$part:<version> .; done
node ops/pilot/setup.mjs /srv/crm https://crm.aifekr.com <version>
```
`setup.mjs` makes random passwords, the master key and the key pair of the copies. It lists the settings that a person must fill in: the storage of the copies, `CRM_ADMIN_ADDRESSES`, and the address that takes alerts. With 8 GB of memory or more also add `CRM_WEB_MEMORY=1g`, `CRM_WORKER_MEMORY=1g`, `CRM_HEAP_MB=768`, `CRM_PG_MEMORY=2g` and `CRM_PG_BUFFERS=512MB`. The smaller values without them carry one business with up to 50,000 customers.

**Before anything else**, put two things into the password manager of the company and on paper in a safe: `CRM_MASTER_KEY` from `settings.env`, and the whole file `copies.age`. Without the first no secret opens again, without the second no copy.

```bash
node ops/pilot/release.mjs /srv/crm first <version>
```
Then the first person of the platform, in a terminal with nobody behind you:
```bash
docker compose … run --rm tools npx tsx tools/first-owner.ts
```
Add a second owner in `/admin` on the same day. One person alone cannot get back in after losing a phone (section 9).

## 4. Release and go back
```bash
node ops/pilot/release.mjs /srv/crm <new version>
node ops/pilot/release.mjs /srv/crm status
```
The script changes the database first (only additions, the running version goes on), then `web1`, `web2`, `worker` and the copies, one after the other. A website counts as working when it reaches its services and shows the sign-in; the copies when they reach the database and the other storage and the key fits. If a part does not work, everything goes back to the version before by itself, and the script ends with an error.

To go back later, give the older version: `release.mjs /srv/crm <older version>`. The database stays as it is, because each version also works with the tables of the next one. A `rollback.sql` next to each migration exists for the case that a change of the tables must really go; run it only with both versions stopped and after a fresh copy.

After a release watch `/admin` → «سلامت سیستم» for 30 minutes.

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
| `jobs_failed`, `events_dead` | `/admin` → «سلامت سیستم»; `docker compose … exec worker node dist/dead-events.js` lists them, with `retry <id>` it tries one again, with `close <id>` it ends one |
| `channel_failed`, `channel_late` | the state page of the provider, then the token of the channel |
| `disk_low` | section 8 |
| `backup_*`, `files_failed`, `wal_late` | `docker compose logs --since 2h copies`; is the other storage reachable? |
| `drill_failed`, `drill_late` | `docker compose logs checker`, the reason is in `/admin` → «نسخه‌های پشتیبان». Until the next good test there is no proven copy: make a new one with section 6 |
| `sign_in_attack` | `/admin` → «امنیت»; limits hold by themselves; section 10 if accounts were entered |

## 6. Copies
- Every change of the database leaves the server within about one minute. A whole copy each night, files every hour. Everything is sealed with the public key before it leaves: who breaks into the part `copies` or into the other storage cannot open them. Who rules the whole server can, because `checker` has the secret key there. To avoid that too, `checker` has to run on a second computer with a private way to the database. That is not prepared yet.
- Kept: 35 days, and the first of each month for 12 months. Every moment of the last 35 days can be restored, and of the older ones the moment of the copy itself. A deleted business disappears from the copies when they expire, with the 40 days of the old versions after 14 months at the latest.
- The three copies: the disk of the server, the locked storage at the other provider, and once a month an export of the newest whole copy to a disk in the office (download the folder `base/<name>` and `copies.age` separately).
- By hand, for example before a risky change: `docker compose … exec copies node dist/copies.js base`. Test now: `docker compose … exec checker node dist/copies.js drill`.

`CRM_COPIES_SCOPE=live` only when real customers are on the server. Until then `/admin` marks every proof as a test.

## 7. Restore the whole platform
Aim: at most 15 minutes of data lost, back within 4 hours. Files are copied once an hour, so of the last hour the row of a file can be back and the file itself not. The command counts them.

1. **Stop the old server** or cut it off, so that two do not work at the same time.
2. A new server (section 2) with the same version of the images. Copy `settings.env` and `copies.age` from the password manager into a new folder. Remove the line `CRM_PGDATA`, if there is one.
3. ```bash
   node ops/pilot/release.mjs /srv/crm restore <version>                       # as far as the changes go
   node ops/pilot/release.mjs /srv/crm restore <version> 2026-12-26T09:15:00Z  # or just before a mistake
   node ops/pilot/release.mjs /srv/crm restore <version> 20260901T230004Z      # or one old copy, by its name
   ```
   It refuses a server that has a version already. The time is in UTC, and the clock that counts is the one of the old server, so take a few seconds before the mistake. The command checks every part of the copy, brings the database to the moment, and before anything else holds back what was waiting: events become *failed*, messages *not known whether sent*, mass actions, changes of a number and open visits of support end, and everybody signs in again. Then it puts the files back and starts the websites and the worker. **Nothing is sent, paid or done by an agent because of a restore.** If it stops in the middle, give the same command again; no other command starts this server before it is finished.
   It prints the time of the last change that is in the restored database. **Compare it with the moment you wanted.** Was it the wrong moment? Empty the new server (`docker compose … down -v`, remove the files `version` and `restore.json` and the line `CRM_PGDATA`) and restore again with another time: a restored server writes nothing into the copies, so they still have everything.
4. Compare the numbers in `/admin` with the last known ones, sign in, open one customer and one file.
5. **Is this the real server from now on?** Then `node ops/pilot/release.mjs /srv/crm take-over`: it writes the copies from this moment, begins with a new whole one, and the old server stops writing if it ever comes back. For a rehearsal leave this out. Until then the alert `wal_late` is right.
6. Look at the held-back events: `docker compose … exec worker node dist/dead-events.js`. `retry <id>` for each that really did not go out, then `close restored` for the rest. The button in `/admin` does not touch them.
7. What was taken away after the moment of the copy is there again. Go through it with the list of the last days: people removed from a business or from the platform, invitations taken back, recovery codes used. A business that was deleted for good: delete it again with `--asked-again` (section 8). So write down the id and day of each such deletion outside this server.
8. The keys of the public API are revoked by the restore: tell the businesses that use them to make new ones. Look at the automations that are on, and at subscriptions in their days of grace: payments after the moment of the copy are missing, so compare `/admin/money` with the account at the bank before a plan ends.
9. Change DNS to the new address and tell the customers from which moment work is missing.

Once every three months rehearse this on another computer, one time in the year with the name of an old copy.

One business that lost data does not need this: its owner restores it from its own copy in «راهنمای شروع و گزارش هفتگی» → «نسخه‌ها، خروجی کامل و حذف کسب‌وکار» without touching anybody else.

## 8. Usual work
- **Disk:** `docker image prune -f` removes images without a name; then remove old versions, but keep the last two. When the other storage does not answer, at most 2 GB of changes wait in the folder of `copies` and 4 GB more in the database. Then the database gives up the row of changes, and the program makes a new whole copy as soon as it can. So keep 10 GB free.
- **Change the master key:** put a new key into `CRM_MASTER_KEY`, the old one into `CRM_MASTER_KEYS_READONLY`, release the same version again, then `docker compose … exec worker node dist/rotate-master-key.js`. Keep the old key until the oldest copy that needs it has expired (14 months).
- **Change a password of the database:** change it in `settings.env`, then `docker compose … run --rm tools npx tsx tools/db-setup.ts`, then release the same version again. At once after somebody with access has left. The one of the superuser (`CRM_POSTGRES_PASSWORD`) first inside: `docker compose … exec -u postgres postgres psql -c '\password'`, then in `settings.env`.
- **Change the key of the copies:** a new pair with `age-keygen`; the public part into `CRM_COPIES_RECIPIENT`, the secret one on top of the old one in `copies.age`, because the older copies need that for 14 months. Then release the same version again.
- **Delete a business for good** after its waiting time: `docker compose … run --rm tools npx tsx tools/erase-business.ts <id of the request>` shows the plan, and the same with `--for-good` carries it out. It refuses before the waiting time is over and without our approval. In a quiet hour, because no other business can write while it works. After a restore a request from before it also needs `--asked-again`: ask the owner first, unless the business had been deleted already.
- **Updates:** weekly look at the alerts of Dependabot and the image scan. A critical weakness that can be reached from outside: within 48 hours; high: 7 days; medium: 30 days; low: with the next release.

- **Close the program for a while:** `/admin` → «تنظیمات پلتفرم» → «بستن برای تعمیر». `/app`, `/partner` and the API and everything else after the sign-in close. `/admin`, payments, incoming messages and the work in the background go on; before work on the database stop the worker as well. It never opens by itself.
- **A domain of a reseller:** the reseller types it in «برند من», puts the shown TXT line and an address record that leads to this server into its DNS, and presses the check. The proxy then fetches the certificate at the first visit. Without the proof there is no certificate. `/partner` itself needs `CRM_PARTNER_DATABASE_URL`; without it the panel answers 404.

## 9. Somebody cannot sign in
- **A customer lost the phone, not the number:** a new SIM card for the same number is enough. With a second factor switched on they also need one of the recovery codes.
- **A customer lost the number:** «ورود» → «به شماره‌ام دسترسی ندارم» with a recovery code and a new number. It waits 72 hours and warns the old number.
- **A member of a business has neither:** an owner of the business hands the work over, removes the member and invites the new number.
- **The only owner of a business has neither:** the product has **no way**, on purpose no secret one, and support cannot open one. So on the first day of each pilot customer make sure of two things: the recovery codes are printed, and there is a second owner. Whoever asks on the phone for an exception gets the same answer.
- **A person of the platform lost the second factor:** a recovery code. Without one, another owner takes the access away and adds the person again. There is no way around it, also not for the developer.
- **The owner of the platform lost everything:** the emergency account. Make it in `/admin` → «همکاران پلتفرم» on the first day: a second owner marked as emergency, whose passkey and recovery codes lie in a safe that two people can open. Its use alerts everybody. Without it and without a second owner nobody can get into `/admin` again; the site for customers goes on.

## 10. Something bad has happened
1. **Contain:** take the way in away: `docker compose … stop web1 web2` in the worst case, or suspend the business or person in `/admin`. Do not delete anything.
2. **Keep evidence:** `docker compose … logs --timestamps > /srv/crm/incident-<date>.log`, make a whole copy now, write down times and who did what.
3. **Change the keys** that may be known: database passwords, keys of the storages, `CRM_ALERT_SECRET`, tokens of channels, then the master key (section 8). End all sessions: the three statements about sessions and codes at the end of `ops/pilot/after-restore.sql`, with `docker compose … exec -T -u postgres postgres psql -d aifekr_crm`.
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

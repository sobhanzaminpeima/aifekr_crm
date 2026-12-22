# Security, backup and reliability

No system is perfectly secure or never down. We reduce the chance, limit the damage, notice quickly and recover in a tested way. Never write "100% secure" or "never down" in the product.

## 1. Sign-in
- Customers and staff: phone code. Optional password and passkey. Super admin, platform staff and resellers: passkey or authenticator app required; SMS alone is not enough.
- Passwords: Argon2id with current recommended settings, at least 12 characters, password managers allowed, check against known leaked passwords without sending the password, no forced periodic change.
- Codes: random, hashed, short life, single use, limited attempts, limits per phone, device and address without letting an attacker lock out a real user.
- Sessions: opaque, rotating, HttpOnly, Secure, SameSite; device list, sign out everywhere, alert for a new device, shorter life for `/admin`.
- Phone-number change and account recovery have a waiting period, alert on old contacts, and stronger checks for owners.
- The same answer whether or not an account exists.

## 2. Data
- TLS everywhere, encrypted disks and backups. Integration keys, tokens and restricted fields are encrypted in the application with a separate data key, wrapped by a master key kept outside the database. Rotation is implemented and tested.
- Collect only what is needed. Retention settings, export and deletion. No real customer data in development or tests.
- Files: type and size check, malware scan, private storage, short signed links, separate download domain.

## 3. Application and server
- Follow the current OWASP ASVS level 2 as the checklist; record each item as pass, fail or not applicable.
- Protection against CSRF, XSS, injection, SSRF, open redirect, mass assignment and object-id guessing. Strict CSP and security headers.
- Dependency, secret and container scans in CI. Pinned versions and a routine for updates.
- Database, Redis and storage are never public. Separate accounts with least rights. Server access by key only, through a restricted route. `/admin` can be limited by address.
- Web firewall and DDoS protection in front of public addresses, if the chosen region's provider offers it.
- Alerts: many failed sign-ins, new admin device, permission change, mass export, use of support access, isolation test failure, unusual AI or SMS cost.
- An incident guide: contain, keep evidence, rotate keys, recover, inform customers, legal duties per region.
- An independent penetration test before public launch. An AI review does not replace it.

## 4. Backup for the platform
- Continuous database log archiving with point-in-time recovery, daily full backup, file storage versioning.
- At least three copies, one in another location and account, one that cannot be changed or deleted for its retention period. Encrypted; the key is kept separately and is itself recoverable.
- Starting targets: lose at most 15 minutes of data, be back within 4 hours. Adjust after measuring.
- Automatic weekly restore into an isolated environment with row counts, balances and sign-in test. A backup without a successful restore is shown as "not verified".
- Alert when a backup is late, small or failed. Keep 35 daily, 12 monthly copies as a starting value.
- Backups follow the data's region. Deleted businesses disappear from backups when those expire; tell the customer the period.

## 5. Backup for each business
- Automatic daily copy, kept 7 days on Basic, 30 on Professional, by agreement on Enterprise; Free can export by hand.
- The owner can export everything at any time as Excel and JSON with files. Export needs re-authentication, is encrypted, expires and alerts the owner.
- Restore is previewed first, into a separate copy: show what will be added, changed or lost. The owner chooses one record type or everything and approves. A new backup is made first.
- During restore, messages, payments, agents and automations are off, so nothing is sent twice. Issued invoices, payments and ledgers are never overwritten; differences become correcting entries.
- Restoring one business never touches another. Test this.
- Also: recycle bin for 30 days and undo for imports and agent actions, so that a full restore is rarely needed.

## 6. Many users at the same time
- At least two stateless web instances behind a load balancer and separate workers in production. Sessions and files are not on the web server.
- Connection pooler in transaction mode, compatible with `withTenant()`. Limits on connections, query time and request size.
- Separate queues: login codes, incoming messages, agents, campaigns, reports. A slow report or campaign cannot delay sign-in or messages.
- Fair use: one business cannot take all the workers, database time or AI capacity.
- When a part fails, the rest works: no AI → messages go to people; no SMS → fallback provider and passkey; no Redis → clear message, no lost orders; no provider → retry later.
- Starting load target before pilot: 500 sign-ins within one minute and 1,000 active users together, error rate under 0.1%, 95th percentile under one second for sign-in, excluding SMS delivery. Record the hardware. Then increase until it fails and record the limit.
- One web instance and one worker are killed during the test; nobody is signed out and no job is lost.
- Database failover or fast restore is documented and tested. If there is only one database server, say plainly that it is a single point of failure.
- Outside monitoring checks sign-in, message receipt and order every few minutes. Status page. Releases without interruption and with rollback.

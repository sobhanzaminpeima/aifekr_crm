# Stage 07 evidence

**Verdict: not ready for release (no-go).** Everything that can be built and tried without the owner is there and tried. What is missing needs an owner's decision, a contract or a real server; it stands in the list at the end. Nothing public was touched: no server, no DNS, no `main`, no real message, model, payment or customer.

**Where it was tried.** Apple M4 with 16 GB. All containers together ran in one virtual machine with **2 processors and 3 GB of memory**. The *rehearsal* below is the whole pilot on the production images behind HTTPS at `https://localhost:8443`, made from nothing by `ops/pilot/setup.mjs` and `ops/pilot/release.mjs`, with 40 invented businesses, 3,000 people and 10,000 customers. It is not a public preview environment and not a rented server.

## Acceptance
| Line of the stage | Result | Evidence |
| --- | --- | --- |
| Release and rollback practised on the preview environment | pass, on the rehearsal | First installation from nothing: 38 s. 07 → 06 → 07 under traffic: 976 requests, 0 errors, slowest 378 ms. A version that does not start: the first website failed, went back to the version before by itself, and the site stayed open. |
| Restore from a backup on a clean machine | pass, on an empty second set of volumes | 22 to 27 s until people can sign in. Counts equal those of the moment that was asked for: 40 businesses, 3,000 people, 10,000 customers, 10,000 tasks, while the first server had already lost 250 of each by a mistake. An old session is refused, a new sign-in with a code works, 50 customers show in the list. |
| All end-to-end tests pass on the production images | pass, 150 of 150 in 6 minutes | `CRM_E2E_IMAGE=crm-app:07 node tools/e2e.mjs` takes the program out of the image and runs it. The first run found that the web chat missed its styles in the image; `tests/unit/image.test.ts` watches this now. |
| A new person can follow the help from sign-up to the first answered message | pass, by a browser test | `help.spec.ts`: "a new person follows the help from the sign-up to the first answer". It does only what the help says. No real person has tried it. |
| An honest go or no-go list | below | |
| A deleted customer list comes back from the business's own copy while another keeps working unchanged | pass | `pilot.test.ts`: "brings back a deleted list while another business keeps working unchanged". Measured also with 50,000 deleted customers: 13 s. |
| A restore sends no message, payment or agent action | pass | `after-restore.test.ts` puts one row into every way of waiting and lets the guard run: "does nothing by itself that waited at the moment of the copy". `tests/unit/after-restore.test.ts` fails when a new table with a status is not considered. On the rehearsal 5 waiting events became *failed, held back*, 2 that were planned for a later day stayed, 0 sessions stayed open. |
| Load target reached, breaking point reported | pass | See "Load". |
| The weekly restore test runs by itself, a damaged copy raises an alert | pass | One bit of a copy was changed: the test failed with `checksum`, the incident opened within half a minute, went to `/admin` and to the outside receiver with a valid signature, and closed by itself after the repair. The test opens the copy on a database server of its own, compares counts and money, opens 20 files and signs in once: 2 s here. On a new server the first test ran by itself 10 minutes after the start. |
| Every number of the weekly report equals an independent query, a weak week is not shown as a success | pass | `pilot.test.ts`: "equal a separate count, at the edges of the week too" and "tell a weak week as weak, once, and not to those who turned it off". |

**Full gate** at `17a0d15` on a fresh database: 1,142 unit, 582 integration, 150 browser and 257 preview tests, none failed, none skipped. GitHub Actions ran the same commit: all four jobs green.

**Limits of these results.** The preview environment and the clean machine of the stage are both this one computer: a protected local copy, and an empty second set of volumes. That proves the steps, not a rented server.

## Load
Sixty seconds each, over HTTPS, with the pages that people use most. An answer after 20 seconds counts as an error.

| Sign-ins in a minute, active people | Requests | Errors | Half under | 95 % under | |
| --- | --- | --- | --- | --- | --- |
| **500, 1,000 (the target)** | 6,600 | 0 | 32 ms | 476 ms | passed |
| 650, 1,300 | 8,580 | 0 | 1.7 s | 6.2 s | too slow |
| 800, 1,600 | 10,541 | 0.4 % | 3.6 s | 16 s | begins to fail |
| 950, 1,900 | 12,154 | 7.9 % | 6.2 s | 20 s | broken |

The limit of this small machine is about **125 requests a second**; the target needs 110. So there is no reserve on two processors: four processors and 8 GB are the least for the pilot, and the test has to be repeated on the real server.

**One website and the worker killed under load:** with 300 sign-ins a minute and 700 active people, `kill -9` on the worker with 40 exports in the queue and 5 seconds later on one website. Of 3,314 requests the 2 that were under way in that website broke off (0.06 %, the limit is 0.1 %), 95 % came under 199 ms, nobody was signed out, and both were back by themselves. The export that the worker had in its hands was taken up again 15 minutes later, when its reservation ended: 40 of 40 done, one copy for each business, none twice.

**A large business.** With 512 MB for each program: a copy of 100,000 customers 3.8 s, a full export 5.7 s, a restore of 50,000 archived customers 5 s and of 50,000 that were removed for good 13 s. Tested up to 50,000 for the restore.

## Restore, tried on purpose in bad ways
| What was done | What happened |
| --- | --- |
| The command was killed right after the database had started | No other command starts this server ("A restore is not finished here"). The same command goes on; the guard runs before the worker starts. |
| One piece of the changes was taken away | The restore refuses and says that only the copy itself can be restored, by its name. With the piece back, the same command goes on. |
| One old copy by its name | 26 s, the state of that copy. |
| 21 files were made after the last hourly copy of the files | The command counts and names them. |
| The whole computer was restarted while the pilot ran (not planned) | All rows and all 1,000 open sessions were there. The websites, the worker and the copies came back by themselves, opened the alerts for what was late, and closed them within a minute. |
| `take-over` on the restored server | It writes the copies from then on, begins with a new whole one, and the old server stopped writing within a minute. |

This rehearsal found two faults that no unit test had shown, both repaired and tested since: on a new server the changes did not arrive because the place in the row of changes was asked about wrongly, while the part still called itself healthy; and in the first minutes after a take-over the weekly test called "nothing to test yet" a failure.

GitHub's slower computer found a third one: taking back an import of 10,000 rows right after it could compare every row with every other one and run into the time limit. It is repaired, and a test now makes that state on purpose. After the load and take-over rehearsals only this repair, the same one in the restore of a customer list, and the new build of `age` (below) came into the images. Installation, release, rollback, restore and the damaged copy were tried again with them, the load was not.

## Reviews and security
- Two independent reviews by a second Claude without the history of this work: one of the product, one of operation and restore. All critical and high findings are repaired. Details and open points are only in the private notes.
- OWASP ASVS 5.0, levels 1 and 2, line by line: 253 lines, 153 met, 67 do not apply, 23 can only be shown on a real server, 10 not met. The 10 are accepted or need an owner's decision; they are in the private notes.
- `npm audit`: 0 known weaknesses. CI scans the images, the code and every commit for secrets, all green at 17a0d15. It found one known weakness in the package of `age`; the program is compiled in our own image since then.
- **Not done:** a penetration test by an outside company.

## Screens
The new pages (copies, health, requests for deletion, retention, data of a business, help, legal drafts) were looked at with 360 and 1440 px, light and dark, against `docs/DESIGN.md`.

## What was not tried
No rented server, real certificate, DNS or outside network. No real SMS, Telegram, model or payment. No scanner for files. No second machine: everything on one server stands and falls with it (`docs/RUNBOOK.md`, section 11). No restore of a copy of a month after months. No Safari, Firefox, real phone or screen reader. No real person with the help.

## Go or no-go
| Needed before the first real customer | State | Who |
| --- | --- | --- |
| Written approval of this release | missing | owner |
| A server (4 processors, 8 GB, 80 GB disk) and its region | missing | owner |
| DNS: A and CAA for `crm.aifekr.com` | missing, exact values in `docs/RUNBOOK.md`, section 2 | owner |
| A second storage for the copies, at another provider, with object lock | missing | owner |
| **A sender of SMS with a contract.** Without it nobody can sign in with a code | missing, the program refuses to pretend | owner, then a small piece of work |
| A scanner for files. Until then attachments stay locked | missing | owner decides: a scanner or a pilot without attachments |
| Live Telegram and a live model | off, no real call was ever made | owner; the pilot is possible without them, with the web chat and people who answer |
| Automatic answers of the agents | locked | owner, only after two weeks of supervised use (`06-evidence.md`) |
| Terms and privacy text | drafts, marked as such | a lawyer |
| A second factor for owners of a business | their code by SMS is the only one if they do not add a passkey | owner decides: demand it or recommend it |
| A penetration test from outside | missing | owner |
| Second owner of the platform and the emergency account; master key and key of the copies in a safe | on the first day | owner |
| Who takes the alerts, day and night, and where | missing | owner |
| The load test, one release, one rollback and one restore on the real server | after the server is there | us |

**What would make it a go:** the first five lines, the lawyer's text and the receiver of the alerts. Then a pilot with three to five friendly businesses, without attachments, automatic answers and real model, is defensible. The rest can follow during the pilot.

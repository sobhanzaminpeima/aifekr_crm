# Security in numbers

What the code does today, with the place where each number stands. `docs/SECURITY.md` has the rules; this page is for the checklist (OWASP ASVS 5.0) and for whoever answers for the operation. If this page and the code disagree, the code is right and this page is a mistake.

## 1. What comes in
| Input | Rule | Where |
| --- | --- | --- |
| A request | at most 1 MB, with a length, and changes only from our own address | `src/lib/http/request-guard.ts` |
| Phone number | country known, stored as E.164; Persian and Arabic digits allowed | `src/lib/phone` |
| Name, one line, note | 120, 200 and 10,000 letters; control characters removed; damaged letters refused | `src/lib/import/values.ts` |
| Password | 12 to 128 signs, not made only of common or our own words, not in the list of leaked passwords | `src/lib/credentials` |
| Code by SMS | 6 digits, 5 minutes, 5 attempts, one use | `src/lib/accounts/codes.ts` |
| Money | whole numbers in the smallest unit, with the currency | `src/lib/money` |
| Date | written in the calendar of the business, stored as a moment in UTC or a plain date | `src/lib/time` |

Checked together, not one by one: a deal and its customer belong to the same business (key in the database), the end of a holiday is not before its start, a branch and the person who works there, the number and the row of an import, and the version of a row against the one the person has seen.

## 2. Files
| Place | Kinds | Size | Unpacked |
| --- | --- | --- | --- |
| Customer | jpg, png, webp, pdf | 20 MB, in parts of 512 KB | not unpacked |
| Chat on a website | jpg, png, webp, pdf | 512 KB | not unpacked |
| Import on the page | xlsx, csv, vcf | 900 KB | at most 64 MB, 1,000,000 cells, 100,000 rows, 200 columns |
| Knowledge of an agent | plain text | 1 request | — |
| Restore of a business | our own sealed copy | 512 KB by hand; a stored copy has no such limit | checked against its own list |

The ending, the kind and the first bytes must agree. Names of files never become paths. Files are private, and **an attachment stays locked until a real scanner has called it clean**. No scanner is connected yet, so nobody can open one.

## 3. How often
| Work | Limit |
| --- | --- |
| Codes for one number | 1 a minute, 4 from one place and 6 in all within 30 minutes; a known browser has 5 of its own |
| Codes from one address | 100 within 30 minutes (IPv6: one home), 300 for one network |
| Codes on the whole platform | 1,000 a minute, and the same again for known browsers |
| Sign-in to `/admin` | 4 for a name from one place, 10 for a name in all, 30 from one address within 30 minutes; 200 a minute in all |
| Heavy work of one person in an hour | 10 exports, 30 imports, 30 fetched pages, 10 copies or restores, 20 opinions |
| Chat on a website | 20 messages a minute from one visitor, 120 from one address, 300 for one channel; 200 files a day for one business |
| Public API | 120 requests a minute for one key, the daily number of the plan for the business, 30 wrong keys a minute from one address |
| Follow-up messages | 1 to 3 a week for one customer over all chats, not in quiet hours, only after a person has said yes |
| Care messages that are not needed | 2 a week for each business over all journeys, by the choice of each person, not in quiet hours |
| Codes of coupons and recommendations | 30 an hour for each person |
| Thanks between colleagues | 10 a day for each person |
| Passkeys | 10 for each person |

Sources: `src/lib/accounts/limits.ts`, `src/lib/accounts/heavy.ts`, `src/lib/platform/people/limits.ts`, `src/app/api/widget/chat/route.ts`. No limit of the sign-in locks anybody out for longer than an hour, so a stranger cannot keep a real person away.

## 4. Sessions
| | Customers and staff | `/admin` |
| --- | --- | --- |
| Ends in any case | 30 days | 8 hours |
| Ends without use | 7 days | 30 minutes |
| New token | every hour, the old one counts 60 seconds more | at each sign-in |
| Fresh proof for sensitive work | 10 minutes | 5 minutes |
| Second factor | the person decides | always |

**`/partner`** has a session of its own, 8 hours at most, opened only after a passkey or an authenticator. It ends with the session of `/app` that opened it.

**Why 30 and 7 days:** a shop opens the program every morning on the same phone, and a code by SMS each day costs money and teaches people to pass codes on. A used token that comes again ends the session and warns the person; everything sensitive asks for a fresh proof; the list of devices has an end for each. **Parallel sessions** have no fixed number: people work on a phone, a till and a computer. Each new device is told to the person, and all can be ended at once. After a closed account, a new password, a new number or a removed factor the others end by themselves.

## 5. Keys
| Key | Algorithm | Where it is | Changed |
| --- | --- | --- | --- |
| Master key | AES-256-GCM, wraps the others | settings of the server, password manager, paper in the safe | once a year, and at once when somebody with access leaves or it may be known |
| Key of each business, and of our own people | AES-256-GCM | database, wrapped | with the master key |
| Merchant id of a business | AES-256-GCM with the key of that business | database, sealed; only the last four signs are shown | when an owner enters a new one, after a fresh proof |
| Keyed hashes of numbers and codes | HMAC-SHA256 | derived from the master key | with it |
| API keys of a business | random, SHA-256 | database, only the hash; shown once | by the business, at once when it may be known; all are revoked after a restore |
| Secret of a webhook address | HMAC-SHA256, sealed with the key of that business | database, sealed; shown once | delete the address and add it again |
| Passwords | Argon2id, 19 MB, 2 passes | database, only the hash | when the person changes it |
| Copies of the platform | age, X25519 or the post-quantum kind | public part with the program that writes; secret part with the checker (on the same server, or better on another one), password manager and safe | once a year; the old one stays 14 months |
| Alerts to the second route | HMAC-SHA256 | settings of the server and of the receiver | once a year |
| Certificate of the site | Let's Encrypt, ECDSA P-256 | volume of the proxy | by itself, 30 days before its end |

A key is made by `ops/pilot/setup.mjs` or `age-keygen`, used only for the row in this table, and destroyed by deleting it from all the places named here when nothing needs it any more. After a suspicion: `docs/RUNBOOK.md`, section 10. The owner of the platform answers for this table.

## 6. What the servers talk to
| From | To | For |
| --- | --- | --- |
| web, worker | PostgreSQL, Redis, storage | inside, not public |
| web | `api.pwnedpasswords.com` | first 5 signs of a hash, never the password |
| web, worker | `payment.zarinpal.com`, or `sandbox.zarinpal.com` | online payment, **off** unless `CRM_ZARINPAL` says so; merchant id and name of that business, amount and number, no name or phone of the buyer |
| web | a public https page that somebody typed | knowledge of an agent; only public IPv4, pinned address, no redirect, limits on size and time |
| worker | a public https address that a business entered (webhook) | kind and id of an event, signed; only public IPv4, pinned address, no redirect, answer thrown away |
| worker | the address of the alerts | signed, no content of customers |
| worker | `api.openai.com`, `api.anthropic.com`, Telegram, a sender of SMS | **not connected**; needs the owner's yes |
| copies | the other storage | sealed copies |
| proxy | Let's Encrypt | certificate |

The firewall of the server should allow exactly these on the way out, port 443 only.

## 7. Data
| Level | What | Rules |
| --- | --- | --- |
| Secret | keys, tokens, codes, secrets of authenticators, passwords | sealed or hashed in the application, never shown again, never in a log |
| Personal | names, numbers, messages, files, notes, orders | only inside the business (row security in the database), rights by role, masked in logs, in every export written down, deleted with the business |
| Internal | numbers of use, states, the log of our own people | `/admin` by role |
| Public | help, terms, status, the script of the chat | no rule |

**How long:** codes and steps 1 day after their end, sessions 30 days (our own people: 90), alerts 1 year, finished jobs 7 days, exports 1 day, the copy before a restore 30 days, daily copies of a business 7 or 30 days by plan, copies of the platform 35 days and 12 months, and what was removed from them 40 days more, the recycle bin 30 days. A business is deleted 30 days after its owner asks and we agree. The logs of who did what stay as long as the business.

## 8. Logs
| Log | What is in it | Where | Who reads it | How long |
| --- | --- | --- | --- | --- |
| Program | errors, refused rights with action and id, reached limits, jobs; numbers, addresses and secrets are masked | output of the containers | technical role on the server | by the settings of Docker: 5 files of 10 MB for each part; a second place outside is a task of the owner |
| Proxy | time, address of the visitor, path without the part after `?`, state | output of `proxy` | the same | the same |
| Work in a business | who changed what, before and after without secrets | database, cannot be changed by the program | owner and managers | with the business |
| Work of our people | the same for `/admin`, and every support access | database, cannot be changed | owner and technical role | unlimited |
| Alerts | kind, time, state | database and second route | our people | unlimited |

## 9. Weaknesses in other people's software
Found by Dependabot, `npm audit`, the scan of the images and the code scan at each push. The list of all packages (SBOM) is an artifact of each run.

| Weakness | Repaired within |
| --- | --- |
| critical, reachable from outside | 48 hours |
| high | 7 days |
| medium | 30 days |
| low | the next release |

Everything else is updated once a month. A package that nobody has repaired for a year is replaced.

# Gap map: port, rewrite or new

Made in stage 00 by reading AIFekr commit `1e55843` in `../aifekr-source`. Nothing there was run.

**How to read it.** One row per item. `L/` means `src/lib/` in the source.
- **port**: bring the test first, then the smallest needed code, adapted to our rules.
- **rewrite**: the source is a useful reference for rules or wording, but the code is written again.
- **new**: nothing useful in the source.
- **Size**: S up to a day of focused work, M a few slices, L many slices.
- **Stage**: the stage that builds the item first. Later stages extend it for their own modules.

Every port uses `bigint` money, a required `businessId` under row-level security, `withTenant()` and message files.

## 1. SPEC

### Section 1: levels, roles
| ID | Item | Decision | Source | Size | Risk | Stage |
| --- | --- | --- | --- | --- | --- | --- |
| SP-101 | Super admin level, `/admin` area, staff roles, MFA | new | – | L | high | 02 |
| SP-102 | Reseller level: frame of `/partner` and its access level (functions in SA-501) | new | – | M | high | 10b |
| SP-103 | Business owner level, `/app` area | new | – | M | medium | 02 |
| SP-104 | Staff level, only permitted parts | rewrite | `L/organization/context.ts` | M | high | 02 |
| SP-105 | Buyer level without CRM login | new | – | M | medium | 08 |
| SP-106 | Support access grant: time limit, read-only, banner, audit | new | – | M | high | 02 |
| SP-107 | Eight fixed roles with their limits | rewrite | role idea in `L/organization/context.ts` | M | high | 02 |
| SP-108 | Custom roles, branch scope, own-records scope | new | – | M | high | 02 |
| SP-109 | Invite staff by phone | new | – | S | low | 02 |
| SP-110 | Deactivate: end sessions, transfer records in one step, last owner stays | new | – | M | medium | 02 |

### Section 2: modules
| ID | Item | Decision | Source | Size | Risk | Stage |
| --- | --- | --- | --- | --- | --- | --- |
| SP-201 | Module switch: absent from menu, API, automations and tools; data kept | rewrite | `L/industry/moduleAccess.ts` | M | medium | 02 |
| SP-202 | Customer 360 | rewrite | `CrmContact` fields | L | medium | 03 |
| SP-203 | Leads and pipelines | rewrite | `CrmPipeline`, `CrmStage`, `CrmDeal` | M | low | 03 |
| SP-204 | Tasks and calendar | rewrite | `CrmTask` | M | medium | 03 |
| SP-205 | Unified inbox | rewrite | `InboxConversation`, `InboxMessage`, `L/realEstate/inbox.ts` | L | high | 04 |
| SP-206 | Custom fields and custom objects | rewrite | field definitions in `L/crm/industryTemplates.ts`; custom objects are new | L | medium | 03 |
| SP-207 | Dashboard and reports | new | – | L | medium | 03 |
| SP-208 | Automation module | rewrite | `L/automation/unified.ts` (shape only) | L | high | 10 |
| SP-209 | Invoices and payments module | port | `L/crm/invoiceMoney.ts`, `invoiceLedger.ts` | L | high | 09 |
| SP-210 | Support module (tickets) | new | – | M | low | 12 |
| SP-211 | Campaigns module | rewrite | `L/sms/audience.ts` | M | high | 12 |
| SP-212 | Projects module and customer portal | rewrite | `CrmProject` fields; the portal is new | M | medium | 12 |
| SP-213 | Shop module (online store) | new | – | L | high | 11 |
| SP-214 | Point of sale, with offline mode | new | – | L | high | 11 |
| SP-215 | Branches: stock, staff, prices and cash per branch | new | – | M | medium | 11 |
| SP-216 | Inventory and purchasing | port | `L/inventory/stock.ts`, `purchases.ts` | L | high | 15 |
| SP-217 | Accounting | port | `L/accounting` | L | high | 16 |
| SP-218 | HR and payroll | rewrite | `L/accounting/payroll.ts` has no tax or insurance rules | L | high | 15 |
| SP-219 | Production and distribution, off by default | new | – | L | medium | 15 |

### Section 3: agents
| ID | Item | Decision | Source | Size | Risk | Stage |
| --- | --- | --- | --- | --- | --- | --- |
| SP-301 | Setup agent | new | – | M | medium | 06 |
| SP-302 | Team lead agent | rewrite | `L/orchestrator/planner.ts`, `run.ts` | L | high | 06 |
| SP-303 | Responder agent | rewrite | `L/orchestrator/support`, `kb/search.ts` | L | high | 06 |
| SP-304 | Recorder agent | new | – | M | medium | 06 |
| SP-305 | Sales agent | rewrite | ideas in `L/agents/salesAgent.ts` | M | medium | 10 |
| SP-306 | Follow-up agent | port | `L/followup/policy.ts`; ideas in `L/agents/salesFollowUp.ts` | M | high | 10 |
| SP-307 | Retention agent of a business | new | – | M | medium | 12 |
| SP-308 | Finance agent | rewrite | ideas in `L/agents/financeAgent.ts` | M | high | 09 |
| SP-309 | Content agent | rewrite | ideas in `L/agents/contentPipeline.ts` | M | low | 12 |
| SP-310 | Stock agent | new | – | M | medium | 15 |
| SP-311 | Adviser agent of a business | new | – | M | medium | 10 |
| SP-312 | Charged unit per agent | new | – | M | high | 05 |
| SP-313 | Owner's day: morning summary, one approval list, Persian commands | new | – | M | medium | 06 |

### Section 4: packs and industries
| ID | Item | Decision | Source | Size | Risk | Stage |
| --- | --- | --- | --- | --- | --- | --- |
| SP-401 | Versioned templates for 17 industries, simple form | rewrite | `L/crm/industryTemplates.ts` has 8 industries, 6 useful here (real estate, e-commerce, clinic, law firm, construction, university for schools) | L | medium | 06 |
| SP-402 | Online sales pack: catalogue flow, order from a post code, returns | new | – | M | medium | 13 |
| SP-403 | Company sales pack: inquiry, representative, serial, warranty | new | – | M | medium | 13 |
| SP-404 | Booking pack: appointments, dispatch, classes, tuition | new | – | L | high | 13 |
| SP-405 | Case pack: cases, documents, deadlines | new | – | L | high | 13 |
| SP-406 | Project and contract pack: progress billing, retention amount | new | – | L | medium | 13 |
| SP-407 | Match and renew pack: listings, matching, commission, renewal | port | `L/realEstate/matching.ts`, `commission.ts`, `catalog.ts` | L | medium | 13 |

### Section 5: commerce
| ID | Item | Decision | Source | Size | Risk | Stage |
| --- | --- | --- | --- | --- | --- | --- |
| SP-501 | One product for Telegram, shop, point of sale and CRM | new | `CrmProduct` has no variants | M | medium | 08 |
| SP-502 | Options and variants with SKU, price, stock | new | – | M | medium | 08 |
| SP-503 | Telegram purchase from browsing to tracking code | new | – | L | high | 08 |
| SP-504 | Timed stock reservation | new | – | M | high | 08 |
| SP-505 | Discounts and taxes, calculated on the server | new | – | M | high | 08 |
| SP-506 | Returns | new | – | M | high | 08 |
| SP-507 | One order list for all channels | new | – | M | medium | 08 |
| SP-508 | Sales, best-seller and margin reports | new | – | M | medium | 08 |

### Section 6: additional features
| ID | Item | Decision | Source | Size | Risk | Stage |
| --- | --- | --- | --- | --- | --- | --- |
| SP-601 | Payment links | new | – | M | high | 09 |
| SP-602 | Cheques with reminders | port | `L/accounting/cheques.ts` (status table and postings) | M | medium | 09 |
| SP-603 | Instalments | new | – | M | medium | 09 |
| SP-604 | Tax system adapter (سامانه مؤدیان), flag off | new | – | M | high | 09 |
| SP-605 | One-click quote and contract | rewrite | `L/crm/defaultContractTemplates.ts`, `CrmContractRevision` | M | medium | 09 |
| SP-606 | Digital signature with tamper check | new | – | M | high | 14 |
| SP-607 | Shipping cost and tracking | new | – | M | medium | 11 |
| SP-608 | Loyalty club | new | – | M | medium | 12 |
| SP-609 | Telephony with AI summary; recording only after the announcement | rewrite | ideas in `L/voice`, `VoiceCallLog` | L | high | 14 |
| SP-610 | Survey after purchase with bad-review alert | new | – | S | low | 12 |
| SP-611 | Voice morning report | new | – | S | medium | 14 |
| SP-612 | Mobile app | new | – | L | high | 14 |
| SP-613 | Attendance and staff commission | rewrite | `L/accounting/commission.ts` | M | medium | 15 |
| SP-614 | Stock forecast | new | – | M | medium | 15 |
| SP-615 | Module marketplace | rewrite | scope and grant design of `L/connect` | L | high | 16 |
| SP-616 | Consent and opt-out records, used by every channel and campaign | port | `ConsentRecord` rules | M | high | 04 |

### Section 7: plans
| ID | Item | Decision | Source | Size | Risk | Stage |
| --- | --- | --- | --- | --- | --- | --- |
| SP-701 | Four plans and limits read from the database | new | – | M | medium | 02 |
| SP-702 | Subscription: trial, monthly, yearly with two free months, upgrade | rewrite | `L/payment/period.ts`, `term.ts` | L | high | 10 |
| SP-703 | Downgrade makes the excess read-only | new | – | M | medium | 10 |
| SP-704 | Extra income: AI credit, modules, one-time setup | new | – | M | high | 10 |

### Section 8: two regions
| ID | Item | Decision | Source | Size | Risk | Stage |
| --- | --- | --- | --- | --- | --- | --- |
| SP-801 | Region fixed when the business is created | new | – | S | medium | 02 |
| SP-802 | AI by region, fails closed | new | – | M | high | 05 |
| SP-803 | Payment by region: Zarinpal; one international gateway | port | `L/payment/zarinpal.ts`; international is new | L | high | 09 |
| SP-804 | First channels: web chat, SMS, Telegram | rewrite | `L/sms`; web chat and Telegram are new | L | high | 04 |
| SP-805 | Instagram and WhatsApp | rewrite | `L/instagram` (ownership, webhook rules); WhatsApp is new | L | high | 14 |
| SP-806 | Separate deployment and database per region | new | – | L | high | 17 |

### Section 9: advice
| ID | Item | Decision | Source | Size | Risk | Stage |
| --- | --- | --- | --- | --- | --- | --- |
| SP-901 | Regulated features stay off until the owner confirms; list of what needs an adviser | new | – | S | high | 07 |

### Section 10: details
| ID | Item | Decision | Source | Size | Risk | Stage |
| --- | --- | --- | --- | --- | --- | --- |
| SP-1001 | Moving in: smart import with preview and undo | port | `ImportBatch`, `L/realEstate/smartImport.ts`, `leadImport.ts`, `L/accounting/importer.ts` (column names, amounts) | L | high | 03 |
| SP-1002 | Jalali everywhere, week from Saturday, holiday table, Gregorian option | rewrite | `L/utils/jalali.ts`, `components/ui/JalaliDateTimePicker.tsx` | M | medium | 01 |
| SP-1003 | Public API and signed webhooks | rewrite | grants and scopes of `L/connect` | L | high | 10 |
| SP-1004 | Agents learn from corrections after approval | new | – | M | high | 06 |
| SP-1005 | Wrong-answer report, pauses auto mode | new | – | S | low | 06 |
| SP-1006 | Business voice | new | – | S | low | 06 |
| SP-1007 | Working hours, holidays, away message | new | – | S | low | 04 |
| SP-1008 | Teamwork: mentions, watchers, notes, handover | new | – | M | low | 03 |
| SP-1009 | Sales targets | new | – | S | low | 10 |
| SP-1010 | Voice command to the Team lead | new | – | M | high | 14 |
| SP-1011 | Learning the product: sample data, checklist, help inside empty pages | new | – | M | low | 06 |
| SP-1012 | Leaving: self-service cancel, export, refund rule, reason | new | – | M | medium | 10 |
| SP-1013 | Referral credit with fraud protection | rewrite | ideas in `app/api/referral`, `ReferralCodeAlias` | S | medium | 10b |
| SP-1014 | Labels and printing | new | – | M | medium | 08 |
| SP-1015 | Weak internet: no outside address at runtime, saved drafts | new | fonts are already local in the source | M | medium | 01 |
| SP-1016 | Ready for Turkish and English | rewrite | texts of `L/i18n` | M | medium | 01 |
| SP-1017 | Weak internet: resumable upload | new | – | S | medium | 03 |
| SP-1018 | Public page, prices page and self sign-up | new | – | M | medium | 10 |
| SP-1019 | Abandoned cart, with consent and a limit | new | – | S | medium | 11 |

## 2. SUPER-ADMIN

### Sections of the panel
| ID | Item | Decision | Source | Size | Risk | Stage |
| --- | --- | --- | --- | --- | --- | --- |
| SA-101 | Home: "needs attention" first, each alert links to its fix | new | – | M | low | 10b |
| SA-102 | Businesses: search, create, suspend, plan, limits, region, usage, notes | new | – | M | high | 02 |
| SA-103 | Keeping customers section | new | – | L | medium | 07 |
| SA-104 | Resellers section | new | – | M | high | 10b |
| SA-105 | Money section: income, payments, overdue, churn, refunds | new | – | L | high | 10 |
| SA-106 | Plans and prices, coupons, price history; existing customers keep their price | rewrite | `BillingPromotion` for coupons | M | medium | 02 |
| SA-107 | Models section | rewrite | `L/ai/llmProviders/admin.ts` | L | high | 05 |
| SA-108 | Agents section | new | – | M | high | 05 |
| SA-109 | Modules and templates: versions, gradual release | new | – | M | medium | 02 |
| SA-110 | SMS and channels section | rewrite | `app/api/admin/sms`, `L/sms/config.ts` | M | medium | 04 |
| SA-111 | Integrations: credentials, test, status | new | – | M | medium | 09 |
| SA-112 | Support section: tickets, access, announcements, help pages | new | – | M | medium | 02 |
| SA-113 | Messages section: filter, schedule, template, delivery, read | new | – | M | high | 07 |
| SA-114 | Security section: sign-ins, sessions, blocks, alerts, audit search, key rotation | new | – | M | high | 02 |
| SA-115 | Backups section | new | – | M | high | 07 |
| SA-116 | System section: services, queues, failed jobs, maintenance | new | – | M | medium | 07 |
| SA-117 | Settings section: brand, domains, legal pages, flags, retention | new | – | M | low | 02 |
| SA-118 | Our staff section | new | – | S | high | 02 |

### Models
| ID | Item | Decision | Source | Size | Risk | Stage |
| --- | --- | --- | --- | --- | --- | --- |
| SA-201 | Provider form with write-only key | port | `registry.ts` (`credentialRef`, masked key) | M | high | 05 |
| SA-202 | Connection test and playground with invented data | rewrite | `coarena.ts` `testConnection` | S | low | 05 |
| SA-203 | Routing table with fallback, timeout, cost limit | rewrite | `L/ai/router.ts` | M | high | 05 |
| SA-204 | Region policy also covers custom addresses and gateways; no region until recorded | new | – (applies to any gateway that resells models) | M | high | 05 |
| SA-205 | Draft, evaluation, small percentage, everyone, rollback | new | – | L | high | 05 |
| SA-206 | Budgets per platform, business, agent and day | port | `llmProviders/limits.ts` (soft and hard limits); shared counters and concurrency in Redis | M | high | 05 |

### Agents
| ID | Item | Decision | Source | Size | Risk | Stage |
| --- | --- | --- | --- | --- | --- | --- |
| SA-301 | Agent versions, release after evaluation, rollback | new | – | M | high | 05 |
| SA-302 | Highest level per plan and industry; only the owner can raise | new | – | M | high | 05 |
| SA-303 | Runs, success, handover and cost as numbers only | new | – | M | medium | 05 |
| SA-304 | Stop buttons for agent, business, provider, all | new | – | M | high | 05 |
| SA-305 | Platform adviser agent, suggestions only | new | – | M | medium | 10b |

### SMS
| ID | Item | Decision | Source | Size | Risk | Stage |
| --- | --- | --- | --- | --- | --- | --- |
| SA-401 | Several providers with lines, types, price, credit, priority | port | `smsirApi.ts`, `onesmsApi.ts` with tests; `kavenegar.ts` is unused in the source and has no test, so rewrite it from the official documentation | M | medium | 04 |
| SA-402 | Fast queue and fallback provider for login codes | new | – | M | high | 04 |
| SA-403 | Templates with approval; own or shared line | new | – | M | medium | 04 |
| SA-404 | Delivery, cost, low credit, limits against abuse | rewrite | credit calls of `smsirApi.ts`, `onesmsApi.ts` | M | high | 04 |

### Resellers
| ID | Item | Decision | Source | Size | Risk | Stage |
| --- | --- | --- | --- | --- | --- | --- |
| SA-501 | `/partner` functions: create business, plan, trial, renewals, tickets, staff | new | – | L | high | 10b |
| SA-502 | Limited view with its own database role | new | – | M | high | 10b |
| SA-503 | Terms: discount, volume, minimum | new | – | S | medium | 10b |
| SA-504 | Balance ledger, credit limit, invoice, statement | new | – | M | high | 10b |
| SA-505 | Non-payment process that protects the reseller's customers | new | – | M | high | 10b |
| SA-506 | Messaging centre for resellers | new | – | M | medium | 10b |
| SA-507 | White-label: name, logo, colours, domain, sender line; one level only | new | – | L | high | 10b |

### Control
| ID | Item | Decision | Source | Size | Risk | Stage |
| --- | --- | --- | --- | --- | --- | --- |
| SA-601 | Re-authentication with MFA for sensitive actions | new | – | M | high | 02 |
| SA-602 | Second person for the most dangerous actions | new | – | M | high | 02 |
| SA-603 | Mass actions: count, sample, typed confirmation, stoppable batches | new | – | M | high | 02 |
| SA-604 | Audit log that `/admin` cannot edit | new | – | M | high | 01 |
| SA-605 | Emergency owner account | new | – | S | high | 02 |
| SA-606 | Critical alerts on two independent routes; audit copy in separate storage | new | – | M | medium | 07 |

## 3. SECURITY

| ID | Item | Decision | Source | Size | Risk | Stage |
| --- | --- | --- | --- | --- | --- | --- |
| SE-101 | Phone code sign-in; passkey or authenticator for admin and reseller | new | – | L | high | 02 |
| SE-102 | Passwords: Argon2id, length, leaked-password check | new | – | S | medium | 02 |
| SE-103 | Codes: hashed, single use, limits without lockout abuse | new | – | M | high | 02 |
| SE-104 | Opaque rotating sessions, device list, sign out everywhere, alerts | new | – | M | high | 02 |
| SE-105 | Phone change and account recovery | new | – | M | high | 02 |
| SE-106 | Same answer whether or not an account exists | new | – | S | medium | 02 |
| SE-201 | TLS, encrypted disks | new | – | S | medium | 07 |
| SE-202 | Application encryption with wrapped data key and rotation | rewrite | `L/crypto/secretBox.ts`, value format only | M | high | 01 |
| SE-203 | Retention, export and deletion settings; invented data only in development | new | – | M | high | 07 |
| SE-204 | Files: type, size, malware scan, private storage, signed links, separate download domain | rewrite | `sniffUpload` in `L/realEstate/smartImport.ts`, `L/storage/r2.ts` | M | high | 03 |
| SE-301 | OWASP ASVS level 2 checklist | new | – | L | medium | 07 |
| SE-302 | Security headers, strict CSP, rules against XSS and injection | new | – | M | high | 01 |
| SE-309 | CSRF, open redirect, mass assignment, object-id guessing | new | – | M | high | 02 |
| SE-310 | SSRF protection for web fetching and custom provider addresses | port | `L/net/safeUrl.ts` with tests | S | high | 05 |
| SE-303 | Dependency, secret and container scans | new | – | S | low | 01 |
| SE-304 | Private database, Redis and storage; least rights; key-only server access; `/admin` can be limited by address | new | – | M | high | 07 |
| SE-305 | Web firewall and DDoS protection | new | – | S | medium | 07 |
| SE-306 | Security alerts | new | – | M | medium | 07 |
| SE-307 | Incident guide | new | – | S | low | 07 |
| SE-308 | Independent penetration test, prepared and bought by the owner | new | – | S | high | 17 |
| SE-401 | Log archiving, point-in-time recovery, daily full backup | new | – | L | high | 07 |
| SE-402 | Three copies, one elsewhere, one unchangeable, encrypted | new | – | M | high | 07 |
| SE-403 | Targets: 15 minutes of data, 4 hours to return | new | – | M | high | 07 |
| SE-404 | Automatic weekly restore test | rewrite | idea of `scripts/verify-db-backup.cjs` | M | high | 07 |
| SE-405 | Alerts for late, small or failed backup; how long copies are kept; region of copies | new | – | S | medium | 07 |
| SE-501 | Daily copy per business, kept by plan | new | – | L | high | 07 |
| SE-502 | Full export at any time, encrypted and expiring | new | – | M | high | 07 |
| SE-503 | Restore with preview, separate copy, nothing sent twice | new | – | L | high | 07 |
| SE-504 | Recycle bin for 30 days | new | – | M | medium | 03 |
| SE-601 | Two stateless web instances and separate workers | new | – | M | medium | 07 |
| SE-602 | Connection pooler that works with `withTenant()`; query limits | new | – | M | high | 01 |
| SE-603 | Separate queues | new | – | M | medium | 01 |
| SE-604 | Fair use between businesses | new | – | M | high | 05 |
| SE-605 | When one part fails, the rest works | new | – | M | high | 07 |
| SE-606 | Load target 500 sign-ins a minute, 1,000 active users | new | – | M | medium | 07 |
| SE-607 | Kill test for a web instance and a worker | new | – | S | medium | 07 |
| SE-608 | Database failover or fast restore, documented | new | – | M | high | 07 |
| SE-609 | Outside monitoring, status page, release without interruption | new | – | M | medium | 07 |

## 4. DESIGN

| ID | Item | Decision | Source | Size | Risk | Stage |
| --- | --- | --- | --- | --- | --- | --- |
| DE-101 | Own name mark and navigation; orange and lapis rule | new | – | S | low | 01b |
| DE-102 | Simple view first, full view per person | new | – | M | medium | 01b |
| DE-103 | One line: «چه کاری انجام بدهم؟» | new | – | M | high | 06 |
| DE-104 | Start in ten minutes | new | – | M | medium | 06 |
| DE-105 | Undo and clear warnings | new | – | M | medium | 03 |
| DE-106 | Help beside business terms: «این یعنی چه؟» | new | – | S | low | 01b |
| DE-107 | Agent seals in six colour families | new | – | S | low | 01b |
| DE-108 | Small moments of joy | new | – | S | low | 08 |
| DE-201 | Tokens, with light as default and the three waiting tokens | port | `src/styles/tokens.css`: dark is its default, so the two blocks change places; no `--glass-surface` | S | low | 01 |
| DE-202 | Reseller colour with contrast check | new | – | M | medium | 01b |
| DE-203 | Vazirmatn served locally, weights 400, 500, 700 | port | `public/fonts`, `src/styles/fonts.css`, `vazirmatn-OFL.txt` | S | low | 01 |
| DE-204 | Persian digits, isolated left-to-right codes | rewrite | `L/utils/jalali.ts` `formatNumber` | S | low | 01 |
| DE-205 | Space, radius, motion, reduced motion | port | `tokens.css`, `foundation.css` | S | low | 01 |
| DE-206 | Icons with direction rules | new | – | S | low | 01b |
| DE-207 | Charts with a one-line conclusion, right to left | new | – | M | medium | 01b |
| DE-301 | Phone bar with five items; grouped desktop menu | new | – | M | low | 01b |
| DE-302 | Search and command box | rewrite | `components/ui/CommandPalette.tsx` | M | medium | 01b |
| DE-303 | Business and branch always visible; different bar for `/admin` and `/partner` | new | – | S | low | 01b |
| DE-401 | Screen «امروز» | new | – | M | medium | 03 |
| DE-402 | Screen «پیام‌ها» | new | – | L | medium | 04 |
| DE-403 | Screen «مشتری» | new | – | M | low | 03 |
| DE-404 | Screen «قیف فروش» | new | – | M | medium | 03 |
| DE-405 | Screen «سفارش و محصول» with variant grid | new | – | M | medium | 08 |
| DE-406 | Screen «ایجنت‌ها» | new | – | M | medium | 06 |
| DE-407 | Screen «صندوق فروش» | new | – | M | medium | 11 |
| DE-408 | Screen «گزارش» | new | – | M | low | 10 |
| DE-409 | Screen «سوپرادمین» | new | – | M | low | 02 |
| DE-410 | Look of the shop and the Telegram messages | new | – | M | medium | 08 |
| DE-501 | Approval slip | new | – | M | high | 01b |
| DE-601 | Words: plain Persian, same action same name, industry words | new | – | M | medium | 01b |
| DE-701 | Daily work in three taps | new | – | M | medium | 01b |
| DE-702 | Touch size, focus, contrast | rewrite | `components/ui/foundation`, `AccessibleDialog.tsx` | M | medium | 01 |
| DE-703 | Forms with saved draft | rewrite | `InputField` in `components/ui/foundation` | M | medium | 01 |
| DE-704 | Skeletons; result at once only when it can be undone | port | `Skeleton`, `LoadingState` in `components/ui/foundation` | S | low | 01 |
| DE-705 | Nine states on every screen | new | – | M | medium | 01b |
| DE-706 | Tables become lists on phones; no scroll at 360 px | new | – | M | medium | 01 |
| DE-707 | WCAG 2.2 AA with automatic test | new | – | M | medium | 01b |
| DE-708 | Speed limits measured on a mid-range phone | new | – | M | medium | 01b |
| DE-709 | Container-based layout, 200% text, high contrast, wide screens | new | – | M | low | 01b |
| DE-710 | Smooth change between list and detail | new | – | S | low | 03 |
| DE-711 | AI is visible: who, why, how sure, how to stop | new | – | S | medium | 05 |
| DE-801 | Guard for the "do not" list: lint for raw colours | new | – | S | low | 01b |

## 5. RETENTION (added, because SUPER-ADMIN refers to it)

| ID | Item | Decision | Source | Size | Risk | Stage |
| --- | --- | --- | --- | --- | --- | --- |
| RE-101 | Health signals recorded from the first day | new | – | M | medium | 07 |
| RE-102 | Health colour with its reasons | new | – | M | medium | 10b |
| RE-103 | Weekly numbers and renewal rate | new | – | M | medium | 10b |
| RE-104 | Today's list | new | – | S | low | 10b |
| RE-201 | Welcome and first-result journeys; weekly value report | new | – | M | medium | 07 |
| RE-202 | Renewal, failed payment, pause, smaller plan, cancel journeys | new | – | M | medium | 10 |
| RE-203 | Remaining journeys: monthly report, unused feature, falling use, bad experience, anniversary, after leaving | new | – | M | medium | 10b |
| RE-204 | Comparison with a small group that got no message | port | `holdoutVariant` in `L/followup/policy.ts` | S | low | 10b |
| RE-301 | Message rules: quiet hours, two a week, consent, opt-out | port | `capDecision`, `quietUntil`, `chooseChannel` in `L/followup/policy.ts`; Tehran time is fixed there and must become the business's zone | M | high | 07 |
| RE-401 | Thanks between colleagues, history of what the team achieved | new | – | S | low | 10b |
| RE-501 | Platform retention agent, approval always | new | – | M | medium | 10b |

## 6. Engine and platform parts that serve many items

These are not extra product items. They are the parts from ARCHITECTURE that the rows above stand on.

| Part | Decision | Source | Stage |
| --- | --- | --- | --- |
| `withTenant()`, four database roles (see DECISIONS), forced row-level security, isolation test | new | – | 01 |
| Outbox, idempotency keys | rewrite | `OutboxEvent`, `L/realEstate/outbox.ts` (states, backoff) | 01 |
| Queue and worker with dead-letter | new | – | 01 |
| Text normalisation and phone formats | rewrite | `fold`, `parseAmount` in `L/accounting/importer.ts`; `toAsciiDigits` in `L/realEstate/leadImport.ts` | 01 |
| Tool registry and gate | port | `L/orchestrator/tools/types.ts`, `modes.ts`, `guard.ts` and tests | 05 |
| Approval: stored arguments, expiry, single claim | port | `run.ts`, `app/api/orchestrator/action/[id]/route.ts`, `confirmation.test.ts` | 05 |
| Payload hash, levels, target recheck, undo | new | – | 05 |
| Prompt safety | port | `L/ai/promptSafety.ts`; add more Persian patterns; it is a help, never the guarantee | 05 |
| Usage ledger and error categories | port | `llmProviders/ledger.ts`, `errors.ts` | 05 |
| Knowledge base | rewrite | `L/orchestrator/kb`; use a vector index in PostgreSQL | 05 |
| Double-entry ledger | port | `L/accounting/ledger.ts` (one write path, period lock, idempotent `sourceRef`), `ledger.test.ts`; balance must be exact, in integers | 16 |
| Fixed assets, bank matching, budgets, statements | port | `fixedAssets.ts`, `bankReconciliation.ts`, `budget.ts`, `reports.ts` | 16 |

## 7. Notes from the later prompts

| Stage | Note |
| --- | --- |
| 01 | Also build SE-302 (headers, CSP), which the prompt does not name. Needs Docker. This computer has none and has 5.8 GB of memory; see the risks below. The source pins Prisma 5: choose the version again at install time. |
| 01b | The foundation in the source is small: button, input, panel, badge, empty state, skeleton, loading. Nearly all components of DESIGN are new. |
| 02 | Also build SE-309 (CSRF, redirect, mass assignment), which the prompt does not name. Almost all new code, with the highest security risk of phase 1. Also builds the first Settings page of `/admin`, support access, announcements, module flags and plan editing. |
| 03 | Choose a maintained Excel reader and check its advisories; `L/chat/documents.ts` shows size and macro checks for XLSX. Use `safeCsvCell` and `normalizePhone` of `L/realEstate/leadImport.ts`. Nothing exists for vCard. No prompt names the recycle bin (SE-504) or resumable upload (SP-1017): build both here, where deletion and files start. |
| 04 | The bot for customers is new. sms.ir and OneSMS return credit; delivery reports need the official documentation. Consent records start here, because opt-out is enforced here; campaigns use them in 12. |
| 05 | The approver may be another person than the one who asked, with a permission check. The list of forbidden tool names in `modes.ts` is a good second lock; our rule is the declared risk of each tool. Fair use between businesses (SE-604) starts here with agent runs and is load-tested in 07, although this prompt does not name it. |
| 06 | Six of the 17 industries have a starting pipeline in the source. The evaluation cases are new. |
| 07 | Load numbers must come from a machine like the planned server, not from this computer. This stage reviews SE-302, SE-303, SE-309 and SE-310, which exist by then, and builds SE-304. The audit copy in separate storage (SA-606) is not named in the prompt: include it. |
| 08 | Use a row lock or a conditional update for the last item, and the reservation ledger. |
| 09 | Accept "already verified" only for the same payment (ARCHITECTURE section 7) and check the documentation again. Use our own fake provider for development. Invoice numbers are per business and fiscal year, without gaps. |
| 10 | The follow-up policy is pure and well tested: the best single port of this stage. |
| 10b | Nothing for resellers in the source, only layout ideas. Also build RE-401 in `/app`, which the prompt does not name. |
| 11 | Decide the shop domain before starting; never `*.aifekr.com`. |
| 12 | Consent rows in the source are a history (granted, withdrawn) with source and evidence. Keep this: append only, the latest row decides. |
| 13 | Real estate is the only complete industry module to learn from. |
| 14 | Confirm that every voice service may be used from Iran before choosing it. |
| 15 | Rates for payroll are never shipped as fact. |
| 16 | Import from Holoo and Sepidar in the source means recognising the columns of their Excel exports, not a direct connection. |
| 17 | No port. |

## 8. Biggest risks

1. **Memory of this computer (5.8 GB).** PostgreSQL, Redis, storage, Next.js, worker and browser tests together may not fit. Plan: small memory limits per container, run browser tests separately, or build on a stronger computer or a rented development server.
2. **Tenant isolation is completely new code.** Stage 01 must not pass without the test that fails when row-level security is removed.
3. **Money changes type everywhere.** Each accounting, invoice and stock port must be checked with integer examples, including toman and rial.
4. **AI for Iran.** The product promise depends on a self-hosted model with good Persian. None is chosen or tested. Without it, AI is off in that region and people answer.
5. **Telegram and Instagram inside Iran.** Access from the server and for the customers is not certain. Web chat and SMS must be enough by themselves.
6. **Size.** By count, 179 of 240 items are new, 42 are rewritten and 19 are ported. After stage 07 real businesses must decide what is worth building next.
7. **Public repository.** Every document here can be read by a competitor. Weaknesses and private business notes go only into `docs/private/`.

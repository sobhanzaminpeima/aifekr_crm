# AIFekr CRM (AI فکر CRM): product specification

Address: crm.aifekr.com. The public page, sign-up, `/app`, `/admin` and `/partner` live there. It is separate from aifekr.com.

## 1. Five levels
| Level | Who | Area |
| --- | --- | --- |
| Super admin | platform owner and staff | `/admin`: all businesses |
| Reseller (نماینده) | sells the product under their own brand | `/partner`: only their own businesses |
| Business owner (صاحب کسب‌وکار) | our customer | `/app`: full CRM, staff, agents, subscription |
| Staff (کارمند) | customer's employees | `/app`: only permitted parts |
| Buyer (خریدار) | customer's customer | Telegram bot, online shop, order tracking; no CRM login |

### Super admin
Full specification in `docs/SUPER-ADMIN.md`: businesses, resellers, money, plans, models, agents, modules, SMS and channels, messages, security, backups, system health. Staff roles: owner, support, finance, technical. MFA required.
By default the super admin cannot see a business's customer data. Support access needs a time-limited grant from the business owner, is read-only unless the grant says otherwise, shows a banner, and is audited.

### Staff roles
| Role | Sees | Not allowed |
| --- | --- | --- |
| Owner (صاحب) | everything | – |
| Manager (مدیر) | everything except subscription | delete the business |
| Branch manager (مدیر شعبه) | own branch | other branches |
| Seller (فروشنده) | own customers and orders | export, discount above limit |
| Support (پشتیبان) | messages and tickets | financial reports |
| Cashier (صندوق‌دار) | point of sale | price changes |
| Accountant (حسابدار) | invoices, payments, financial reports | customer conversations |
| Storekeeper (انباردار) | stock and purchases | customer contact details |
Custom roles are supported. Staff are invited by phone. Deactivating someone ends sessions and transfers their customers, deals and tasks to a chosen person in one step. At least one active owner must remain.

## 2. Modules
**Core (always on):** Customer 360, leads and pipelines, tasks and calendar, unified inbox, custom fields and objects, roles, dashboard and reports, automation.
**Optional:** invoices and payments, support, loyalty, campaigns, projects, shop, point of sale, branches, telephony.
**ERP:** inventory and purchasing, accounting, HR and payroll, production and distribution (off by default).
A module that is off is absent from the menu, API, automations and agent tools. Turning it off never deletes data.

## 3. Eleven agents
| Agent | Job | Starting level | Charged unit |
| --- | --- | --- | --- |
| Setup (راه‌انداز) | asks a few questions, picks industry template, sets pipeline and fields, imports Excel | approve | included |
| Team lead (سرپرست تیم) | takes the owner's Persian instructions, delegates, batches approvals | follows each agent | included |
| Responder (پاسخگو) | answers messages from the knowledge base, hands over when unsure | suggest; auto only after evaluation passes and owner enables it | resolved conversation |
| Recorder (ثبت‌کننده) | extracts customer, need and next step | auto, reversible | included |
| Sales (فروش) | scores leads, next step, drafts quotes | approve | sales-ready lead |
| Follow-up (پیگیری) | finds silent customers, writes personal messages | approve | sent follow-up |
| Retention (وفاداری) | finds customers at risk, suggests coupon | approve | returned customer |
| Finance (مالی) | debt reminders, matches payments to invoices | approve | collected invoice |
| Content (دستیار محتوا) | product text, captions, content calendar | approve | approved content |
| Stock (انباردار) | predicts stock-out, suggests purchase order | suggest | included in inventory |
| Adviser (مشاور مدیر) | morning report, alerts, decisions with reasons and numbers | suggest | Professional plan |

**Daily experience of the owner:** a morning summary (text, later voice) in Telegram or the app, one list of things to approve, and free-text commands in Persian. The CRM screens are for details.

## 4. Six packs for 17 industries
| Pack | Industries | Specific features |
| --- | --- | --- |
| Online sales (فروش آنلاین) | startups and online businesses; personal and Instagram businesses | orders, stock, shipping, abandoned cart |
| Company sales (فروش شرکتی) | manufacturing; trading; hardware; building equipment; medical equipment | inquiry, quote, sales representative, warranty |
| Booking (نوبت و ثبت‌نام) | beauty and health clinics; services and repairs; schools and institutes | appointments, dispatch, classes and tuition |
| Case (پرونده) | immigration and tourism; lawyers and consulting firms | cases, documents, deadlines |
| Project and contract (پروژه و قرارداد) | contractors; software and IT; advertising agencies and business consultants | contracts, milestones, progress billing |
| Match and renew (تطبیق و تمدید) | real estate; insurance agencies | listings, matching, commission, renewal |
A template is versioned data, not code: labels (بیمار for clinic, موکل for lawyer, هنرجو for school), pipeline, fields, message texts, knowledge questions, reports, enabled modules. All 17 exist in simple form in phase 1; specific features come in phase 3.

## 5. Commerce
A product is entered once and appears in the Telegram bot, online shop, point of sale and CRM. Options such as colour and size create variants with their own SKU, price and stock. Buyers can choose only available variants.
Telegram purchase: browse → choose available variant → cart → contact and address → short stock reservation → payment link → verified payment → order in CRM and stock movement → tracking code.
Discounts, taxes, returns, one list for orders from every channel, reports for sales, best sellers and margin.

## 6. Additional features
Payment links, cheques and instalments with due reminders, tax system adapter (سامانه مؤدیان), one-click quote and contract, digital signature, shipping cost and tracking, active loyalty club, telephony with AI summary, post-purchase survey with bad-review alert, voice morning report, mobile app, attendance and commission, stock forecast, module marketplace.
Calls are recorded only after the caller has been informed. Campaigns go only to people with valid consent and include opt-out.

## 7. Plans (editable in super admin; starting values)
| Plan | Iran, toman per month | Outside Iran, USD per month | Users | Includes |
| --- | --- | --- | --- | --- |
| Free | 0 | 0 | 1 | core, limited customers, trial AI credit |
| Basic | 990,000 | 29 | 3 | one pack, Telegram, invoices, Responder and Recorder |
| Professional | 2,490,000 | 79 | 10 | all agents, automation, branches, loyalty, campaigns |
| Enterprise | agreed | agreed | custom | ERP, custom access, dedicated support |
The Setup agent and Team lead are on every plan. Resellers buy at a discount; see `docs/SUPER-ADMIN.md`. Priced per business, not per seat. Extra income: AI credit, extra modules, one-time setup. Yearly payment gives two months free. Downgrade never deletes data; it makes the excess read-only.

## 8. Two regions
| | Inside Iran | Outside Iran |
| --- | --- | --- |
| AI | self-hosted open model; never Anthropic | Anthropic, only in supported countries |
| Payment | Zarinpal | international gateway |
| First channels | web chat, SMS, Telegram | also Instagram and WhatsApp |
| Hosting | separate deployment; location after legal advice | international cloud |
Same code, separate deployments and databases per region. Region is chosen when the business is created and cannot be changed without a migration.

## 9. Not decided by software
Sanctions, server location, tax rules, health-data rules, payroll law and provider terms need a qualified adviser. Build the settings and keep the feature off until the owner confirms.

## 10. Details that make it complete
| Item | Rule | Stage |
| --- | --- | --- |
| Moving in | The owner drops any Excel, CSV or phone-contacts file, or an export from another CRM. The Setup agent recognises columns, cleans phones, dates and names, finds duplicates, shows a preview, imports after approval, and can undo. Customers first, products and stock later. | 03, 06, 08 |
| Jalali everywhere | Input, filters, reports, reminders, cheques, invoices, PDF, Excel export, agent text and app. Week starts on Saturday. Holidays are editable yearly data, never guessed. Outside Iran the business may choose Gregorian. | 01, then all |
| Public API and webhooks | Scoped keys, limits, versions, signed webhooks with retry and a delivery log, Persian documentation, test mode. | 10 |
| Agents learn from corrections | When a person edits or rejects agent work, the system suggests a rule or knowledge answer; it applies only after approval, is versioned and can be removed. One business's data never teaches another's agents. | 06 |
| Wrong-answer report | One tap on any agent message; goes to the evaluation set of that business and pauses auto mode after repeated reports. | 06 |
| Business voice | Tone, formal or friendly address, forbidden words, signature, sample answers; used by every agent. | 06 |
| Working hours | Hours, holidays and away message per branch; different agent level outside working hours. | 04, 05 |
| Teamwork | Mention a colleague, internal notes, watchers, handover summary. | 03 |
| Targets | Sales target per person, branch and month, with progress in the morning report. | 10 |
| Voice command | The owner sends a voice message to the Team lead; it is transcribed, repeated in one line, and sensitive work still needs approval. | 14 |
| Learning the product | Sample data that can be cleared, a short checklist, help inside each empty page. | 06, 07 |
| Leaving | Cancel without contacting anyone, full export, clear end date, refund rule set by the platform owner, reason survey. | 10 |
| Referral | A business gets credit for introducing another, after its first real payment; protection against self-referral. | 10b |
| Labels and printing | Barcode labels, A4, A5 and thermal receipts, with correct Persian text. | 08, 11 |
| Weak internet | No outside CDN, font or analytics at runtime; small pages, saved drafts, resumable upload. | 01 |
| More languages | Persian only at launch. All text, direction, calendar and currency are ready for Turkish and English without code changes. | 01 |

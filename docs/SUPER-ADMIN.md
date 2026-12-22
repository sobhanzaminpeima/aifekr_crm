# Super admin (`/admin`)

Goal: the platform owner controls everything from one place and hears about a problem before customers do.
Home page = "needs attention" list first, numbers second. Each alert links to the action that fixes it.

## Sections
| Section | What it controls | Stage |
| --- | --- | --- |
| Businesses | search, create, suspend, plan, limits, renewal, region, usage, health score, notes | 02, 10b |
| Keeping customers (ماندگاری مشتری) | health, risk, journeys, value reports, messages, reasons for leaving; full rules in `docs/RETENTION.md` | 07, 10, 10b |
| Resellers (نماینده‌ها) | applications, contracts, discount, their businesses, brand, balance, messages | 10b |
| Money | monthly income, payments, invoices, overdue, churn, refunds, reseller settlement | 10 |
| Plans and prices | plans, limits, coupons, price history; existing customers keep their price | 02, 10 |
| Models (LLM) | providers, models, routing, budgets, tests, cost | 05 |
| Agents | definitions, versions, limits, quality, stop | 05, 06 |
| Modules and templates | availability, plan, versions, gradual release, industry templates | 02, 06 |
| SMS and channels | SMS providers, lines, templates, delivery, credit; status of every channel | 04 |
| Integrations | payment, shipping, tax, telephony, accounting: credentials, test, status | from their stage |
| Support | tickets, support access, announcements, help pages | 02, 07 |
| Messages | to businesses, resellers or staff by filter; schedule, template, delivery, read status | 07, 10b |
| Security | sign-ins, sessions, blocked addresses, alerts, audit search, key rotation | 02, 07 |
| Backups | last backup, last tested restore, per-business copies, restore requests | 07 |
| System | services, queues, failed jobs with retry, errors, database, storage, version, maintenance mode | 07 |
| Settings | brand, domains, legal pages, languages, feature flags, retention | 02, 07 |
| Our staff | roles, MFA, sessions, permissions | 02 |

## Models (LLM)
- Add a provider of a supported adapter type: name, address, key, models, permitted regions, data-use note, price per token, limits. Keys are write-only: never shown again, only replaced or revoked.
- Connection test and a Persian playground that uses invented data only.
- Routing table: task type × region × plan → model, fallback, timeout, maximum cost. A fallback is checked against the same region policy.
- Region policy is enforced in code and deployment settings, not only in this screen. Iran → Anthropic cannot be enabled here, including through a custom address or a gateway. A new provider has no permitted region until a person records the source of the permission.
- A new model or route goes: draft → evaluation → small percentage → everyone, with one-click rollback and comparison of quality, cost and speed.
- Budgets per platform, business, agent and day, with warning and hard stop.

## Agents
- Every agent has versions of its instructions, tools, limits and model task. Release needs a passing evaluation report. Roll back in one click.
- Set the highest permitted level per plan and industry. The platform can lower a level at once but cannot raise a business's level without that owner's approval.
- See runs, success, handover, rejection, cost and complaints as numbers. Conversation content needs a support grant.
- Stop buttons: one agent, one business, one provider, or all agents. They stop queued work and work not yet executed.
- **Platform adviser agent**, for the owner only: every morning reports who may leave, who is ready to upgrade, who costs more than they pay, and what is failing. It suggests; it cannot act.

## SMS
- Several providers: address, key, lines, permitted types (login code, service, advertising), price, remaining credit, priority, test message.
- Login codes have their own fast queue and fallback provider. Campaigns can never delay them.
- Templates with provider approval status. A business may use its own line and key or the shared line with its own limit.
- Delivery report, failure reason, cost per business, low-credit alert, limits by number, address and business to stop SMS abuse.

## Resellers (white-label)
A reseller sells the product to their own customers under their own name, logo, colours, domain and sender line.
- Panel `/partner`: create a business, choose a plan within their contract, trial, renewals, their income, tickets, their own staff.
- They see account and usage information of their own businesses only. Customer data needs the business owner's support grant, exactly like the super admin.
- Starting terms, all editable: 30% discount, up to 40% by volume, minimum 5 active businesses.
- Billing: the reseller pays us the discounted price and charges their customer. Append-only balance ledger, credit limit, invoice, statement.
- Non-payment by a reseller: warning, no new businesses, then a grace period. Their customers are told and can export data or move to us directly. Never delete or lock data immediately.
- Messaging centre: announcement, private conversation, files, sales material, read status, reply, by region or level.
- Reseller levels: one. No multi-level commission.

## So that nothing gets out of hand
- Sensitive actions need recent re-authentication with MFA: suspend, refund, keys, price, restore, deletion, staff permission, mass message, stopping all agents.
- When two platform staff exist, deletion of a business, full restore, key export and large refunds need a second person.
- Mass actions show the number affected, a sample, and typed confirmation, and run in stoppable batches.
- Every action is in an audit log that `/admin` cannot edit; a copy goes to separate storage.
- Emergency owner account with offline recovery codes. Its use alerts every owner contact.
- Critical alerts use at least two independent routes, for example SMS and Telegram.

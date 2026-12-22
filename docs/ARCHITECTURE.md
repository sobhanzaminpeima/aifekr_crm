# Architecture

## 1. Stack
Same family as AIFekr, so that code can be ported, but a new and clean project. Use current stable versions at install time and pin them.

| Concern | Choice |
| --- | --- |
| Language, web, API | TypeScript `strict`, Next.js App Router, npm |
| Database | PostgreSQL from the first day, Prisma |
| Jobs | Redis queue with a separate worker process |
| Sign-in | own accounts, phone code, sessions in the database, by SECURITY |
| UI | Tailwind, tokens and foundation components copied once from AIFekr |
| Validation | Zod at every boundary |
| Payment | Zarinpal adapter ported from AIFekr and extended |
| Files | S3-compatible storage, signed links |
| Tests | Vitest, Playwright, real PostgreSQL for integration tests |
| Local run | Docker Compose for PostgreSQL, Redis and storage |
| Deployment | own server or service for crm.aifekr.com, separate from aifekr.com |

## 2. Where code goes
```
src/lib/<module>        domain services; no page or request code
src/lib/orchestrator    tool registry, permission engine
src/lib/agents          agent definitions, evaluations
src/lib/channels        web chat, Telegram, SMS, email, Instagram, WhatsApp adapters
src/lib/payment         payment adapters
src/app/(app)           business area
src/app/admin           super admin
src/app/partner         resellers
src/app/shop            shops of our customers
services/worker         queues, webhooks, agent runs
```
Modules talk through services and events, never by writing each other's tables.

## 3. Tenancy
- Tenant = one `Business`. A user is global and joins through `Membership`. In this document `tenant_id` means `businessId`, which is required in every business table.
- Database roles: `crm_owner` (migrations only), `crm_app` (application, no BYPASSRLS), `crm_platform` (super admin; only platform tables and aggregate views, no customer content).
- Every tenant table follows this pattern:
```sql
ALTER TABLE "Contact" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Contact" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Contact"
  USING ("businessId" = nullif(current_setting('app.tenant_id', true), ''))
  WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), ''));
```
- Ids are `uuid` columns, so the real policy casts the setting with `::uuid`. This cast, the role `crm_definer` and the listed exceptions are in `docs/DECISIONS.md` (22 December 2026).
- `withTenant(ctx, fn)` opens a transaction and runs `select set_config('app.tenant_id', $1, true)`. The setting is transaction-local, so it is safe with a connection pool. No context means no rows.
- Child tables use composite foreign keys `(businessId, parentId)`. With Prisma, every tenant query runs inside the `withTenant()` transaction client.
- Jobs, cache keys, file paths and search queries all carry the tenant id.
- Webhooks find the tenant by a secret, unguessable connection id and verify the provider signature or secret first.

- Resellers: a business has an optional `reseller_id`. `/partner` uses its own database role with views limited to that reseller's businesses. Cross-reseller access is part of the isolation test.

## 4. Data model
The names below are concepts; use one Prisma naming style. IDs are UUIDv7 stored as text or uuid consistently. Business tables also have `created_at`, `updated_at`, `created_by_type`, `created_by_id`, `deleted_at`.

**Platform:** users, tenants (region, locale, currency, timezone, industry, status), memberships, roles, role_permissions, branches, invitations, plans, plan_limits, subscriptions, platform_invoices, module_flags, support_grants, platform_staff, announcements, resellers, reseller_members, reseller_brands, reseller_ledger, partner_threads, partner_messages, ai_providers, ai_models, ai_routes, agent_versions, sms_providers, sms_lines, sms_templates, tenant_backups, restore_requests, security_events.
**CRM:** contacts, companies, contact_identities (channel + external id), tags, pipelines, stages, deals, loss_reasons, activities, tasks, notes, files, custom_objects, custom_fields, custom_records, saved_views, import_jobs.
**Inbox:** channel_connections, conversations, messages, message_deliveries, canned_replies, knowledge_sources, knowledge_chunks.
**Agents:** agents, agent_settings, agent_runs, agent_steps, action_requests, action_executions, credit_ledger, usage_events.
**Commerce:** products, product_options, variants, price_rules, discounts, tax_rates, carts, orders, order_lines, returns, stock_items, stock_movements, warehouses.
**Money:** quotes, invoices, invoice_lines, payments, payment_links, instalment_plans, instalments, cheques, contracts, tax_submissions.
**Growth and service:** tickets, sla_policies, surveys, survey_responses, loyalty_accounts, loyalty_entries, coupons, segments, campaigns, campaign_recipients, consents, content_items, projects, milestones, appointments, resources, cases, case_documents, deadlines.
**ERP:** suppliers, purchase_orders, goods_receipts, employees, attendance, leave_requests, commission_rules, commission_entries, payroll_runs, accounts, journal_entries, journal_lines.
**System:** audit_log, domain_events (transactional outbox), idempotency_keys, api_keys, webhook_endpoints, webhook_deliveries, holidays, working_hours, business_voice, learned_rules, agent_feedback, sales_targets, referrals, notifications, automations, automation_runs.

Custom field values are JSONB validated against `custom_fields`. Stock, loyalty, credit and accounting balances come from append-only ledgers.

## 5. Agents and permission engine
**Flow:** event → job → agent run → model proposes a tool call → schema validation → role and scope check → permission engine → suggest, queue for approval, or execute → audit.

- Each tool declares: name, Zod input and output, required permission, risk (`read`, `low`, `high`, `forbidden_auto`), reversible or not, and a Persian summary function for the approval card.
- Levels per agent and tool: `suggest`, `approve`, `auto`. The effective level is the strictest of plan, tenant setting, agent setting and tool risk.
- `forbidden_auto` can never be automatic: money movement, discounts, refunds, price changes, deletion, bulk messages, contracts, tax submission, permission changes, data export.
- `action_requests` states: `pending → approved → executing → done | failed`, or `rejected`, `expired`, `superseded`. Approval is bound to a hash of the exact payload; editing creates a new request. On execution, recheck permission, expiry and that the target has not changed. Execution uses an idempotency key.
- The approver needs the permission for the underlying action. Approval works in the app and in the owner's linked Telegram chat; Telegram buttons carry opaque one-time tokens.
- The customer's identity comes from the conversation record, never from model output. An agent answering a customer can read only that customer's data.
- Limits per run: steps, tokens, cost and time. Loops and repeated failures hand over to a human.
- Agents say they are automated when asked and at the start of a conversation. They never invent price, stock, delivery time or policy: these come only from tools or the knowledge base. If the answer is not there, hand over.
- Clinics and lawyers: no medical diagnosis or legal advice; restricted fields are not sent to a model unless the tenant enables it.

**Model gateway:** interface `generate`, `stream`, `embed`, `transcribe`, `speak`, with adapters for (a) an OpenAI-compatible endpoint for self-hosted open models and (b) Anthropic, plus a deterministic fake for tests. The router uses region policy, task type and budget; easy tasks use the small model. Log model, tokens, cost and latency, not raw personal content.

**Credits:** charge only for a result. A conversation is `resolved` when the agent answered, no human took over, and the customer confirmed or stayed silent for 24 hours. Reopening the same issue within 72 hours reverses the charge. Handover is free. Owner sets a monthly cap; warn at 80%; at 100% the agent stops and messages go to humans. All thresholds are settings.

## 6. Channels
Adapter interface: `verifyWebhook`, `parseInbound`, `send`, `capabilities`. Inbound events are stored first, then processed; provider message id is unique. `capabilities` includes reply windows and automation rules; the engine must respect them and never use a human-only tag for automated text.

## 7. Integrations
Every provider sits behind an interface with a fake and contract tests. Real adapters are written only from official docs, disabled until credentials exist. **Zarinpal** is the gateway for Iran, in two separate uses:
- *Our income* (plans, credit): our own merchant id. Check with Zarinpal whether crm.aifekr.com needs its own gateway or may use the one of aifekr.com, and keep the two incomes separate in the books.
- *Income of our customers* (shop, invoice link): the customer's OWN merchant id, entered by the owner, encrypted and tested. Their money never passes through our account.
Send the amount in the unit the official documentation requires; toman and rial conversion has one function and tests. A verify answer of "already verified" is success only for the same payment and never delivers twice. Handle timeout and closed browser through reconciliation. Refund and settlement features only if the official documentation and the merchant's contract allow them.

Payment success is accepted only after server-side verification with the provider, matching amount and order.

## 8. Quality bars
- 95th percentile under 300 ms for list APIs with 100,000 contacts in one tenant (local benchmark, record the hardware).
- Cursor pagination, no N+1 queries, indexes start with `tenant_id`.
- Structured logs, error tracking hook, health endpoints, queue dashboard for super admin.
- Backup, restore, sign-in, load and failure rules: `docs/SECURITY.md`.
- Rate limits on login, OTP, webhooks, public shop and AI endpoints.

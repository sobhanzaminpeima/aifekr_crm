-- Before going back past stage 10 for good. Stop the program first, run this, and start the old one.
-- Take a copy before: docs/RUNBOOK.md. This deletes every automation, saved report, sales target, API
-- key and webhook, and all bills, payments and credits between a business and the platform. Export
-- those bills before: they are business papers. A business keeps its plan and its last day.
DROP TABLE "WebhookDelivery", "WebhookEndpoint", "ApiUse", "ApiKey", "Advice", "SalesTarget",
  "SavedReport", "AutomationRun", "AutomationVersion", "Automation", "CreditDispute", "WalletEntry",
  "PlatformPayment", "SubscriptionEvent", "PlatformInvoice", "SaleItem", "PlatformCounter";
DROP FUNCTION check_platform_invoice(), check_platform_payment(), check_wallet(), platform_costs(timestamptz, timestamptz),
  api_key_of(text), wallet_month(text), billing_refund(uuid), billing_day(), end_plan(text), start_trial(uuid),
  take_number(), billing_settle(uuid, text), use_plan_invoice(uuid), swap_seat(uuid, uuid), fit_plan(),
  billing_note(text, bigint, text), monthly_worth(uuid), billing_tenant(), billing_unused(),
  billing_rule(text, integer), plan_limit(text), current_plan_id();

ALTER TABLE "Subscription" DROP CONSTRAINT subscription_pause, DROP COLUMN "cancelledAt",
  DROP COLUMN "graceUntil", DROP COLUMN "lastCustomerId", DROP COLUMN "nextPriceId", DROP COLUMN "pauseMonths",
  DROP COLUMN "pausedUntil", DROP COLUMN "periodStart", DROP COLUMN "trialUsedAt";
ALTER TABLE "Membership" DROP COLUMN "viewOnly";

-- The program of stage 09 knows one limit. Another name would stop its page of plans.
DELETE FROM "PlanLimit" WHERE name IN ('customers','credits','automations','advice','api_calls');
ALTER TABLE "SubscriptionLimit" NO FORCE ROW LEVEL SECURITY;
DELETE FROM "SubscriptionLimit" WHERE name IN ('customers','credits','automations','advice','api_calls');
ALTER TABLE "SubscriptionLimit" FORCE ROW LEVEL SECURITY;
DELETE FROM "PlatformSetting" WHERE name = 'billing.rules';

ALTER TABLE "AgentRequest" NO FORCE ROW LEVEL SECURITY;
DELETE FROM "AgentRequest" WHERE payload->>'tool' = 'quote';
ALTER TABLE "AgentRequest" FORCE ROW LEVEL SECURITY;
ALTER TABLE "OutboxEvent" NO FORCE ROW LEVEL SECURITY;
DELETE FROM "OutboxEvent" WHERE topic IN ('billing.check','event.happened','automation.run','webhook.send');
ALTER TABLE "OutboxEvent" FORCE ROW LEVEL SECURITY;

-- The functions are gone, so nobody needs their rights any more. What older functions need comes back.
REVOKE ALL ON "Plan", "PlanPrice", "PlanLimit", "SubscriptionLimit", "PlatformSetting", "Subscription",
  "AgentCredit", "AgentRun", "Contact" FROM crm_definer;
GRANT SELECT (id, code, "isDefault") ON "Plan" TO crm_definer;
GRANT SELECT ("businessId", "planId", status, "endsAt"), INSERT ("businessId", "planId") ON "Subscription"
  TO crm_definer;
GRANT SELECT (id, units) ON "AgentCredit" TO crm_definer;
REVOKE SELECT ("createdAt") ON "Membership" FROM crm_definer;
REVOKE UPDATE ("updatedAt") ON "Subscription" FROM crm_app;
GRANT SELECT (id) ON "Contact" TO crm_definer;
GRANT SELECT ("createdAt", outcome) ON "AgentRun" TO crm_definer;

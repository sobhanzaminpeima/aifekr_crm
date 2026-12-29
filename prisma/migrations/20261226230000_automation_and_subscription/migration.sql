-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "viewOnly" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "cancelledAt" TIMESTAMPTZ(3),
ADD COLUMN     "graceUntil" TIMESTAMPTZ(3),
ADD COLUMN     "lastCustomerId" UUID,
ADD COLUMN     "nextPriceId" UUID,
ADD COLUMN     "pauseMonths" INTEGER,
ADD COLUMN     "pausedUntil" TIMESTAMPTZ(3),
ADD COLUMN     "periodStart" TIMESTAMPTZ(3),
ADD COLUMN     "trialUsedAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "Automation" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "runnerId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'off',
    "trigger" TEXT NOT NULL,
    "round" INTEGER NOT NULL DEFAULT 1,
    "stopReason" TEXT,
    "stoppedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Automation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationVersion" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "automationId" UUID NOT NULL,
    "round" INTEGER NOT NULL,
    "trigger" TEXT NOT NULL,
    "settings" JSONB NOT NULL,
    "steps" JSONB NOT NULL,
    "actorType" "ActorType" NOT NULL,
    "actorId" TEXT NOT NULL,

    CONSTRAINT "AutomationVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationRun" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "automationId" UUID NOT NULL,
    "round" INTEGER NOT NULL,
    "eventKey" TEXT NOT NULL,
    "subject" JSONB NOT NULL,
    "subjectKey" TEXT NOT NULL,
    "chain" UUID[],
    "state" TEXT NOT NULL DEFAULT 'waiting',
    "step" INTEGER NOT NULL DEFAULT 0,
    "resumeAt" TIMESTAMPTZ(3),
    "log" JSONB NOT NULL DEFAULT '[]',
    "isTest" BOOLEAN NOT NULL DEFAULT false,
    "reason" TEXT,

    CONSTRAINT "AutomationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedReport" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "ownerId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "spec" JSONB NOT NULL,
    "shared" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "SavedReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesTarget" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "branchId" UUID,
    "memberId" UUID,
    "key" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "amount" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "reachedAt" TIMESTAMPTZ(3),

    CONSTRAINT "SalesTarget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Advice" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "payload" JSONB,
    "state" TEXT NOT NULL DEFAULT 'open',
    "decidedBy" UUID,
    "decidedAt" TIMESTAMPTZ(3),
    "requestId" UUID,

    CONSTRAINT "Advice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiKey" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "memberId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "hint" TEXT NOT NULL,
    "scopes" TEXT[],
    "isTest" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),
    "lastUsedAt" TIMESTAMPTZ(3),
    "actorType" "ActorType" NOT NULL,
    "actorId" TEXT NOT NULL,

    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiUse" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "keyId" UUID NOT NULL,
    "day" DATE NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ApiUse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebhookEndpoint" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "url" TEXT NOT NULL,
    "secretBox" TEXT NOT NULL,
    "hint" TEXT NOT NULL,
    "events" TEXT[],
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "failingSince" TIMESTAMPTZ(3),
    "offReason" TEXT,
    "actorType" "ActorType" NOT NULL,
    "actorId" TEXT NOT NULL,

    CONSTRAINT "WebhookEndpoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebhookDelivery" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endpointId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'waiting',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAt" TIMESTAMPTZ(3),
    "code" INTEGER,
    "problem" TEXT,
    "sentAt" TIMESTAMPTZ(3),

    CONSTRAINT "WebhookDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformInvoice" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sourceId" UUID,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "number" INTEGER,
    "key" TEXT NOT NULL,
    "planId" UUID,
    "planPriceId" UUID,
    "itemId" UUID,
    "units" INTEGER,
    "title" JSONB NOT NULL,
    "buyer" JSONB NOT NULL,
    "periodStart" TIMESTAMPTZ(3),
    "periodEnd" TIMESTAMPTZ(3),
    "endedAt" TIMESTAMPTZ(3),
    "subtotal" BIGINT NOT NULL,
    "credit" BIGINT NOT NULL DEFAULT 0,
    "total" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "dueAt" TIMESTAMPTZ(3) NOT NULL,
    "paidAt" TIMESTAMPTZ(3),
    "note" TEXT,

    CONSTRAINT "PlatformInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformPayment" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "invoiceId" UUID NOT NULL,
    "method" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "provider" TEXT,
    "reference" TEXT,
    "tokenHash" TEXT,
    "receipt" TEXT,
    "round" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT NOT NULL DEFAULT '',
    "staffId" UUID,
    "verifiedAt" TIMESTAMPTZ(3),
    "testState" TEXT,
    "askedAt" TIMESTAMPTZ(3),
    "actorType" "ActorType" NOT NULL,
    "actorId" TEXT NOT NULL,

    CONSTRAINT "PlatformPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WalletEntry" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creditId" UUID,
    "invoiceId" UUID,
    "kind" TEXT NOT NULL,
    "bucket" TEXT NOT NULL,
    "units" INTEGER NOT NULL,
    "key" TEXT NOT NULL,
    "note" TEXT,

    CONSTRAINT "WalletEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreditDispute" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creditId" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "answer" TEXT,
    "staffId" UUID,
    "decidedAt" TIMESTAMPTZ(3),
    "actorType" "ActorType" NOT NULL,
    "actorId" TEXT NOT NULL,

    CONSTRAINT "CreditDispute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionEvent" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" TEXT NOT NULL,
    "planId" UUID NOT NULL,
    "monthly" BIGINT NOT NULL DEFAULT 0,
    "before" BIGINT NOT NULL DEFAULT 0,
    "currency" TEXT,
    "reason" TEXT,

    CONSTRAINT "SubscriptionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaleItem" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "kind" TEXT NOT NULL,
    "nameFa" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "units" INTEGER NOT NULL,
    "region" "Region" NOT NULL,
    "amount" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "retiredAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SaleItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformCounter" (
    "name" TEXT NOT NULL,
    "next" INTEGER NOT NULL,

    CONSTRAINT "PlatformCounter_pkey" PRIMARY KEY ("name")
);

-- CreateIndex
CREATE INDEX "Automation_businessId_status_trigger_idx" ON "Automation"("businessId", "status", "trigger");

-- CreateIndex
CREATE UNIQUE INDEX "Automation_businessId_id_key" ON "Automation"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AutomationVersion_businessId_id_key" ON "AutomationVersion"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AutomationVersion_businessId_automationId_round_key" ON "AutomationVersion"("businessId", "automationId", "round");

-- CreateIndex
CREATE INDEX "AutomationRun_businessId_automationId_id_idx" ON "AutomationRun"("businessId", "automationId", "id");

-- CreateIndex
CREATE INDEX "AutomationRun_businessId_automationId_subjectKey_createdAt_idx" ON "AutomationRun"("businessId", "automationId", "subjectKey", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AutomationRun_businessId_id_key" ON "AutomationRun"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AutomationRun_businessId_automationId_eventKey_key" ON "AutomationRun"("businessId", "automationId", "eventKey");

-- CreateIndex
CREATE INDEX "SavedReport_businessId_id_idx" ON "SavedReport"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SavedReport_businessId_id_key" ON "SavedReport"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SalesTarget_businessId_id_key" ON "SalesTarget"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SalesTarget_businessId_month_key_key" ON "SalesTarget"("businessId", "month", "key");

-- CreateIndex
CREATE INDEX "Advice_businessId_state_id_idx" ON "Advice"("businessId", "state", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Advice_businessId_id_key" ON "Advice"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Advice_businessId_key_key" ON "Advice"("businessId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "ApiKey_hash_key" ON "ApiKey"("hash");

-- CreateIndex
CREATE UNIQUE INDEX "ApiKey_businessId_id_key" ON "ApiKey"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ApiUse_businessId_id_key" ON "ApiUse"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ApiUse_businessId_day_keyId_key" ON "ApiUse"("businessId", "day", "keyId");

-- CreateIndex
CREATE UNIQUE INDEX "WebhookEndpoint_businessId_id_key" ON "WebhookEndpoint"("businessId", "id");

-- CreateIndex
CREATE INDEX "WebhookDelivery_businessId_endpointId_id_idx" ON "WebhookDelivery"("businessId", "endpointId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "WebhookDelivery_businessId_id_key" ON "WebhookDelivery"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "WebhookDelivery_businessId_endpointId_eventKey_key" ON "WebhookDelivery"("businessId", "endpointId", "eventKey");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformInvoice_number_key" ON "PlatformInvoice"("number");

-- CreateIndex
CREATE INDEX "PlatformInvoice_businessId_kind_status_idx" ON "PlatformInvoice"("businessId", "kind", "status");

-- CreateIndex
CREATE INDEX "PlatformInvoice_status_kind_dueAt_idx" ON "PlatformInvoice"("status", "kind", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformInvoice_businessId_id_key" ON "PlatformInvoice"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformInvoice_businessId_key_key" ON "PlatformInvoice"("businessId", "key");

-- CreateIndex
CREATE INDEX "PlatformPayment_businessId_invoiceId_id_idx" ON "PlatformPayment"("businessId", "invoiceId", "id");

-- CreateIndex
CREATE INDEX "PlatformPayment_status_method_id_idx" ON "PlatformPayment"("status", "method", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformPayment_businessId_id_key" ON "PlatformPayment"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformPayment_provider_reference_key" ON "PlatformPayment"("provider", "reference");

-- CreateIndex
CREATE INDEX "WalletEntry_businessId_id_idx" ON "WalletEntry"("businessId", "id");

-- CreateIndex
CREATE INDEX "WalletEntry_businessId_creditId_idx" ON "WalletEntry"("businessId", "creditId");

-- CreateIndex
CREATE UNIQUE INDEX "WalletEntry_businessId_id_key" ON "WalletEntry"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "WalletEntry_businessId_key_key" ON "WalletEntry"("businessId", "key");

-- CreateIndex
CREATE INDEX "CreditDispute_status_id_idx" ON "CreditDispute"("status", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CreditDispute_businessId_id_key" ON "CreditDispute"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CreditDispute_businessId_creditId_key" ON "CreditDispute"("businessId", "creditId");

-- CreateIndex
CREATE INDEX "SubscriptionEvent_businessId_id_idx" ON "SubscriptionEvent"("businessId", "id");

-- CreateIndex
CREATE INDEX "SubscriptionEvent_createdAt_idx" ON "SubscriptionEvent"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionEvent_businessId_id_key" ON "SubscriptionEvent"("businessId", "id");

-- AddForeignKey
ALTER TABLE "Automation" ADD CONSTRAINT "Automation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Automation" ADD CONSTRAINT "Automation_businessId_runnerId_fkey" FOREIGN KEY ("businessId", "runnerId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AutomationVersion" ADD CONSTRAINT "AutomationVersion_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AutomationVersion" ADD CONSTRAINT "AutomationVersion_businessId_automationId_fkey" FOREIGN KEY ("businessId", "automationId") REFERENCES "Automation"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AutomationRun" ADD CONSTRAINT "AutomationRun_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AutomationRun" ADD CONSTRAINT "AutomationRun_businessId_automationId_fkey" FOREIGN KEY ("businessId", "automationId") REFERENCES "Automation"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SavedReport" ADD CONSTRAINT "SavedReport_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SavedReport" ADD CONSTRAINT "SavedReport_businessId_ownerId_fkey" FOREIGN KEY ("businessId", "ownerId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SalesTarget" ADD CONSTRAINT "SalesTarget_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SalesTarget" ADD CONSTRAINT "SalesTarget_businessId_branchId_fkey" FOREIGN KEY ("businessId", "branchId") REFERENCES "Branch"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SalesTarget" ADD CONSTRAINT "SalesTarget_businessId_memberId_fkey" FOREIGN KEY ("businessId", "memberId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Advice" ADD CONSTRAINT "Advice_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_businessId_memberId_fkey" FOREIGN KEY ("businessId", "memberId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ApiUse" ADD CONSTRAINT "ApiUse_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ApiUse" ADD CONSTRAINT "ApiUse_businessId_keyId_fkey" FOREIGN KEY ("businessId", "keyId") REFERENCES "ApiKey"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "WebhookEndpoint" ADD CONSTRAINT "WebhookEndpoint_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "WebhookDelivery" ADD CONSTRAINT "WebhookDelivery_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "WebhookDelivery" ADD CONSTRAINT "WebhookDelivery_businessId_endpointId_fkey" FOREIGN KEY ("businessId", "endpointId") REFERENCES "WebhookEndpoint"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PlatformInvoice" ADD CONSTRAINT "PlatformInvoice_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PlatformInvoice" ADD CONSTRAINT "PlatformInvoice_businessId_sourceId_fkey" FOREIGN KEY ("businessId", "sourceId") REFERENCES "PlatformInvoice"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PlatformInvoice" ADD CONSTRAINT "PlatformInvoice_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "SaleItem"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PlatformPayment" ADD CONSTRAINT "PlatformPayment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PlatformPayment" ADD CONSTRAINT "PlatformPayment_businessId_invoiceId_fkey" FOREIGN KEY ("businessId", "invoiceId") REFERENCES "PlatformInvoice"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "WalletEntry" ADD CONSTRAINT "WalletEntry_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "WalletEntry" ADD CONSTRAINT "WalletEntry_businessId_creditId_fkey" FOREIGN KEY ("businessId", "creditId") REFERENCES "AgentCredit"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "WalletEntry" ADD CONSTRAINT "WalletEntry_businessId_invoiceId_fkey" FOREIGN KEY ("businessId", "invoiceId") REFERENCES "PlatformInvoice"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CreditDispute" ADD CONSTRAINT "CreditDispute_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CreditDispute" ADD CONSTRAINT "CreditDispute_businessId_creditId_fkey" FOREIGN KEY ("businessId", "creditId") REFERENCES "AgentCredit"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SubscriptionEvent" ADD CONSTRAINT "SubscriptionEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- ---------------------------------------------------------------- rows of one business
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Automation','AutomationVersion','AutomationRun','SavedReport','SalesTarget','Advice',
    'ApiKey','ApiUse','WebhookEndpoint','WebhookDelivery','PlatformInvoice','PlatformPayment','WalletEntry',
    'CreditDispute','SubscriptionEvent'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($policy$CREATE POLICY tenant_isolation ON %I
      USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)$policy$, t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO crm_app', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['AutomationVersion','WalletEntry','SubscriptionEvent'] LOOP
    EXECUTE format('CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON %I
      FOR EACH STATEMENT EXECUTE FUNCTION refuse_change()', t);
  END LOOP;
  -- What a business has with us: money, credits and its history. Nothing of its customers.
  FOREACH t IN ARRAY ARRAY['PlatformInvoice','PlatformPayment','WalletEntry','CreditDispute','SubscriptionEvent'] LOOP
    EXECUTE format('CREATE POLICY platform_reads ON %I FOR SELECT TO crm_platform USING (true)', t);
    EXECUTE format('GRANT SELECT ON %I TO crm_platform', t);
  END LOOP;
END $$;

GRANT UPDATE ("updatedAt",version,"deletedAt",name,status,trigger,round,"runnerId","stopReason","stoppedAt")
  ON "Automation" TO crm_app;
GRANT UPDATE ("updatedAt",version,state,step,"resumeAt",log,reason) ON "AutomationRun" TO crm_app;
GRANT UPDATE ("updatedAt",version,"deletedAt",name,spec,shared,"ownerId") ON "SavedReport" TO crm_app;
GRANT UPDATE ("updatedAt",version,"deletedAt",amount,currency,"reachedAt") ON "SalesTarget" TO crm_app;
GRANT UPDATE ("updatedAt",version,state,"decidedBy","decidedAt","requestId") ON "Advice" TO crm_app;
GRANT UPDATE ("updatedAt",version,name,"revokedAt","lastUsedAt") ON "ApiKey" TO crm_app;
GRANT UPDATE (count) ON "ApiUse" TO crm_app;
GRANT UPDATE ("updatedAt",version,"deletedAt",events,enabled,"failingSince","offReason") ON "WebhookEndpoint" TO crm_app;
GRANT UPDATE ("updatedAt",version,state,attempts,"nextAt",code,problem,"sentAt") ON "WebhookDelivery" TO crm_app;
GRANT UPDATE ("updatedAt",version,status) ON "PlatformInvoice" TO crm_app;
GRANT UPDATE ("updatedAt",version,status,round,"testState","askedAt") ON "PlatformPayment" TO crm_app;
-- The wishes of the owner. Plan, price, status and time change only by the functions below.
GRANT UPDATE ("nextPriceId","cancelledAt","pauseMonths","pausedUntil","updatedAt") ON "Subscription" TO crm_app;

GRANT SELECT ON "SaleItem" TO crm_app, crm_platform;
GRANT INSERT, UPDATE ("retiredAt") ON "SaleItem" TO crm_platform;
GRANT UPDATE ("updatedAt",version,status,note) ON "PlatformInvoice" TO crm_platform;
GRANT UPDATE ("updatedAt",version,status,"staffId",note) ON "PlatformPayment" TO crm_platform;
GRANT UPDATE ("updatedAt",version,status,answer,"staffId","decidedAt") ON "CreditDispute" TO crm_platform;
GRANT INSERT ON "WalletEntry", "SubscriptionEvent" TO crm_platform;
GRANT UPDATE ("nextPriceId","cancelledAt","pauseMonths","pausedUntil","graceUntil","periodStart") ON "Subscription" TO crm_platform;

CREATE UNIQUE INDEX "PlatformInvoice_one_open_plan" ON "PlatformInvoice" ("businessId")
  WHERE kind = 'plan' AND status = 'open';

ALTER TABLE "Automation" ADD CONSTRAINT automation_known
  CHECK (status IN ('off','on','stopped') AND round >= 1 AND (status <> 'stopped' OR "stopReason" IS NOT NULL));
ALTER TABLE "AutomationRun" ADD CONSTRAINT automation_run_known
  CHECK (state IN ('waiting','done','skipped','failed','stopped') AND step >= 0);
ALTER TABLE "SalesTarget" ADD CONSTRAINT target_known
  CHECK (amount > 0 AND num_nonnulls("branchId","memberId") <= 1 AND extract(epoch from month) IS NOT NULL);
ALTER TABLE "Advice" ADD CONSTRAINT advice_known CHECK (state IN ('open','done','dismissed','over'));
ALTER TABLE "WebhookDelivery" ADD CONSTRAINT delivery_known CHECK (state IN ('waiting','sent','failed'));
ALTER TABLE "PlatformInvoice" ADD CONSTRAINT platform_invoice_known CHECK (
  kind IN ('plan','item','refund') AND status IN ('open','paid','void','due','returned')
  AND subtotal > 0 AND credit >= 0 AND total = subtotal - credit AND total > 0
  AND (kind <> 'plan' OR num_nonnulls("planId","planPriceId","periodStart","periodEnd") = 4)
  AND (kind <> 'item' OR num_nonnulls("itemId",units) = 2)
  AND (kind = 'refund') = (status IN ('due','returned')) AND (kind = 'refund') = ("sourceId" IS NOT NULL)
  AND (status = 'paid') = ("paidAt" IS NOT NULL) AND (status = 'paid') = (number IS NOT NULL));
ALTER TABLE "PlatformPayment" ADD CONSTRAINT platform_payment_known CHECK (amount > 0
  AND method IN ('online','transfer') AND status IN ('started','reported','verified','failed')
  AND (status = 'verified') = ("verifiedAt" IS NOT NULL));
ALTER TABLE "WalletEntry" ADD CONSTRAINT wallet_known CHECK (units <> 0 AND bucket IN ('included','bought')
  AND kind IN ('included','expired','bought','charge','reversal','dispute')
  AND (kind IN ('charge','expired')) = (units < 0));
ALTER TABLE "CreditDispute" ADD CONSTRAINT dispute_known CHECK (status IN ('open','accepted','refused'));
ALTER TABLE "SaleItem" ADD CONSTRAINT sale_item_known CHECK (kind IN ('credit','setup') AND units >= 0
  AND (kind = 'credit') = (units > 0) AND amount > 0 AND (region = 'iran') = (currency = 'IRR'));
ALTER TABLE "Subscription" ADD CONSTRAINT subscription_pause CHECK ("pauseMonths" BETWEEN 1 AND 3);

-- ---------------------------------------------------------------- first rows
INSERT INTO "PlatformCounter" (name, next) VALUES ('invoice', 1001);
INSERT INTO "PlanLimit" ("planId", name, value)
SELECT p.id, v.name, v.value FROM "Plan" p JOIN (VALUES
  ('free','customers',500), ('free','credits',50), ('free','automations',1), ('free','advice',0), ('free','api_calls',0),
  ('basic','customers',5000), ('basic','credits',200), ('basic','automations',3), ('basic','advice',0), ('basic','api_calls',1000),
  ('professional','customers',NULL), ('professional','credits',1000), ('professional','automations',50),
  ('professional','advice',10), ('professional','api_calls',20000),
  ('enterprise','customers',NULL), ('enterprise','credits',NULL), ('enterprise','automations',NULL),
  ('enterprise','advice',NULL), ('enterprise','api_calls',NULL)) v (code, name, value) ON v.code = p.code;
-- A plan that the platform made itself loses nothing. The page of the plans shows the new limits.
INSERT INTO "PlanLimit" ("planId", name, value)
SELECT p.id, v.name, NULL FROM "Plan" p CROSS JOIN (VALUES ('customers'),('credits'),('automations'),('advice'),
  ('api_calls')) v (name) ON CONFLICT DO NOTHING;
INSERT INTO "SaleItem" (kind, "nameFa", "nameEn", units, region, amount, currency) VALUES
  ('credit', '۲۰۰ واحد اعتبار', '200 credits', 200, 'iran', 3900000, 'IRR'),
  ('credit', '۱٬۰۰۰ واحد اعتبار', '1,000 credits', 1000, 'iran', 15900000, 'IRR'),
  ('setup', 'راه‌اندازی با کمک ما', 'Setup with our help', 0, 'iran', 30000000, 'IRR'),
  ('credit', '۲۰۰ واحد اعتبار', '200 credits', 200, 'international', 1200, 'USD'),
  ('credit', '۱٬۰۰۰ واحد اعتبار', '1,000 credits', 1000, 'international', 4900, 'USD'),
  ('setup', 'راه‌اندازی با کمک ما', 'Setup with our help', 0, 'international', 9900, 'USD');

-- ---------------------------------------------------------------- plans and limits, read by the caller
CREATE FUNCTION current_plan_id() RETURNS uuid LANGUAGE sql STABLE
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT p.id FROM "Plan" p
  LEFT JOIN "Subscription" s ON s."planId" = p.id
    AND s."businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND s.status <> 'ended' AND (s.status <> 'trial' OR s."endsAt" > now())
  WHERE s.id IS NOT NULL OR p."isDefault" ORDER BY s.id IS NULL LIMIT 1
$$;
-- NULL: without a limit.
CREATE FUNCTION plan_limit(p_name text) RETURNS integer LANGUAGE sql STABLE
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT CASE WHEN o.name IS NOT NULL THEN o.value WHEN l.name IS NOT NULL THEN l.value ELSE 0 END
  FROM (SELECT 1) x
  LEFT JOIN "SubscriptionLimit" o ON o.name = p_name
    AND o."businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid
  LEFT JOIN "PlanLimit" l ON l.name = p_name AND l."planId" = current_plan_id()
$$;
CREATE FUNCTION billing_rule(p_name text, p_default integer) RETURNS integer LANGUAGE sql STABLE
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce((SELECT (value->>p_name)::integer FROM "PlatformSetting" WHERE name = 'billing.rules'), p_default)
$$;
-- What the paid and not yet used time is worth, at the start of this transaction or at another moment.
CREATE FUNCTION billing_unused(p_at timestamptz DEFAULT now()) RETURNS bigint LANGUAGE sql STABLE
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce(sum(floor(i.subtotal::numeric
      * extract(epoch FROM i."periodEnd" - greatest(i."periodStart", p_at))
      / extract(epoch FROM i."periodEnd" - i."periodStart"))), 0)::bigint
  FROM "PlatformInvoice" i
  WHERE i."businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND i.kind = 'plan' AND i.status = 'paid' AND i."endedAt" IS NULL AND i."periodEnd" > p_at
$$;
-- The bank or a person of ours is looking for this money. Such an invoice stays payable.
CREATE FUNCTION payment_waits(p_invoice uuid) RETURNS boolean LANGUAGE sql STABLE
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT EXISTS (SELECT FROM "PlatformPayment" WHERE "invoiceId" = p_invoice
    AND (status = 'reported' OR (status = 'started' AND "askedAt" IS NOT NULL)))
$$;

-- ---------------------------------------------------------------- what the application may write
-- An invoice of ours begins open, and costs what the price list says. The application can drop it, and
-- nothing else: only billing_settle() makes it paid.
CREATE FUNCTION check_platform_invoice() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  price "PlanPrice"%ROWTYPE;
  thing "SaleItem"%ROWTYPE;
  sub "Subscription"%ROWTYPE;
  place "Region";
  extra interval := '0';
BEGIN
  IF current_user <> 'crm_app' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status <> NEW.status AND NOT (OLD.status = 'open' AND NEW.status = 'void') THEN
      RAISE EXCEPTION 'only the database settles an invoice' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  SELECT region INTO place FROM "Business" WHERE id = NEW."businessId";
  SELECT * INTO sub FROM "Subscription" WHERE "businessId" = NEW."businessId";
  IF NEW.status = 'open' AND NEW.kind = 'plan' THEN
    SELECT * INTO price FROM "PlanPrice" WHERE id = NEW."planPriceId" AND "planId" = NEW."planId";
    IF sub.status = 'trial' AND sub."endsAt" > now() THEN extra := sub."endsAt" - now(); END IF;
    IF price.region = place AND price.amount = NEW.subtotal AND price.currency = NEW.currency
      AND (price.id = sub."planPriceId" OR price.id = (SELECT x.id FROM "PlanPrice" x
        WHERE x."planId" = price."planId" AND x.region = price.region AND x.period = price.period
          AND x."validFrom" <= clock_timestamp() ORDER BY x."validFrom" DESC, x.id DESC LIMIT 1))
      AND (NEW."planId" = sub."planId"
        OR EXISTS (SELECT FROM "Plan" p WHERE p.id = NEW."planId" AND p."retiredAt" IS NULL))
      AND NEW.credit <= billing_unused()
      AND NEW."periodStart" IN (now()::timestamptz(3), sub."endsAt")
      AND NEW."periodEnd" > NEW."periodStart" AND NEW."periodEnd" <= NEW."periodStart" + extra
        + (CASE price.period WHEN 'month' THEN interval '32 days' ELSE interval '367 days' END)
    THEN RETURN NEW; END IF;
  ELSIF NEW.status = 'open' AND NEW.kind = 'item' THEN
    SELECT * INTO thing FROM "SaleItem" WHERE id = NEW."itemId" AND "retiredAt" IS NULL;
    IF thing.region = place AND thing.amount = NEW.subtotal AND thing.currency = NEW.currency
      AND thing.units = NEW.units AND NEW.credit = 0
    THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'this is not what the price list says' USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER check_platform_invoice BEFORE INSERT OR UPDATE ON "PlatformInvoice"
  FOR EACH ROW EXECUTE FUNCTION check_platform_invoice();

CREATE FUNCTION check_platform_payment() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF current_user = 'crm_definer' OR current_user NOT LIKE 'crm\_%' OR current_user = 'crm_owner' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' AND NEW.status IN ('started','reported') AND EXISTS (SELECT FROM "PlatformInvoice" i
      WHERE i.id = NEW."invoiceId" AND i."businessId" = NEW."businessId" AND i.status = 'open'
        AND i.total = NEW.amount AND i.currency = NEW.currency) THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND (NEW.status = OLD.status
      OR (OLD.status IN ('started','reported') AND NEW.status = 'failed')) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'only the database settles a payment' USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER check_platform_payment BEFORE INSERT OR UPDATE ON "PlatformPayment"
  FOR EACH ROW EXECUTE FUNCTION check_platform_payment();

-- The application takes credits and gives back what it took. New ones come only from the plan or a payment.
CREATE FUNCTION check_wallet() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE taken bigint;
BEGIN
  IF current_user = 'crm_definer' OR current_user NOT LIKE 'crm\_%' OR current_user = 'crm_owner' THEN RETURN NEW; END IF;
  IF current_user = 'crm_app' THEN
    PERFORM 1 FROM "Business" WHERE id = NEW."businessId" FOR NO KEY UPDATE;
  END IF;
  SELECT coalesce(sum(units), 0) INTO taken FROM "WalletEntry"
    WHERE "businessId" = NEW."businessId" AND "creditId" = NEW."creditId" AND bucket = NEW.bucket;
  IF NEW."creditId" IS NULL OR NEW."invoiceId" IS NOT NULL THEN NULL;
  ELSIF NEW.kind = 'charge' AND current_user = 'crm_app' AND taken = 0 AND (plan_limit('credits') IS NULL OR NEW.units + (
      SELECT coalesce(sum(units), 0) FROM "WalletEntry"
      WHERE "businessId" = NEW."businessId" AND bucket = NEW.bucket) >= 0) THEN RETURN NEW;
  ELSIF taken + NEW.units <= 0 AND ((NEW.kind = 'reversal' AND current_user = 'crm_app')
      OR (NEW.kind = 'dispute' AND current_user = 'crm_platform')) THEN RETURN NEW;
  END IF;
  RAISE EXCEPTION 'these credits have no reason' USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER check_wallet BEFORE INSERT ON "WalletEntry" FOR EACH ROW EXECUTE FUNCTION check_wallet();

-- ---------------------------------------------------------------- crm_definer
GRANT SELECT ON "Plan", "PlanPrice", "PlanLimit", "SubscriptionLimit", "PlatformSetting", "SaleItem", "Subscription",
  "PlatformInvoice", "PlatformPayment", "WalletEntry", "Automation", "ApiKey", "AgentCredit" TO crm_definer;
GRANT SELECT ("businessId", id, "deletedAt", "mergedIntoId") ON "Contact" TO crm_definer;
GRANT SELECT ("businessId", id, "userId", role, status, "createdAt", "viewOnly"), UPDATE ("viewOnly", "updatedAt")
  ON "Membership" TO crm_definer;
GRANT SELECT ("businessId", cost, "createdAt", agent) ON "AgentRun" TO crm_definer;
GRANT UPDATE ("planId", "planPriceId", status, "startedAt", "periodStart", "endsAt", "nextPriceId", "cancelledAt",
  "pauseMonths", "pausedUntil", "graceUntil", "trialUsedAt", "lastCustomerId", "updatedAt") ON "Subscription" TO crm_definer;
GRANT INSERT, UPDATE (status, number, "paidAt", "endedAt", "periodStart", "periodEnd", version, "updatedAt")
  ON "PlatformInvoice" TO crm_definer;
GRANT UPDATE (status, receipt, "verifiedAt", version, "updatedAt") ON "PlatformPayment" TO crm_definer;
GRANT INSERT ON "WalletEntry", "SubscriptionEvent" TO crm_definer;
GRANT UPDATE (status, "stopReason", "stoppedAt", version, "updatedAt") ON "Automation" TO crm_definer;
GRANT SELECT, UPDATE ON "PlatformCounter" TO crm_definer;

GRANT CREATE ON SCHEMA public TO crm_definer;
SET ROLE crm_definer;

-- The business of the context, locked, so that two changes of money or plan never meet.
CREATE FUNCTION billing_tenant() RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := nullif(current_setting('app.tenant_id', true), '')::uuid;
BEGIN
  PERFORM 1 FROM public."Business" WHERE id = tenant FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'no business' USING ERRCODE = 'insufficient_privilege'; END IF;
  RETURN tenant;
END $$;

CREATE FUNCTION monthly_worth(p_price uuid) RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT CASE period WHEN 'month' THEN amount ELSE amount / 12 END FROM public."PlanPrice" WHERE id = p_price), 0)
$$;

CREATE FUNCTION billing_note(p_kind text, p_before bigint, p_reason text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO public."SubscriptionEvent" ("businessId", kind, "planId", monthly, before, currency, reason)
  SELECT s."businessId", p_kind, s."planId",
    CASE WHEN s.status IN ('active','past_due') THEN public.monthly_worth(s."planPriceId") ELSE 0 END, p_before,
    (SELECT currency FROM public."PlanPrice" WHERE id = s."planPriceId"), p_reason
  FROM public."Subscription" s WHERE s."businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid
$$;

-- After a change of plan: what is above its limits stays, and can only be read.
CREATE FUNCTION fit_plan() RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  tenant uuid := public.billing_tenant();
  most integer := public.plan_limit('users');
  cut uuid;
BEGIN
  UPDATE public."Membership" m SET "viewOnly" = x.over, "updatedAt" = now()
  FROM (SELECT id, most IS NOT NULL AND row_number() OVER (
          ORDER BY role <> 'owner', "viewOnly", "createdAt", id) > greatest(most, 1) AS over
        FROM public."Membership" WHERE "businessId" = tenant AND status = 'active') x
  WHERE m.id = x.id AND m."viewOnly" <> x.over;
  most := public.plan_limit('customers');
  IF most IS NOT NULL THEN
    SELECT id INTO cut FROM public."Contact" WHERE "businessId" = tenant AND "deletedAt" IS NULL AND "mergedIntoId" IS NULL
      ORDER BY id OFFSET greatest(most, 1) - 1 LIMIT 1;
  END IF;
  UPDATE public."Subscription" SET "lastCustomerId" = cut WHERE "businessId" = tenant AND "lastCustomerId" IS DISTINCT FROM cut;
  most := public.plan_limit('automations');
  IF most IS NOT NULL THEN
    UPDATE public."Automation" SET status = 'stopped', "stopReason" = 'plan', "stoppedAt" = now(), version = version + 1,
      "updatedAt" = now()
    WHERE id IN (SELECT id FROM public."Automation" WHERE "businessId" = tenant AND status = 'on' AND "deletedAt" IS NULL
      ORDER BY id OFFSET most);
  END IF;
END $$;

-- Another person works, and this one looks.
CREATE FUNCTION swap_seat(p_out uuid, p_in uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := public.billing_tenant();
BEGIN
  IF (SELECT count(*) FROM public."Membership" WHERE "businessId" = tenant AND status = 'active'
      AND ((id = p_out AND NOT "viewOnly" AND role <> 'owner') OR (id = p_in AND "viewOnly"))) <> 2 THEN
    RETURN false;
  END IF;
  UPDATE public."Membership" SET "viewOnly" = (id = p_out), "updatedAt" = now()
    WHERE "businessId" = tenant AND id IN (p_out, p_in);
  RETURN true;
END $$;

-- Puts a paid invoice of a plan to work.
CREATE FUNCTION use_plan_invoice(p_invoice uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  tenant uuid := public.billing_tenant();
  i public."PlatformInvoice"%ROWTYPE;
  s public."Subscription"%ROWTYPE;
  worth bigint;
BEGIN
  SELECT * INTO STRICT i FROM public."PlatformInvoice" WHERE id = p_invoice AND "businessId" = tenant AND status = 'paid';
  SELECT * INTO STRICT s FROM public."Subscription" WHERE "businessId" = tenant FOR UPDATE;
  worth := CASE WHEN s.status IN ('active','past_due') THEN public.monthly_worth(s."planPriceId") ELSE 0 END;
  UPDATE public."Subscription" SET "planId" = i."planId", "planPriceId" = i."planPriceId", status = 'active',
    "startedAt" = CASE WHEN s."planPriceId" IS DISTINCT FROM i."planPriceId" THEN now() ELSE s."startedAt" END,
    "periodStart" = i."periodStart", "endsAt" = i."periodEnd", "nextPriceId" = NULL, "graceUntil" = NULL,
    "pausedUntil" = NULL, "updatedAt" = now()
  WHERE "businessId" = tenant;
  PERFORM public.billing_note(CASE WHEN worth = 0 THEN 'start' WHEN s."planPriceId" = i."planPriceId" THEN 'renew'
    ELSE 'change' END, worth, NULL);
  PERFORM public.fit_plan();
END $$;

-- The one way to money of ours: the caller has asked the bank, or a person of ours has seen the transfer.
-- Money for an invoice that is not open any more is written down as money to give back.
CREATE FUNCTION billing_settle(p_payment uuid, p_receipt text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  tenant uuid := public.billing_tenant();
  p public."PlatformPayment"%ROWTYPE;
  i public."PlatformInvoice"%ROWTYPE;
  s public."Subscription"%ROWTYPE;
  begins timestamptz;
BEGIN
  SELECT * INTO p FROM public."PlatformPayment" WHERE id = p_payment AND "businessId" = tenant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'no such payment' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF p.status = 'verified' THEN RETURN 'already'; END IF;
  -- The application asks the bank about an online payment. A transfer is seen by a person of ours.
  IF (session_user = 'crm_app' AND (p.method <> 'online' OR p."askedAt" IS NULL)) OR p.status = 'failed' THEN
    RAISE EXCEPTION 'this payment is not for you to settle' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO STRICT i FROM public."PlatformInvoice" WHERE id = p."invoiceId" AND "businessId" = tenant FOR UPDATE;
  UPDATE public."PlatformPayment" SET status = 'verified', "verifiedAt" = clock_timestamp(), receipt = p_receipt,
    version = version + 1, "updatedAt" = now() WHERE id = p.id;
  -- What the credit stood for was given back or used in another way meanwhile: this money is not enough.
  IF i.status = 'open' AND i.credit > 0 AND i.credit > public.billing_unused(i."periodStart") THEN
    UPDATE public."PlatformInvoice" SET status = 'void', version = version + 1, "updatedAt" = now() WHERE id = i.id;
    i.status := 'void';
  END IF;
  IF i.status <> 'open' THEN
    INSERT INTO public."PlatformInvoice" ("businessId", kind, status, key, title, buyer, subtotal, total, currency, "dueAt", "sourceId")
      VALUES (tenant, 'refund', 'due', 'back:' || p.id, i.title, i.buyer, p.amount, p.amount, p.currency, now(), i.id);
    RETURN 'excess';
  END IF;
  SELECT * INTO STRICT s FROM public."Subscription" WHERE "businessId" = tenant;
  begins := i."periodStart";
  IF i.kind = 'plan' THEN
    -- The next period follows the present one. A new plan begins when its money is there.
    begins := CASE WHEN i.key LIKE 'renew:%' AND s."endsAt" IS NOT NULL AND s.status IN ('active','past_due')
      THEN s."endsAt" ELSE greatest(now(), i."periodStart") END;
  END IF;
  UPDATE public."PlatformInvoice" SET status = 'paid', "paidAt" = clock_timestamp(), version = version + 1, "updatedAt" = now(),
    number = x.taken, "periodStart" = begins, "periodEnd" = i."periodEnd" + (begins - i."periodStart")
  FROM (SELECT public.take_number() AS taken) x WHERE id = i.id;
  IF i.kind = 'item' THEN
    IF i.units > 0 THEN
      INSERT INTO public."WalletEntry" ("businessId", kind, bucket, units, key, "invoiceId")
        VALUES (tenant, 'bought', 'bought', i.units, 'bought:' || i.id, i.id);
    END IF;
  ELSE
    -- Who pays wants to stay.
    UPDATE public."Subscription" SET "cancelledAt" = NULL, "pauseMonths" = NULL WHERE "businessId" = tenant;
    IF begins <= now() THEN
      IF i.key NOT LIKE 'renew:%' THEN
        UPDATE public."PlatformInvoice" SET "endedAt" = now() WHERE "businessId" = tenant AND kind = 'plan'
          AND status = 'paid' AND "endedAt" IS NULL AND id <> i.id;
      END IF;
      PERFORM public.use_plan_invoice(i.id);
    END IF;
  END IF;
  RETURN 'paid';
END $$;
CREATE FUNCTION take_number() RETURNS integer LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
  UPDATE public."PlatformCounter" SET next = next + 1 WHERE name = 'invoice' RETURNING next - 1
$$;

CREATE FUNCTION start_trial(p_plan uuid) RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := public.billing_tenant(); ends timestamptz;
BEGIN
  UPDATE public."Subscription" SET "planId" = p_plan, "planPriceId" = NULL, status = 'trial', "trialUsedAt" = now(),
    "startedAt" = now(), "periodStart" = now(), "endsAt" = now() + make_interval(days => public.billing_rule('trialDays', 14)),
    "cancelledAt" = NULL, "pausedUntil" = NULL, "updatedAt" = now()
  WHERE "businessId" = tenant AND "trialUsedAt" IS NULL AND "planPriceId" IS NULL
    AND public.current_plan_id() = (SELECT id FROM public."Plan" WHERE "isDefault")
    AND EXISTS (SELECT FROM public."Plan" p JOIN public."PlanPrice" x ON x."planId" = p.id
      WHERE p.id = p_plan AND p."retiredAt" IS NULL AND NOT p."isDefault" AND x.amount > 0)
    AND NOT EXISTS (SELECT FROM public."PlatformInvoice" WHERE "businessId" = tenant AND kind = 'plan' AND status = 'paid')
  RETURNING "endsAt" INTO ends;
  IF ends IS NOT NULL THEN
    PERFORM public.billing_note('trial', 0, NULL);
    PERFORM public.fit_plan();
  END IF;
  RETURN ends;
END $$;

CREATE FUNCTION end_plan(p_why text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := public.billing_tenant(); s public."Subscription"%ROWTYPE; worth bigint;
BEGIN
  SELECT * INTO STRICT s FROM public."Subscription" WHERE "businessId" = tenant FOR UPDATE;
  worth := CASE WHEN s.status IN ('active','past_due') THEN public.monthly_worth(s."planPriceId") ELSE 0 END;
  UPDATE public."Subscription" SET status = 'ended', "graceUntil" = NULL, "updatedAt" = now(),
    "pausedUntil" = CASE WHEN p_why = 'pause' THEN greatest(now(), "endsAt") + make_interval(months => s."pauseMonths") END,
    "pauseMonths" = NULL,
    -- Who rests keeps the agreed price. Who leaves and comes back later pays the price of that day.
    "planPriceId" = CASE WHEN p_why = 'pause' THEN s."planPriceId" END
  WHERE "businessId" = tenant;
  UPDATE public."PlatformInvoice" SET status = 'void', version = version + 1, "updatedAt" = now()
    WHERE "businessId" = tenant AND kind = 'plan' AND status = 'open' AND NOT public.payment_waits(id);
  PERFORM public.billing_note(p_why, worth, NULL);
  PERFORM public.fit_plan();
END $$;

-- What time does to a subscription. Returns what happened, or nothing.
CREATE FUNCTION billing_day() RETURNS text LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := public.billing_tenant(); s public."Subscription"%ROWTYPE; upcoming uuid;
BEGIN
  SELECT * INTO s FROM public."Subscription" WHERE "businessId" = tenant FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF s.status = 'ended' THEN
    IF s."pausedUntil" <= now() THEN
      UPDATE public."Subscription" SET "pausedUntil" = NULL, "updatedAt" = now() WHERE "businessId" = tenant;
      RETURN 'pause_over';
    END IF;
    RETURN NULL;
  END IF;
  IF s."endsAt" > now() OR (s."endsAt" IS NULL AND s."cancelledAt" IS NULL) THEN RETURN NULL; END IF;
  SELECT id INTO upcoming FROM public."PlatformInvoice" WHERE "businessId" = tenant AND kind = 'plan' AND status = 'paid'
    AND "endedAt" IS NULL AND "periodStart" >= s."endsAt" ORDER BY "periodStart" LIMIT 1;
  IF upcoming IS NOT NULL THEN
    PERFORM public.use_plan_invoice(upcoming);
    RETURN 'renewed';
  END IF;
  IF s.status = 'trial' THEN PERFORM public.end_plan('trial_end'); RETURN 'trial_end'; END IF;
  IF s."pauseMonths" IS NOT NULL THEN PERFORM public.end_plan('pause'); RETURN 'pause'; END IF;
  IF s."cancelledAt" IS NOT NULL THEN PERFORM public.end_plan('cancelled'); RETURN 'cancelled'; END IF;
  IF s.status = 'active' THEN
    UPDATE public."Subscription" SET status = 'past_due', "updatedAt" = now(),
      "graceUntil" = "endsAt" + make_interval(days => public.billing_rule('graceDays', 7)) WHERE "businessId" = tenant;
    PERFORM public.billing_note('past_due', public.monthly_worth(s."planPriceId"), NULL);
    -- The worker was away for longer than the grace: the customer still gets a day to pay.
    UPDATE public."Subscription" SET "graceUntil" = greatest("graceUntil", now() + interval '1 day') WHERE "businessId" = tenant;
    RETURN 'past_due';
  END IF;
  IF s."graceUntil" <= now() THEN PERFORM public.end_plan('unpaid'); RETURN 'unpaid'; END IF;
  RETURN NULL;
END $$;

-- The money of a plan goes back within the days that the platform promises, once a year: what was paid
-- for it, what an earlier plan had left and was counted, and what is paid for the time after it.
CREATE FUNCTION billing_refund(p_invoice uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := public.billing_tenant(); i public."PlatformInvoice"%ROWTYPE; made uuid; back bigint;
BEGIN
  SELECT * INTO i FROM public."PlatformInvoice" WHERE id = p_invoice AND "businessId" = tenant AND kind = 'plan'
    AND status = 'paid' AND "endedAt" IS NULL AND "periodEnd" > now()
    AND "paidAt" > now() - make_interval(days => public.billing_rule('refundDays', 7)) FOR UPDATE;
  IF NOT FOUND OR EXISTS (SELECT FROM public."PlatformInvoice" WHERE "businessId" = tenant AND key LIKE 'refund:%'
      AND "createdAt" > now() - interval '365 days')
    OR EXISTS (SELECT FROM public."PlatformInvoice" x WHERE x."businessId" = tenant AND x.kind = 'plan'
      AND x.status = 'open' AND public.payment_waits(x.id)) THEN RETURN NULL; END IF;
  -- An open order may count on this money.
  UPDATE public."PlatformInvoice" SET status = 'void', version = version + 1, "updatedAt" = now()
    WHERE "businessId" = tenant AND kind = 'plan' AND status = 'open';
  WITH gone AS (
    UPDATE public."PlatformInvoice" SET "endedAt" = now(), version = version + 1, "updatedAt" = now()
    WHERE "businessId" = tenant AND kind = 'plan' AND status = 'paid' AND "endedAt" IS NULL
      AND "periodStart" >= i."periodStart" RETURNING subtotal
  ) SELECT sum(subtotal) INTO back FROM gone;
  INSERT INTO public."PlatformInvoice" ("businessId", kind, status, key, title, buyer, subtotal, total, currency, "dueAt", "sourceId")
    VALUES (tenant, 'refund', 'due', 'refund:' || i.id, i.title, i.buyer, back, back, i.currency, now(), i.id)
    RETURNING id INTO made;
  IF i."periodStart" <= now() THEN PERFORM public.end_plan('refund'); END IF;
  RETURN made;
END $$;

-- The credits of the plan for one month of the business. What is left of the month before is over.
CREATE FUNCTION wallet_month(p_month text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  tenant uuid := public.billing_tenant();
  most integer := public.plan_limit('credits');
  given bigint;
  rest bigint;
  turns integer;
BEGIN
  IF p_month !~ '^\d{4}-\d{2}$' OR EXISTS (SELECT FROM public."WalletEntry" WHERE "businessId" = tenant AND kind = 'included'
      AND split_part(key, ':', 2) > p_month)
    OR (SELECT count(DISTINCT split_part(key, ':', 2)) FROM public."WalletEntry" WHERE "businessId" = tenant
      AND kind = 'included' AND "createdAt" > now() - interval '25 days' AND split_part(key, ':', 2) <> p_month) > 1
  THEN RAISE EXCEPTION 'not a new month' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT sum(units) INTO given FROM public."WalletEntry" WHERE "businessId" = tenant AND kind = 'included'
    AND split_part(key, ':', 2) = p_month AND key NOT LIKE '%:even%';
  SELECT count(*) INTO turns FROM public."WalletEntry" WHERE "businessId" = tenant
    AND (key LIKE 'included:' || p_month || ':even%' OR key LIKE 'expired:' || p_month || '%');
  -- Once a month, and once more when a plan without a limit gets one in the middle of the month.
  IF given IS NULL AND (most IS NOT NULL OR turns = 0) THEN
    SELECT coalesce(sum(units), 0) INTO rest FROM public."WalletEntry" WHERE "businessId" = tenant AND bucket = 'included';
    -- A plan without a limit went below zero. That is no debt.
    IF rest < 0 THEN
      INSERT INTO public."WalletEntry" ("businessId", kind, bucket, units, key)
        VALUES (tenant, 'included', 'included', -rest, 'included:' || p_month || ':even:' || turns);
    ELSIF rest > 0 THEN
      INSERT INTO public."WalletEntry" ("businessId", kind, bucket, units, key)
        VALUES (tenant, 'expired', 'included', -rest, 'expired:' || p_month || ':' || turns);
    END IF;
  END IF;
  IF most > coalesce(given, 0) THEN
    INSERT INTO public."WalletEntry" ("businessId", kind, bucket, units, key)
      VALUES (tenant, 'included', 'included', most - coalesce(given, 0), 'included:' || p_month || ':' || most);
  END IF;
END $$;

-- Which business and member a key belongs to. The caller knows only its hash.
CREATE FUNCTION api_key_of(p_hash text) RETURNS TABLE ("keyId" uuid, "businessId" uuid, "userId" uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT k.id, k."businessId", k."memberId" FROM public."ApiKey" k JOIN public."Business" b ON b.id = k."businessId"
  WHERE k.hash = p_hash AND k."revokedAt" IS NULL AND (k."expiresAt" IS NULL OR k."expiresAt" > now())
    AND b.status = 'active'
$$;

-- For /admin: what the assistants of each business cost us, and how many units it was charged. No content.
-- A person of the platform also tells the owners what came of their money and their objections.
CREATE OR REPLACE FUNCTION alert_owners(p_business uuid, p_kind text, p_data jsonb) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  told integer;
BEGIN
  IF public.acting_staff() IS NULL
    OR p_kind NOT IN ('support_requested', 'support_ended', 'business_suspended', 'business_closed', 'business_opened',
      'plan_changed', 'erasure_approved', 'plan_paid', 'plan_paid_twice', 'plan_transfer_refused', 'plan_refunded',
      'credit_dispute_decided')
  THEN
    RAISE EXCEPTION 'The platform cannot send this alert' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO public."Alert" ("userId", "kind", "data")
    SELECT m."userId", p_kind, p_data || jsonb_build_object('business', b."name")
    FROM public."Membership" m JOIN public."Business" b ON b."id" = m."businessId"
    WHERE m."businessId" = p_business AND m."role" = 'owner' AND m."status" = 'active';
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $$;

CREATE FUNCTION platform_costs(p_from timestamptz, p_until timestamptz)
RETURNS TABLE ("businessId" uuid, runs integer, cost bigint, units integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT b.id, coalesce(r.runs, 0), coalesce(r.cost, 0), coalesce(w.units, 0) FROM public."Business" b
  LEFT JOIN (SELECT "businessId", count(*)::int AS runs, sum(cost)::bigint AS cost FROM public."AgentRun"
    WHERE "createdAt" >= p_from AND "createdAt" < p_until GROUP BY 1) r ON r."businessId" = b.id
  LEFT JOIN (SELECT "businessId", -sum(units)::int AS units FROM public."WalletEntry"
    WHERE kind IN ('charge','reversal','dispute') AND "createdAt" >= p_from AND "createdAt" < p_until GROUP BY 1) w
    ON w."businessId" = b.id
  WHERE r.runs > 0 OR w.units <> 0
$$;
RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM crm_definer;

REVOKE ALL ON FUNCTION current_plan_id(), plan_limit(text), billing_rule(text, integer), billing_unused(timestamptz),
  payment_waits(uuid),
  check_platform_invoice(), check_platform_payment(), check_wallet() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION current_plan_id(), plan_limit(text), billing_rule(text, integer), billing_unused(timestamptz)
  TO crm_app, crm_platform, crm_definer;
GRANT EXECUTE ON FUNCTION payment_waits(uuid) TO crm_definer;
SET ROLE crm_definer;
REVOKE ALL ON FUNCTION billing_tenant(), monthly_worth(uuid), billing_note(text, bigint, text), fit_plan(),
  swap_seat(uuid, uuid), use_plan_invoice(uuid), billing_settle(uuid, text), take_number(), start_trial(uuid),
  end_plan(text), billing_day(), billing_refund(uuid), wallet_month(text), api_key_of(text),
  platform_costs(timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION swap_seat(uuid, uuid), billing_settle(uuid, text), start_trial(uuid), billing_day(),
  billing_refund(uuid), wallet_month(text), api_key_of(text) TO crm_app;
-- Whoever has more people or automations than the plan allows gets fewer of them, never more.
GRANT EXECUTE ON FUNCTION fit_plan() TO crm_app;
GRANT EXECUTE ON FUNCTION fit_plan(), billing_settle(uuid, text), platform_costs(timestamptz, timestamptz) TO crm_platform;
RESET ROLE;

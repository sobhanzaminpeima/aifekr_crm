-- CreateTable
CREATE TABLE "AgentPolicy" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "name" TEXT NOT NULL,
    "level" TEXT NOT NULL DEFAULT 'suggest',
    "stopped" BOOLEAN NOT NULL DEFAULT false,
    "monthlyCap" INTEGER NOT NULL DEFAULT 100,
    "settings" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "AgentPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentRequest" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "userId" UUID NOT NULL,
    "agent" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "digest" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'pending',
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "approvedBy" UUID,
    "outputId" UUID,
    "targetVersion" INTEGER NOT NULL,
    "buttonHash" TEXT,

    CONSTRAINT "AgentRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentRun" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "userId" UUID NOT NULL,
    "agent" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "steps" TEXT[],
    "tokens" INTEGER NOT NULL DEFAULT 0,
    "cost" BIGINT NOT NULL DEFAULT 0,
    "elapsed" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AgentRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentCredit" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "eventKey" TEXT NOT NULL,
    "issue" TEXT NOT NULL,
    "agent" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "units" INTEGER NOT NULL,

    CONSTRAINT "AgentCredit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeEntry" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "search" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "state" TEXT NOT NULL,

    CONSTRAINT "KnowledgeEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffBotLink" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "chatId" TEXT,

    CONSTRAINT "StaffBotLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AgentPolicy_businessId_id_key" ON "AgentPolicy"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AgentPolicy_businessId_name_key" ON "AgentPolicy"("businessId", "name");

-- CreateIndex
CREATE INDEX "AgentRequest_businessId_state_id_idx" ON "AgentRequest"("businessId", "state", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AgentRequest_businessId_id_key" ON "AgentRequest"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AgentRequest_businessId_eventKey_key" ON "AgentRequest"("businessId", "eventKey");

-- CreateIndex
CREATE UNIQUE INDEX "AgentRun_businessId_id_key" ON "AgentRun"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AgentRun_businessId_eventKey_key" ON "AgentRun"("businessId", "eventKey");

-- CreateIndex
CREATE INDEX "AgentCredit_businessId_issue_createdAt_idx" ON "AgentCredit"("businessId", "issue", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AgentCredit_businessId_id_key" ON "AgentCredit"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AgentCredit_businessId_eventKey_key" ON "AgentCredit"("businessId", "eventKey");

-- CreateIndex
CREATE INDEX "KnowledgeEntry_businessId_state_id_idx" ON "KnowledgeEntry"("businessId", "state", "id");

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeEntry_businessId_id_key" ON "KnowledgeEntry"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StaffBotLink_businessId_id_key" ON "StaffBotLink"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StaffBotLink_businessId_userId_key" ON "StaffBotLink"("businessId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffBotLink_businessId_chatId_key" ON "StaffBotLink"("businessId", "chatId");

-- AddForeignKey
ALTER TABLE "AgentPolicy" ADD CONSTRAINT "AgentPolicy_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AgentRequest" ADD CONSTRAINT "AgentRequest_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AgentRequest" ADD CONSTRAINT "AgentRequest_businessId_userId_fkey" FOREIGN KEY ("businessId", "userId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AgentRun" ADD CONSTRAINT "AgentRun_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AgentRun" ADD CONSTRAINT "AgentRun_businessId_userId_fkey" FOREIGN KEY ("businessId", "userId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AgentCredit" ADD CONSTRAINT "AgentCredit_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "KnowledgeEntry" ADD CONSTRAINT "KnowledgeEntry_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StaffBotLink" ADD CONSTRAINT "StaffBotLink_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StaffBotLink" ADD CONSTRAINT "StaffBotLink_businessId_userId_fkey" FOREIGN KEY ("businessId", "userId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;


DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['AgentPolicy','AgentRequest','AgentRun','AgentCredit','KnowledgeEntry','StaffBotLink'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($policy$CREATE POLICY tenant_isolation ON %I
      USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)$policy$, t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO crm_app', t);
  END LOOP;
END $$;

GRANT UPDATE ("updatedAt",version,level,stopped,"monthlyCap",settings) ON "AgentPolicy" TO crm_app;
GRANT UPDATE ("updatedAt",version,state,"approvedBy","outputId","buttonHash") ON "AgentRequest" TO crm_app;
GRANT UPDATE ("updatedAt",version,"deletedAt",state) ON "KnowledgeEntry" TO crm_app;
GRANT UPDATE ("updatedAt",version,"tokenHash","expiresAt","chatId","deletedAt") ON "StaffBotLink" TO crm_app;
GRANT UPDATE ("deletedAt") ON "Task" TO crm_app;
ALTER TABLE "AgentPolicy" ADD CHECK ("monthlyCap" >= 0 AND level IN ('suggest','approve','auto'));
ALTER TABLE "AgentCredit" ADD CHECK (units BETWEEN -1 AND 1);
ALTER TABLE "AgentRequest" ADD CHECK (state IN ('pending','approved','executing','done','expired','rejected','superseded','undone','failed'));

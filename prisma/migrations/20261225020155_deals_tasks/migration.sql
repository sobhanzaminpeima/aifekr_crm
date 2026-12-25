-- CreateEnum
CREATE TYPE "DealState" AS ENUM ('open', 'won', 'lost');

-- CreateTable
CREATE TABLE "Pipeline" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "name" TEXT NOT NULL,

    CONSTRAINT "Pipeline_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PipelineStage" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "pipelineId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "state" "DealState" NOT NULL,

    CONSTRAINT "PipelineStage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Deal" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "title" TEXT NOT NULL,
    "branchId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "contactId" UUID NOT NULL,
    "stageId" UUID NOT NULL,
    "value" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "expectedOn" DATE,
    "lossReason" TEXT,

    CONSTRAINT "Deal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DealHistory" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dealId" UUID NOT NULL,
    "stageId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "actorId" TEXT NOT NULL,
    "reason" TEXT,

    CONSTRAINT "DealHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Task" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "title" TEXT NOT NULL,
    "branchId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "contactId" UUID NOT NULL,
    "dueAt" TIMESTAMPTZ(3) NOT NULL,
    "completedAt" TIMESTAMPTZ(3),
    "remindAt" TIMESTAMPTZ(3),
    "repeatDays" INTEGER,
    "dealId" UUID,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Pipeline_businessId_id_key" ON "Pipeline"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PipelineStage_businessId_id_key" ON "PipelineStage"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PipelineStage_businessId_pipelineId_position_key" ON "PipelineStage"("businessId", "pipelineId", "position");

-- CreateIndex
CREATE INDEX "Deal_businessId_branchId_id_idx" ON "Deal"("businessId", "branchId", "id");

-- CreateIndex
CREATE INDEX "Deal_businessId_ownerId_id_idx" ON "Deal"("businessId", "ownerId", "id");

-- CreateIndex
CREATE INDEX "Deal_businessId_contactId_id_idx" ON "Deal"("businessId", "contactId", "id");

-- CreateIndex
CREATE INDEX "Deal_businessId_stageId_updatedAt_id_idx" ON "Deal"("businessId", "stageId", "updatedAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Deal_businessId_id_key" ON "Deal"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Deal_businessId_contactId_id_key" ON "Deal"("businessId", "contactId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DealHistory_businessId_id_key" ON "DealHistory"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DealHistory_businessId_dealId_version_key" ON "DealHistory"("businessId", "dealId", "version");

-- CreateIndex
CREATE INDEX "Task_businessId_branchId_id_idx" ON "Task"("businessId", "branchId", "id");

-- CreateIndex
CREATE INDEX "Task_businessId_ownerId_id_idx" ON "Task"("businessId", "ownerId", "id");

-- CreateIndex
CREATE INDEX "Task_businessId_contactId_id_idx" ON "Task"("businessId", "contactId", "id");

-- CreateIndex
CREATE INDEX "Task_businessId_ownerId_completedAt_dueAt_id_idx" ON "Task"("businessId", "ownerId", "completedAt", "dueAt", "id");

-- CreateIndex
CREATE INDEX "Task_businessId_completedAt_remindAt_id_idx" ON "Task"("businessId", "completedAt", "remindAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Task_businessId_id_key" ON "Task"("businessId", "id");

-- AddForeignKey
ALTER TABLE "Pipeline" ADD CONSTRAINT "Pipeline_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PipelineStage" ADD CONSTRAINT "PipelineStage_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PipelineStage" ADD CONSTRAINT "PipelineStage_businessId_pipelineId_fkey" FOREIGN KEY ("businessId", "pipelineId") REFERENCES "Pipeline"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_businessId_branchId_fkey" FOREIGN KEY ("businessId", "branchId") REFERENCES "Branch"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_businessId_ownerId_fkey" FOREIGN KEY ("businessId", "ownerId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_businessId_contactId_fkey" FOREIGN KEY ("businessId", "contactId") REFERENCES "Contact"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_businessId_stageId_fkey" FOREIGN KEY ("businessId", "stageId") REFERENCES "PipelineStage"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DealHistory" ADD CONSTRAINT "DealHistory_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DealHistory" ADD CONSTRAINT "DealHistory_businessId_dealId_fkey" FOREIGN KEY ("businessId", "dealId") REFERENCES "Deal"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DealHistory" ADD CONSTRAINT "DealHistory_businessId_stageId_fkey" FOREIGN KEY ("businessId", "stageId") REFERENCES "PipelineStage"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_businessId_branchId_fkey" FOREIGN KEY ("businessId", "branchId") REFERENCES "Branch"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_businessId_ownerId_fkey" FOREIGN KEY ("businessId", "ownerId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_businessId_contactId_fkey" FOREIGN KEY ("businessId", "contactId") REFERENCES "Contact"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_businessId_contactId_dealId_fkey" FOREIGN KEY ("businessId", "contactId", "dealId") REFERENCES "Deal"("businessId", "contactId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE "Deal" ADD CONSTRAINT "deal_value" CHECK ("value" >= 0 AND "currency" IN ('IRR','USD','EUR','AED','TRY','JPY','KWD','OMR'));
ALTER TABLE "Task" ADD CONSTRAINT "task_recurrence" CHECK ("repeatDays" BETWEEN 1 AND 365 AND "remindAt" <= "dueAt");
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Pipeline','PipelineStage','Deal','DealHistory','Task'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($policy$CREATE POLICY tenant_isolation ON %I
      USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)$policy$, t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO crm_app', t);
  END LOOP;
END $$;
GRANT UPDATE ("stageId","version","updatedAt","lossReason","ownerId") ON "Deal" TO crm_app;
GRANT UPDATE ("completedAt","version","updatedAt","ownerId") ON "Task" TO crm_app;
SELECT allow_support('"Pipeline"');
SELECT allow_support('"PipelineStage"');
SELECT allow_support('"Deal"');
SELECT allow_support('"DealHistory"');
SELECT allow_support('"Task"');

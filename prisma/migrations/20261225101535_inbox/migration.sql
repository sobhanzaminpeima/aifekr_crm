-- CreateTable
CREATE TABLE "ChannelConnection" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "medium" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "secretHash" TEXT NOT NULL,
    "tokenBox" TEXT,
    "origins" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "branchId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,

    CONSTRAINT "ChannelConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelReceipt" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "connectionId" UUID NOT NULL,
    "eventId" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "processedAt" TIMESTAMPTZ(3),

    CONSTRAINT "ChannelReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "connectionId" UUID NOT NULL,
    "sender" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contactId" UUID,
    "branchId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'open',
    "lastInbound" TIMESTAMPTZ(3),
    "nextPosition" INTEGER NOT NULL DEFAULT 1,
    "optedOut" BOOLEAN NOT NULL DEFAULT false,
    "humanOnly" BOOLEAN NOT NULL DEFAULT false,
    "awaySent" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InboxMessage" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "conversationId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "direction" TEXT NOT NULL,
    "dedupe" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "status" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "providerId" TEXT,

    CONSTRAINT "InboxMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelConsent" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "conversationId" UUID NOT NULL,
    "purpose" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "source" TEXT NOT NULL,

    CONSTRAINT "ChannelConsent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChannelConnection_businessId_id_key" ON "ChannelConnection"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelReceipt_businessId_id_key" ON "ChannelReceipt"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelReceipt_businessId_connectionId_eventId_key" ON "ChannelReceipt"("businessId", "connectionId", "eventId");

-- CreateIndex
CREATE INDEX "Conversation_businessId_branchId_ownerId_updatedAt_idx" ON "Conversation"("businessId", "branchId", "ownerId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_businessId_id_key" ON "Conversation"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_businessId_connectionId_sender_key" ON "Conversation"("businessId", "connectionId", "sender");

-- CreateIndex
CREATE INDEX "InboxMessage_businessId_status_nextAttemptAt_idx" ON "InboxMessage"("businessId", "status", "nextAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "InboxMessage_businessId_id_key" ON "InboxMessage"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "InboxMessage_businessId_conversationId_position_key" ON "InboxMessage"("businessId", "conversationId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "InboxMessage_businessId_conversationId_dedupe_key" ON "InboxMessage"("businessId", "conversationId", "dedupe");

-- CreateIndex
CREATE INDEX "ChannelConsent_businessId_conversationId_purpose_id_idx" ON "ChannelConsent"("businessId", "conversationId", "purpose", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelConsent_businessId_id_key" ON "ChannelConsent"("businessId", "id");

-- AddForeignKey
ALTER TABLE "ChannelConnection" ADD CONSTRAINT "ChannelConnection_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ChannelConnection" ADD CONSTRAINT "ChannelConnection_businessId_branchId_fkey" FOREIGN KEY ("businessId", "branchId") REFERENCES "Branch"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ChannelConnection" ADD CONSTRAINT "ChannelConnection_businessId_ownerId_fkey" FOREIGN KEY ("businessId", "ownerId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ChannelReceipt" ADD CONSTRAINT "ChannelReceipt_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ChannelReceipt" ADD CONSTRAINT "ChannelReceipt_businessId_connectionId_fkey" FOREIGN KEY ("businessId", "connectionId") REFERENCES "ChannelConnection"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_businessId_branchId_fkey" FOREIGN KEY ("businessId", "branchId") REFERENCES "Branch"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_businessId_ownerId_fkey" FOREIGN KEY ("businessId", "ownerId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_businessId_connectionId_fkey" FOREIGN KEY ("businessId", "connectionId") REFERENCES "ChannelConnection"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_businessId_contactId_fkey" FOREIGN KEY ("businessId", "contactId") REFERENCES "Contact"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "InboxMessage" ADD CONSTRAINT "InboxMessage_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "InboxMessage" ADD CONSTRAINT "InboxMessage_businessId_conversationId_fkey" FOREIGN KEY ("businessId", "conversationId") REFERENCES "Conversation"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ChannelConsent" ADD CONSTRAINT "ChannelConsent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ChannelConsent" ADD CONSTRAINT "ChannelConsent_businessId_conversationId_fkey" FOREIGN KEY ("businessId", "conversationId") REFERENCES "Conversation"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ChannelConnection','ChannelReceipt','Conversation','InboxMessage','ChannelConsent'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($policy$CREATE POLICY tenant_isolation ON %I
      USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)$policy$, t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO crm_app', t);
  END LOOP;
END $$;
GRANT UPDATE ("updatedAt",version,"processedAt") ON "ChannelReceipt" TO crm_app;
GRANT UPDATE ("updatedAt",version,"ownerId",enabled,"secretHash","tokenBox",origins,label,"deletedAt") ON "ChannelConnection" TO crm_app;
GRANT UPDATE ("updatedAt",version,"ownerId","contactId",state,"lastInbound","nextPosition","optedOut","humanOnly","awaySent",name,"deletedAt") ON "Conversation" TO crm_app;
GRANT UPDATE ("updatedAt",version,status,attempts,"nextAttemptAt","providerId") ON "InboxMessage" TO crm_app;
ALTER TABLE "InboxMessage" ADD CONSTRAINT position_positive CHECK(position>0 AND attempts>=0);
ALTER TABLE "ChannelConnection" ADD CONSTRAINT medium_known CHECK(medium IN ('web','sms','telegram','email'));
ALTER TABLE "ChannelConsent" ADD CONSTRAINT consent_known CHECK(purpose IN ('inquiry','marketing') AND status IN ('granted','withdrawn'));

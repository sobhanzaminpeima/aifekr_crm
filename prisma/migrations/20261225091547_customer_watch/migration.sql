-- AlterTable
ALTER TABLE "ContactActivity" ADD COLUMN     "handover" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "mentionedId" UUID;

-- CreateTable
CREATE TABLE "ContactWatch" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "contactId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "ContactWatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ContactWatch_businessId_userId_deletedAt_id_idx" ON "ContactWatch"("businessId", "userId", "deletedAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ContactWatch_businessId_contactId_userId_key" ON "ContactWatch"("businessId", "contactId", "userId");

-- CreateIndex
CREATE INDEX "ContactActivity_businessId_mentionedId_id_idx" ON "ContactActivity"("businessId", "mentionedId", "id");

-- AddForeignKey
ALTER TABLE "ContactActivity" ADD CONSTRAINT "ContactActivity_businessId_mentionedId_fkey" FOREIGN KEY ("businessId", "mentionedId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ContactWatch" ADD CONSTRAINT "ContactWatch_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ContactWatch" ADD CONSTRAINT "ContactWatch_businessId_userId_fkey" FOREIGN KEY ("businessId", "userId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ContactWatch" ADD CONSTRAINT "ContactWatch_businessId_contactId_fkey" FOREIGN KEY ("businessId", "contactId") REFERENCES "Contact"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE "ContactActivity" ADD CONSTRAINT note_metadata CHECK
  (action='note' OR ("mentionedId" IS NULL AND NOT handover));
ALTER TABLE "ContactWatch" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ContactWatch" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ContactWatch"
 USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
 WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT,INSERT,UPDATE ("deletedAt","updatedAt",version) ON "ContactWatch" TO crm_app;

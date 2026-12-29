-- AlterTable
ALTER TABLE "Contact" ADD COLUMN     "mergedIntoId" UUID;

-- CreateTable
CREATE TABLE "ContactActivity" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "contactId" UUID NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactActivity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ContactActivity_businessId_contactId_id_idx" ON "ContactActivity"("businessId", "contactId", "id");

-- CreateIndex
CREATE INDEX "Contact_businessId_mergedIntoId_idx" ON "Contact"("businessId", "mergedIntoId");

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_businessId_mergedIntoId_fkey" FOREIGN KEY ("businessId", "mergedIntoId") REFERENCES "Contact"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ContactActivity" ADD CONSTRAINT "ContactActivity_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ContactActivity" ADD CONSTRAINT "ContactActivity_businessId_contactId_fkey" FOREIGN KEY ("businessId", "contactId") REFERENCES "Contact"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE "Contact" ADD CONSTRAINT "not_own_merge" CHECK ("mergedIntoId" IS DISTINCT FROM "id");
ALTER TABLE "ContactActivity" ADD CONSTRAINT "note_body" CHECK
  ((action='note' AND note IS NOT NULL AND length(btrim(note)) BETWEEN 1 AND 4000)
  OR (action<>'note' AND note IS NULL));
ALTER TABLE "ContactActivity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ContactActivity" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ContactActivity"
  USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT, INSERT ON "ContactActivity" TO crm_app;
GRANT UPDATE ("mergedIntoId") ON "Contact" TO crm_app;
SELECT allow_support('"ContactActivity"');

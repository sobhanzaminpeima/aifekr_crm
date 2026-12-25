-- CreateEnum
CREATE TYPE "ContactKind" AS ENUM ('person', 'company');

-- CreateTable
CREATE TABLE "Contact" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "companyId" UUID,
    "kind" "ContactKind" NOT NULL DEFAULT 'person',
    "name" TEXT NOT NULL,
    "searchName" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactIdentity" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "contactId" UUID NOT NULL,
    "channel" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "ContactIdentity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Contact_businessId_deletedAt_id_idx" ON "Contact"("businessId", "deletedAt", "id");

-- CreateIndex
CREATE INDEX "Contact_businessId_ownerId_deletedAt_id_idx" ON "Contact"("businessId", "ownerId", "deletedAt", "id");

-- CreateIndex
CREATE INDEX "Contact_businessId_branchId_deletedAt_id_idx" ON "Contact"("businessId", "branchId", "deletedAt", "id");

-- CreateIndex
CREATE INDEX "Contact_businessId_companyId_idx" ON "Contact"("businessId", "companyId");

-- CreateIndex
CREATE INDEX "Contact_businessId_searchName_id_idx" ON "Contact"("businessId", "searchName", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Contact_businessId_id_key" ON "Contact"("businessId", "id");

-- CreateIndex
CREATE INDEX "ContactIdentity_businessId_channel_value_deletedAt_idx" ON "ContactIdentity"("businessId", "channel", "value", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ContactIdentity_businessId_contactId_channel_value_key" ON "ContactIdentity"("businessId", "contactId", "channel", "value");

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_businessId_branchId_fkey" FOREIGN KEY ("businessId", "branchId") REFERENCES "Branch"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_businessId_ownerId_fkey" FOREIGN KEY ("businessId", "ownerId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_businessId_companyId_fkey" FOREIGN KEY ("businessId", "companyId") REFERENCES "Contact"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ContactIdentity" ADD CONSTRAINT "ContactIdentity_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ContactIdentity" ADD CONSTRAINT "ContactIdentity_businessId_contactId_fkey" FOREIGN KEY ("businessId", "contactId") REFERENCES "Contact"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE "Contact" ADD CONSTRAINT "contact_valid"
  CHECK ("version" > 0 AND length(btrim("name")) BETWEEN 1 AND 200
    AND length("searchName") BETWEEN 1 AND 300 AND "companyId" IS DISTINCT FROM "id"
    AND ("kind" = 'person' OR "companyId" IS NULL));
ALTER TABLE "ContactIdentity" ADD CONSTRAINT "contact_identity_valid"
  CHECK ("channel" ~ '^[a-z][a-z0-9_]{0,31}$' AND length("value") BETWEEN 1 AND 320);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Contact', 'ContactIdentity'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($policy$CREATE POLICY tenant_isolation ON %I
      USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)$policy$, t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE ("branchId", "ownerId", "companyId", "name", "searchName",
  "tags", "version", "updatedAt", "deletedAt") ON "Contact" TO crm_app;
GRANT SELECT, INSERT, UPDATE ("deletedAt") ON "ContactIdentity" TO crm_app;
SELECT allow_support('"Contact"');
SELECT allow_support('"ContactIdentity"');

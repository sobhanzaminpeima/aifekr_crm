-- CreateTable
CREATE TABLE "ContactImport" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'preview',
    "policy" TEXT NOT NULL,
    "mapping" JSONB NOT NULL,
    "headers" TEXT[],
    "total" INTEGER NOT NULL,
    "added" INTEGER NOT NULL DEFAULT 0,
    "skipped" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ContactImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactImportRow" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "importId" UUID NOT NULL,
    "row" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "problems" JSONB NOT NULL,
    "original" JSONB NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'ready',
    "contactId" UUID,

    CONSTRAINT "ContactImportRow_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ContactImport_businessId_actorId_createdAt_idx" ON "ContactImport"("businessId", "actorId", "createdAt");

-- CreateIndex
CREATE INDEX "ContactImport_businessId_branchId_idx" ON "ContactImport"("businessId", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX "ContactImport_businessId_id_key" ON "ContactImport"("businessId", "id");

-- CreateIndex
CREATE INDEX "ContactImportRow_businessId_importId_state_row_idx" ON "ContactImportRow"("businessId", "importId", "state", "row");

-- CreateIndex
CREATE INDEX "ContactImportRow_businessId_contactId_idx" ON "ContactImportRow"("businessId", "contactId");

-- CreateIndex
CREATE UNIQUE INDEX "ContactImportRow_businessId_importId_row_key" ON "ContactImportRow"("businessId", "importId", "row");

-- AddForeignKey
ALTER TABLE "ContactImport" ADD CONSTRAINT "ContactImport_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ContactImport" ADD CONSTRAINT "ContactImport_businessId_actorId_fkey" FOREIGN KEY ("businessId", "actorId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ContactImport" ADD CONSTRAINT "ContactImport_businessId_branchId_fkey" FOREIGN KEY ("businessId", "branchId") REFERENCES "Branch"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ContactImportRow" ADD CONSTRAINT "ContactImportRow_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ContactImportRow" ADD CONSTRAINT "ContactImportRow_businessId_importId_fkey" FOREIGN KEY ("businessId", "importId") REFERENCES "ContactImport"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ContactImportRow" ADD CONSTRAINT "ContactImportRow_businessId_contactId_fkey" FOREIGN KEY ("businessId", "contactId") REFERENCES "Contact"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE "ContactImport" ADD CONSTRAINT "import_state" CHECK
 (status IN ('preview','queued','done','undone') AND policy IN ('skip','keep')
 AND version>0 AND total BETWEEN 1 AND 100000 AND added>=0 AND skipped>=0 AND added+skipped<=total);
ALTER TABLE "ContactImportRow" ADD CONSTRAINT "import_line_state" CHECK
 (state IN ('ready','added','invalid','duplicate') AND row>0 AND ("contactId" IS NOT NULL)=(state='added')
 AND jsonb_typeof(data)='object' AND jsonb_typeof(original)='array' AND jsonb_typeof(problems)='array');
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ContactImport','ContactImportRow'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($policy$CREATE POLICY tenant_isolation ON %I
      USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)$policy$, t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO crm_app', t);
  END LOOP;
END $$;
GRANT UPDATE (status,added,skipped,version,"updatedAt") ON "ContactImport" TO crm_app;
GRANT UPDATE (state,"contactId") ON "ContactImportRow" TO crm_app;

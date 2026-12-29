-- CreateTable
CREATE TABLE "RecordKind" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "name" TEXT NOT NULL,
    "single" BOOLEAN NOT NULL,
    "fields" JSONB NOT NULL,

    CONSTRAINT "RecordKind_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerEntry" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "kindId" UUID NOT NULL,
    "contactId" UUID NOT NULL,
    "data" JSONB NOT NULL,
    "search" JSONB NOT NULL,

    CONSTRAINT "CustomerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntryView" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "kindId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "term" TEXT NOT NULL,

    CONSTRAINT "EntryView_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RecordKind_businessId_deletedAt_id_idx" ON "RecordKind"("businessId", "deletedAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "RecordKind_businessId_id_key" ON "RecordKind"("businessId", "id");

-- CreateIndex
CREATE INDEX "CustomerEntry_businessId_kindId_id_idx" ON "CustomerEntry"("businessId", "kindId", "id");

-- CreateIndex
CREATE INDEX "CustomerEntry_businessId_contactId_kindId_idx" ON "CustomerEntry"("businessId", "contactId", "kindId");

-- CreateIndex
CREATE UNIQUE INDEX "CustomerEntry_businessId_id_key" ON "CustomerEntry"("businessId", "id");

-- CreateIndex
CREATE INDEX "EntryView_businessId_userId_kindId_id_idx" ON "EntryView"("businessId", "userId", "kindId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "EntryView_businessId_id_key" ON "EntryView"("businessId", "id");

-- AddForeignKey
ALTER TABLE "RecordKind" ADD CONSTRAINT "RecordKind_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CustomerEntry" ADD CONSTRAINT "CustomerEntry_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CustomerEntry" ADD CONSTRAINT "CustomerEntry_businessId_kindId_fkey" FOREIGN KEY ("businessId", "kindId") REFERENCES "RecordKind"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CustomerEntry" ADD CONSTRAINT "CustomerEntry_businessId_contactId_fkey" FOREIGN KEY ("businessId", "contactId") REFERENCES "Contact"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "EntryView" ADD CONSTRAINT "EntryView_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "EntryView" ADD CONSTRAINT "EntryView_businessId_kindId_fkey" FOREIGN KEY ("businessId", "kindId") REFERENCES "RecordKind"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "EntryView" ADD CONSTRAINT "EntryView_businessId_userId_fkey" FOREIGN KEY ("businessId", "userId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;


DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['RecordKind','CustomerEntry','EntryView'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($policy$CREATE POLICY tenant_isolation ON %I
      USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)$policy$, t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO crm_app', t);
  END LOOP;
END $$;
GRANT UPDATE ("updatedAt","deletedAt",version,data,search) ON "CustomerEntry" TO crm_app;
ALTER TABLE "RecordKind" ADD CONSTRAINT fields_array CHECK(jsonb_typeof(fields)='array');
ALTER TABLE "CustomerEntry" ADD CONSTRAINT entry_data CHECK(jsonb_typeof(data)='object' AND jsonb_typeof(search)='object' AND version>0);

-- CreateTable
CREATE TABLE "CustomerFile" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "contactId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "digest" TEXT NOT NULL,
    "received" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'uploading',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "CustomerFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CustomerFile_businessId_actorId_idx" ON "CustomerFile"("businessId", "actorId");

-- CreateIndex
CREATE UNIQUE INDEX "CustomerFile_businessId_id_key" ON "CustomerFile"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CustomerFile_businessId_contactId_actorId_digest_key" ON "CustomerFile"("businessId", "contactId", "actorId", "digest");

-- AddForeignKey
ALTER TABLE "CustomerFile" ADD CONSTRAINT "CustomerFile_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CustomerFile" ADD CONSTRAINT "CustomerFile_businessId_actorId_fkey" FOREIGN KEY ("businessId", "actorId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CustomerFile" ADD CONSTRAINT "CustomerFile_businessId_contactId_fkey" FOREIGN KEY ("businessId", "contactId") REFERENCES "Contact"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE "CustomerFile" ADD CONSTRAINT valid_upload CHECK
 (size BETWEEN 1 AND 20971520 AND received BETWEEN 0 AND size AND digest ~ '^[a-f0-9]{64}$' AND version>0
 AND status IN ('uploading','locked','blocked','clean') AND (status='uploading' OR received=size));
ALTER TABLE "CustomerFile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CustomerFile" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "CustomerFile"
 USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
 WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid);
GRANT SELECT,INSERT,UPDATE ("updatedAt","deletedAt",version,received,status) ON "CustomerFile" TO crm_app;

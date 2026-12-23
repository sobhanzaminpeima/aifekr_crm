-- CreateTable
CREATE TABLE "PublicHoliday" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "country" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "nameFa" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicHoliday_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClosedDay" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "day" DATE NOT NULL,
    "name" TEXT NOT NULL,
    "createdByType" "ActorType" NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "ClosedDay_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PublicHoliday_country_day_nameFa_key" ON "PublicHoliday"("country", "day", "nameFa");

-- CreateIndex
CREATE UNIQUE INDEX "ClosedDay_businessId_day_key" ON "ClosedDay"("businessId", "day");

-- AddForeignKey
ALTER TABLE "ClosedDay" ADD CONSTRAINT "ClosedDay_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- ---------------------------------------------------------------- security
-- The same for every business, so it has no businessId. The application can only read it.
GRANT SELECT ON "PublicHoliday" TO crm_app;
GRANT SELECT, INSERT, UPDATE ("day", "nameFa", "nameEn", "updatedAt"), DELETE
  ON "PublicHoliday" TO crm_platform;

ALTER TABLE "ClosedDay" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ClosedDay" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ClosedDay"
  USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- No DELETE: a closed day that is taken back keeps its row, with "deletedAt".
GRANT SELECT, INSERT, UPDATE ("name", "deletedAt", "updatedAt") ON "ClosedDay" TO crm_app;

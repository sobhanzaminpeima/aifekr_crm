BEGIN;
-- AlterTable
ALTER TABLE "Cart" ADD COLUMN     "consentedAt" TIMESTAMPTZ(3),
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "remindAt" TIMESTAMPTZ(3),
ADD COLUMN     "reminded" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "tokenHash" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "delivery" TEXT,
ADD COLUMN     "saleKey" TEXT,
ADD COLUMN     "shiftId" UUID,
ADD COLUMN     "zoneId" UUID;

-- CreateTable
CREATE TABLE "Store" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "theme" TEXT NOT NULL DEFAULT 'simple',
    "colour" TEXT,
    "texts" JSONB NOT NULL DEFAULT '{}',
    "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "domain" TEXT,
    "domainToken" TEXT,
    "domainProvedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Store_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StorePage" (
    "storeId" UUID NOT NULL,
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "description" TEXT,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "StorePage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BranchPrice" (
    "variantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "price" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "BranchPrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockTransfer" (
    "receiverId" UUID,
    "approverId" UUID,
    "requesterId" UUID NOT NULL,
    "destinationId" UUID NOT NULL,
    "sourceId" UUID NOT NULL,
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "key" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'asked',
    "decidedAt" TIMESTAMPTZ(3),
    "receivedAt" TIMESTAMPTZ(3),

    CONSTRAINT "StockTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockTransferLine" (
    "variantId" UUID NOT NULL,
    "transferId" UUID NOT NULL,
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "quantity" INTEGER NOT NULL,
    "received" INTEGER,

    CONSTRAINT "StockTransferLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Till" (
    "branchId" UUID NOT NULL,
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Till_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TillShift" (
    "closerId" UUID,
    "cashierId" UUID NOT NULL,
    "tillId" UUID NOT NULL,
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "currency" TEXT NOT NULL,
    "openedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMPTZ(3),
    "expected" BIGINT,
    "counted" BIGINT,

    CONSTRAINT "TillShift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TillEntry" (
    "actorId" UUID NOT NULL,
    "orderId" UUID,
    "shiftId" UUID NOT NULL,
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "key" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,

    CONSTRAINT "TillEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TillConflict" (
    "deciderId" UUID,
    "variantId" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "missing" INTEGER NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'open',
    "decidedAt" TIMESTAMPTZ(3),
    "resolution" TEXT,

    CONSTRAINT "TillConflict_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShippingZone" (
    "branchId" UUID NOT NULL,
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "places" JSONB NOT NULL,
    "fee" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "freeFrom" BIGINT,
    "days" INTEGER NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "ShippingZone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Parcel" (
    "orderId" UUID NOT NULL,
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "carrier" TEXT NOT NULL,
    "trackingCode" TEXT,
    "label" TEXT,
    "state" TEXT NOT NULL DEFAULT 'ready',
    "key" TEXT NOT NULL,

    CONSTRAINT "Parcel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ParcelEvent" (
    "parcelId" UUID NOT NULL,
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "position" INTEGER NOT NULL,
    "key" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "note" TEXT,

    CONSTRAINT "ParcelEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Store_slug_key" ON "Store"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Store_businessId_id_key" ON "Store"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Store_businessId_key" ON "Store"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "StorePage_businessId_id_key" ON "StorePage"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StorePage_businessId_storeId_slug_key" ON "StorePage"("businessId", "storeId", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "BranchPrice_businessId_id_key" ON "BranchPrice"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BranchPrice_businessId_branchId_variantId_key" ON "BranchPrice"("businessId", "branchId", "variantId");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransfer_businessId_id_key" ON "StockTransfer"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransfer_businessId_key_key" ON "StockTransfer"("businessId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransferLine_businessId_id_key" ON "StockTransferLine"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransferLine_businessId_transferId_variantId_key" ON "StockTransferLine"("businessId", "transferId", "variantId");

-- CreateIndex
CREATE UNIQUE INDEX "Till_businessId_id_key" ON "Till"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Till_businessId_branchId_name_key" ON "Till"("businessId", "branchId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "TillShift_businessId_id_key" ON "TillShift"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TillShift_businessId_id_currency_key" ON "TillShift"("businessId", "id", "currency");

-- CreateIndex
CREATE UNIQUE INDEX "TillEntry_businessId_id_key" ON "TillEntry"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TillEntry_businessId_key_key" ON "TillEntry"("businessId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "TillEntry_businessId_shiftId_position_key" ON "TillEntry"("businessId", "shiftId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "TillConflict_businessId_id_key" ON "TillConflict"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TillConflict_businessId_orderId_variantId_key" ON "TillConflict"("businessId", "orderId", "variantId");

-- CreateIndex
CREATE UNIQUE INDEX "ShippingZone_businessId_id_key" ON "ShippingZone"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Parcel_businessId_id_key" ON "Parcel"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Parcel_businessId_key_key" ON "Parcel"("businessId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "Parcel_businessId_carrier_trackingCode_key" ON "Parcel"("businessId", "carrier", "trackingCode");

-- CreateIndex
CREATE UNIQUE INDEX "ParcelEvent_businessId_id_key" ON "ParcelEvent"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ParcelEvent_businessId_parcelId_position_key" ON "ParcelEvent"("businessId", "parcelId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "ParcelEvent_businessId_parcelId_key_key" ON "ParcelEvent"("businessId", "parcelId", "key");

-- CreateIndex
CREATE INDEX "Cart_businessId_remindAt_idx" ON "Cart"("businessId", "remindAt");

-- CreateIndex
CREATE UNIQUE INDEX "Cart_businessId_tokenHash_key" ON "Cart"("businessId", "tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "Order_businessId_saleKey_key" ON "Order"("businessId", "saleKey");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_businessId_shiftId_fkey" FOREIGN KEY ("businessId", "shiftId") REFERENCES "TillShift"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_businessId_zoneId_fkey" FOREIGN KEY ("businessId", "zoneId") REFERENCES "ShippingZone"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Store" ADD CONSTRAINT "Store_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StorePage" ADD CONSTRAINT "StorePage_businessId_storeId_fkey" FOREIGN KEY ("businessId", "storeId") REFERENCES "Store"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StorePage" ADD CONSTRAINT "StorePage_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BranchPrice" ADD CONSTRAINT "BranchPrice_businessId_variantId_fkey" FOREIGN KEY ("businessId", "variantId") REFERENCES "ProductVariant"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BranchPrice" ADD CONSTRAINT "BranchPrice_businessId_branchId_fkey" FOREIGN KEY ("businessId", "branchId") REFERENCES "Branch"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BranchPrice" ADD CONSTRAINT "BranchPrice_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_businessId_receiverId_fkey" FOREIGN KEY ("businessId", "receiverId") REFERENCES "Membership"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_businessId_approverId_fkey" FOREIGN KEY ("businessId", "approverId") REFERENCES "Membership"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_businessId_requesterId_fkey" FOREIGN KEY ("businessId", "requesterId") REFERENCES "Membership"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_businessId_destinationId_fkey" FOREIGN KEY ("businessId", "destinationId") REFERENCES "Warehouse"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_businessId_sourceId_fkey" FOREIGN KEY ("businessId", "sourceId") REFERENCES "Warehouse"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockTransferLine" ADD CONSTRAINT "StockTransferLine_businessId_variantId_fkey" FOREIGN KEY ("businessId", "variantId") REFERENCES "ProductVariant"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockTransferLine" ADD CONSTRAINT "StockTransferLine_businessId_transferId_fkey" FOREIGN KEY ("businessId", "transferId") REFERENCES "StockTransfer"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockTransferLine" ADD CONSTRAINT "StockTransferLine_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Till" ADD CONSTRAINT "Till_businessId_branchId_fkey" FOREIGN KEY ("businessId", "branchId") REFERENCES "Branch"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Till" ADD CONSTRAINT "Till_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TillShift" ADD CONSTRAINT "TillShift_businessId_closerId_fkey" FOREIGN KEY ("businessId", "closerId") REFERENCES "Membership"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TillShift" ADD CONSTRAINT "TillShift_businessId_cashierId_fkey" FOREIGN KEY ("businessId", "cashierId") REFERENCES "Membership"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TillShift" ADD CONSTRAINT "TillShift_businessId_tillId_fkey" FOREIGN KEY ("businessId", "tillId") REFERENCES "Till"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TillShift" ADD CONSTRAINT "TillShift_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TillEntry" ADD CONSTRAINT "TillEntry_businessId_actorId_fkey" FOREIGN KEY ("businessId", "actorId") REFERENCES "Membership"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TillEntry" ADD CONSTRAINT "TillEntry_businessId_orderId_fkey" FOREIGN KEY ("businessId", "orderId") REFERENCES "Order"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TillEntry" ADD CONSTRAINT "TillEntry_businessId_shiftId_currency_fkey" FOREIGN KEY ("businessId", "shiftId", "currency") REFERENCES "TillShift"("businessId", "id", "currency") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TillEntry" ADD CONSTRAINT "TillEntry_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TillConflict" ADD CONSTRAINT "TillConflict_businessId_deciderId_fkey" FOREIGN KEY ("businessId", "deciderId") REFERENCES "Membership"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TillConflict" ADD CONSTRAINT "TillConflict_businessId_variantId_fkey" FOREIGN KEY ("businessId", "variantId") REFERENCES "ProductVariant"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TillConflict" ADD CONSTRAINT "TillConflict_businessId_orderId_fkey" FOREIGN KEY ("businessId", "orderId") REFERENCES "Order"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TillConflict" ADD CONSTRAINT "TillConflict_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ShippingZone" ADD CONSTRAINT "ShippingZone_businessId_branchId_fkey" FOREIGN KEY ("businessId", "branchId") REFERENCES "Branch"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ShippingZone" ADD CONSTRAINT "ShippingZone_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Parcel" ADD CONSTRAINT "Parcel_businessId_orderId_fkey" FOREIGN KEY ("businessId", "orderId") REFERENCES "Order"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Parcel" ADD CONSTRAINT "Parcel_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ParcelEvent" ADD CONSTRAINT "ParcelEvent_businessId_parcelId_fkey" FOREIGN KEY ("businessId", "parcelId") REFERENCES "Parcel"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ParcelEvent" ADD CONSTRAINT "ParcelEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Proof and host allocation will be enabled together with the shared reseller check.
ALTER TABLE "Store" ADD CONSTRAINT store_pending_only CHECK (
  "domainProvedAt" IS NULL AND (domain IS NULL OR
    ("domainToken" IS NOT NULL AND domain ~ '^[a-z0-9-]+([.][a-z0-9-]+)+$'
     AND domain !~ '(^|[.])aifekr[.]com$')));
ALTER TABLE "Cart" ADD CONSTRAINT cart_reminder CHECK (
  reminded >= 0 AND ("remindAt" IS NULL OR
    ("consentedAt" IS NOT NULL AND phone IS NOT NULL AND "orderId" IS NULL)));
ALTER TABLE "Order" DROP CONSTRAINT order_known,
  ADD CONSTRAINT order_known CHECK (channel IN ('manual','telegram','agent','store','pos')
    AND status IN ('draft','waiting','confirmed','sent','delivered','cancelled')),
  ADD CONSTRAINT order_delivery CHECK (delivery IN ('shipping','pickup')),
  ADD CONSTRAINT pos_key CHECK (channel <> 'pos' OR
    ("shiftId" IS NOT NULL AND "saleKey" IS NOT NULL AND length(trim("saleKey")) > 0));
ALTER TABLE "BranchPrice" ADD CHECK (price >= 0 AND currency ~ '^[A-Z]{3}$');
ALTER TABLE "StockTransfer" ADD CHECK ("sourceId" <> "destinationId" AND
  ((state = 'asked' AND "approverId" IS NULL AND "decidedAt" IS NULL) OR
   (state IN ('sent','received','refused') AND "approverId" IS NOT NULL AND "decidedAt" IS NOT NULL))
  AND (state = 'received') = ("receiverId" IS NOT NULL)
  AND (state = 'received') = ("receivedAt" IS NOT NULL));
ALTER TABLE "StockTransferLine" ADD CHECK (quantity > 0 AND received BETWEEN 0 AND quantity);
CREATE UNIQUE INDEX "TillShift_open" ON "TillShift" ("businessId","tillId") WHERE "closedAt" IS NULL;
ALTER TABLE "TillShift" ADD CHECK (currency ~ '^[A-Z]{3}$' AND counted >= 0
  AND num_nonnulls("closedAt","closerId",expected,counted) IN (0,4));
ALTER TABLE "TillEntry" ADD CHECK (position > 0 AND method IN ('cash','card','transfer')
  AND (kind IN ('sale','return')) = ("orderId" IS NOT NULL)
  AND (kind IN ('sale','return') OR method = 'cash')
  AND ((kind IN ('opening','closing') AND amount >= 0)
    OR (kind IN ('in','sale') AND amount > 0) OR (kind IN ('return','out') AND amount < 0))
  AND (kind <> 'closing' OR amount = 0));
CREATE UNIQUE INDEX "TillEntry_boundary" ON "TillEntry" ("businessId","shiftId",kind)
  WHERE kind IN ('opening','closing');
ALTER TABLE "TillConflict" ADD CHECK (missing > 0 AND
  ((state = 'open' AND num_nonnulls("deciderId","decidedAt",resolution) = 0) OR
   (state = 'resolved' AND num_nonnulls("deciderId","decidedAt",resolution) = 3)));
ALTER TABLE "ShippingZone" ADD CHECK (fee >= 0 AND "freeFrom" >= 0 AND days >= 0 AND currency ~ '^[A-Z]{3}$');
ALTER TABLE "ParcelEvent" ADD CHECK (position > 0);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Store','StorePage','BranchPrice','StockTransfer','StockTransferLine',
    'Till','TillShift','TillEntry','TillConflict','ShippingZone','Parcel','ParcelEvent'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($policy$CREATE POLICY tenant_isolation ON %I
      USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)$policy$, t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO crm_app', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['TillEntry','ParcelEvent'] LOOP
    EXECUTE format('CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON %I
      FOR EACH STATEMENT EXECUTE FUNCTION refuse_change()', t);
  END LOOP;
END $$;

GRANT UPDATE (phone,"consentedAt","remindAt",reminded) ON "Cart" TO crm_app;
GRANT UPDATE (delivery,"zoneId") ON "Order" TO crm_app;
GRANT UPDATE (version,"updatedAt",slug,name,enabled,theme,colour,texts,keywords,domain,"domainToken") ON "Store" TO crm_app;
GRANT UPDATE (version,"updatedAt","deletedAt",slug,title,body,description,published) ON "StorePage" TO crm_app;
GRANT UPDATE (version,"updatedAt","deletedAt",price,currency) ON "BranchPrice" TO crm_app;
GRANT UPDATE (version,"updatedAt",state,"approverId","decidedAt","receiverId","receivedAt") ON "StockTransfer" TO crm_app;
GRANT UPDATE (version,"updatedAt",received) ON "StockTransferLine" TO crm_app;
GRANT UPDATE (version,"updatedAt","deletedAt",name) ON "Till" TO crm_app;
GRANT UPDATE (version,"updatedAt","closedAt","closerId",expected,counted) ON "TillShift" TO crm_app;
GRANT UPDATE (version,"updatedAt",state,"deciderId","decidedAt",resolution) ON "TillConflict" TO crm_app;
GRANT UPDATE (version,"updatedAt","deletedAt",name,places,fee,currency,"freeFrom",days) ON "ShippingZone" TO crm_app;
GRANT UPDATE (version,"updatedAt","trackingCode",label,state) ON "Parcel" TO crm_app;
COMMIT;

-- AlterTable
ALTER TABLE "ChannelConnection" ADD COLUMN     "shopOn" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ProductCategory" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "name" TEXT NOT NULL,
    "parentId" UUID,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProductCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaxRate" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "name" TEXT NOT NULL,
    "rate" INTEGER NOT NULL,
    "included" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "TaxRate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "searchName" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "currency" TEXT NOT NULL,
    "trackStock" BOOLEAN NOT NULL DEFAULT true,
    "categoryId" UUID,
    "taxRateId" UUID,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductOption" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "productId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "values" TEXT[],

    CONSTRAINT "ProductOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductVariant" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "productId" UUID NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "values" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "key" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "barcode" TEXT,
    "price" BIGINT NOT NULL,
    "compareAt" BIGINT,
    "cost" BIGINT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ProductVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductImage" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "productId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "digest" TEXT NOT NULL,
    "received" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'uploading',
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProductImage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Discount" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "title" TEXT NOT NULL,
    "code" TEXT,
    "kind" TEXT NOT NULL,
    "value" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "most" BIGINT,
    "minOrder" BIGINT,
    "startsAt" TIMESTAMPTZ(3),
    "endsAt" TIMESTAMPTZ(3),
    "uses" INTEGER,
    "used" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Discount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Warehouse" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "branchId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Warehouse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockItem" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "warehouseId" UUID NOT NULL,
    "variantId" UUID NOT NULL,
    "onHand" INTEGER NOT NULL DEFAULT 0,
    "held" INTEGER NOT NULL DEFAULT 0,
    "averageCost" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "StockItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "warehouseId" UUID NOT NULL,
    "variantId" UUID NOT NULL,
    "orderId" UUID,
    "kind" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitCost" BIGINT NOT NULL,
    "onHand" INTEGER NOT NULL,
    "averageCost" BIGINT NOT NULL,
    "key" TEXT NOT NULL,
    "note" TEXT,
    "actorType" "ActorType" NOT NULL,
    "actorId" TEXT NOT NULL,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockHold" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "warehouseId" UUID NOT NULL,
    "variantId" UUID NOT NULL,
    "lineId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'held',

    CONSTRAINT "StockHold_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopSetting" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "currency" TEXT NOT NULL,
    "nextNumber" INTEGER NOT NULL DEFAULT 1001,
    "holdMinutes" INTEGER NOT NULL DEFAULT 30,
    "shippingFee" BIGINT NOT NULL DEFAULT 0,
    "freeShippingFrom" BIGINT,
    "handLimit" INTEGER NOT NULL DEFAULT 1000,
    "lowStock" INTEGER NOT NULL DEFAULT 3,
    "greeting" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "ShopSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cart" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "conversationId" UUID,
    "orderId" UUID,
    "openKey" TEXT,
    "channel" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "step" TEXT NOT NULL DEFAULT 'menu',
    "draft" JSONB NOT NULL DEFAULT '{}',
    "code" TEXT,
    "shownTotal" BIGINT,

    CONSTRAINT "Cart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CartLine" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cartId" UUID NOT NULL,
    "variantId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "seenPrice" BIGINT NOT NULL,

    CONSTRAINT "CartLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "branchId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "contactId" UUID,
    "conversationId" UUID,
    "discountId" UUID,
    "number" INTEGER NOT NULL,
    "trackingCode" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "phone" TEXT,
    "address" TEXT NOT NULL DEFAULT '',
    "postalCode" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "rule" JSONB,
    "subtotal" BIGINT NOT NULL,
    "discountTotal" BIGINT NOT NULL,
    "taxTotal" BIGINT NOT NULL,
    "shipping" BIGINT NOT NULL,
    "total" BIGINT NOT NULL,
    "paid" BIGINT NOT NULL DEFAULT 0,
    "refunded" BIGINT NOT NULL DEFAULT 0,
    "holdUntil" TIMESTAMPTZ(3),
    "confirmedAt" TIMESTAMPTZ(3),
    "sentAt" TIMESTAMPTZ(3),
    "deliveredAt" TIMESTAMPTZ(3),
    "cancelledAt" TIMESTAMPTZ(3),
    "cancelReason" TEXT,
    "shipmentCode" TEXT,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderLine" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "orderId" UUID NOT NULL,
    "variantId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPrice" BIGINT NOT NULL,
    "discount" BIGINT NOT NULL,
    "taxRate" INTEGER NOT NULL,
    "taxIncluded" BOOLEAN NOT NULL,
    "tax" BIGINT NOT NULL,
    "total" BIGINT NOT NULL,
    "unitCost" BIGINT,
    "returned" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "OrderLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderEvent" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "orderId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "actorType" "ActorType" NOT NULL,
    "actorId" TEXT NOT NULL,

    CONSTRAINT "OrderEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderReturn" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "orderId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "restocked" BOOLEAN NOT NULL,
    "actorType" "ActorType" NOT NULL,
    "actorId" TEXT NOT NULL,

    CONSTRAINT "OrderReturn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderReturnLine" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "returnId" UUID NOT NULL,
    "lineId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "amount" BIGINT NOT NULL,

    CONSTRAINT "OrderReturnLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "orderId" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "reference" TEXT,
    "receipt" TEXT,
    "tokenHash" TEXT,
    "testState" TEXT,
    "expiresAt" TIMESTAMPTZ(3),
    "verifiedAt" TIMESTAMPTZ(3),
    "note" TEXT,
    "actorType" "ActorType" NOT NULL,
    "actorId" TEXT NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Refund" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "orderId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "actorType" "ActorType" NOT NULL,
    "actorId" TEXT NOT NULL,

    CONSTRAINT "Refund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductImport" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'preview',
    "mapping" JSONB NOT NULL,
    "headers" TEXT[],
    "total" INTEGER NOT NULL,
    "added" INTEGER NOT NULL DEFAULT 0,
    "changed" INTEGER NOT NULL DEFAULT 0,
    "skipped" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProductImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductImportRow" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "importId" UUID NOT NULL,
    "row" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "problems" JSONB NOT NULL,
    "original" JSONB NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'ready',
    "variantId" UUID,

    CONSTRAINT "ProductImportRow_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductCategory_businessId_parentId_position_idx" ON "ProductCategory"("businessId", "parentId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "ProductCategory_businessId_id_key" ON "ProductCategory"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TaxRate_businessId_id_key" ON "TaxRate"("businessId", "id");

-- CreateIndex
CREATE INDEX "Product_businessId_status_id_idx" ON "Product"("businessId", "status", "id");

-- CreateIndex
CREATE INDEX "Product_businessId_categoryId_status_id_idx" ON "Product"("businessId", "categoryId", "status", "id");

-- CreateIndex
CREATE INDEX "Product_businessId_taxRateId_idx" ON "Product"("businessId", "taxRateId");

-- CreateIndex
CREATE UNIQUE INDEX "Product_businessId_id_key" ON "Product"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ProductOption_businessId_id_key" ON "ProductOption"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ProductOption_businessId_productId_position_key" ON "ProductOption"("businessId", "productId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_businessId_id_key" ON "ProductVariant"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_businessId_productId_key_key" ON "ProductVariant"("businessId", "productId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_businessId_sku_key" ON "ProductVariant"("businessId", "sku");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_businessId_barcode_key" ON "ProductVariant"("businessId", "barcode");

-- CreateIndex
CREATE INDEX "ProductImage_businessId_actorId_idx" ON "ProductImage"("businessId", "actorId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductImage_businessId_id_key" ON "ProductImage"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ProductImage_businessId_productId_digest_key" ON "ProductImage"("businessId", "productId", "digest");

-- CreateIndex
CREATE UNIQUE INDEX "Discount_businessId_id_key" ON "Discount"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Discount_businessId_code_key" ON "Discount"("businessId", "code");

-- CreateIndex
CREATE INDEX "Warehouse_businessId_branchId_idx" ON "Warehouse"("businessId", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX "Warehouse_businessId_id_key" ON "Warehouse"("businessId", "id");

-- CreateIndex
CREATE INDEX "StockItem_businessId_variantId_idx" ON "StockItem"("businessId", "variantId");

-- CreateIndex
CREATE UNIQUE INDEX "StockItem_businessId_id_key" ON "StockItem"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockItem_businessId_warehouseId_variantId_key" ON "StockItem"("businessId", "warehouseId", "variantId");

-- CreateIndex
CREATE INDEX "StockMovement_businessId_variantId_id_idx" ON "StockMovement"("businessId", "variantId", "id");

-- CreateIndex
CREATE INDEX "StockMovement_businessId_warehouseId_id_idx" ON "StockMovement"("businessId", "warehouseId", "id");

-- CreateIndex
CREATE INDEX "StockMovement_businessId_orderId_idx" ON "StockMovement"("businessId", "orderId");

-- CreateIndex
CREATE UNIQUE INDEX "StockMovement_businessId_id_key" ON "StockMovement"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockMovement_businessId_key_key" ON "StockMovement"("businessId", "key");

-- CreateIndex
CREATE INDEX "StockHold_businessId_variantId_state_idx" ON "StockHold"("businessId", "variantId", "state");

-- CreateIndex
CREATE INDEX "StockHold_businessId_warehouseId_idx" ON "StockHold"("businessId", "warehouseId");

-- CreateIndex
CREATE UNIQUE INDEX "StockHold_businessId_id_key" ON "StockHold"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockHold_businessId_lineId_warehouseId_key" ON "StockHold"("businessId", "lineId", "warehouseId");

-- CreateIndex
CREATE UNIQUE INDEX "ShopSetting_businessId_key" ON "ShopSetting"("businessId");

-- CreateIndex
CREATE INDEX "Cart_businessId_conversationId_idx" ON "Cart"("businessId", "conversationId");

-- CreateIndex
CREATE INDEX "Cart_businessId_orderId_idx" ON "Cart"("businessId", "orderId");

-- CreateIndex
CREATE UNIQUE INDEX "Cart_businessId_id_key" ON "Cart"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Cart_businessId_openKey_key" ON "Cart"("businessId", "openKey");

-- CreateIndex
CREATE INDEX "CartLine_businessId_variantId_idx" ON "CartLine"("businessId", "variantId");

-- CreateIndex
CREATE UNIQUE INDEX "CartLine_businessId_id_key" ON "CartLine"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CartLine_businessId_cartId_variantId_key" ON "CartLine"("businessId", "cartId", "variantId");

-- CreateIndex
CREATE INDEX "Order_businessId_status_number_idx" ON "Order"("businessId", "status", "number");

-- CreateIndex
CREATE INDEX "Order_businessId_ownerId_number_idx" ON "Order"("businessId", "ownerId", "number");

-- CreateIndex
CREATE INDEX "Order_businessId_branchId_number_idx" ON "Order"("businessId", "branchId", "number");

-- CreateIndex
CREATE INDEX "Order_businessId_contactId_number_idx" ON "Order"("businessId", "contactId", "number");

-- CreateIndex
CREATE INDEX "Order_businessId_conversationId_number_idx" ON "Order"("businessId", "conversationId", "number");

-- CreateIndex
CREATE INDEX "Order_businessId_discountId_idx" ON "Order"("businessId", "discountId");

-- CreateIndex
CREATE INDEX "Order_businessId_confirmedAt_idx" ON "Order"("businessId", "confirmedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Order_businessId_id_key" ON "Order"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Order_businessId_number_key" ON "Order"("businessId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Order_businessId_trackingCode_key" ON "Order"("businessId", "trackingCode");

-- CreateIndex
CREATE INDEX "OrderLine_businessId_variantId_idx" ON "OrderLine"("businessId", "variantId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderLine_businessId_id_key" ON "OrderLine"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "OrderLine_businessId_orderId_position_key" ON "OrderLine"("businessId", "orderId", "position");

-- CreateIndex
CREATE INDEX "OrderEvent_businessId_orderId_id_idx" ON "OrderEvent"("businessId", "orderId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "OrderEvent_businessId_id_key" ON "OrderEvent"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "OrderReturn_businessId_id_key" ON "OrderReturn"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "OrderReturn_businessId_orderId_key_key" ON "OrderReturn"("businessId", "orderId", "key");

-- CreateIndex
CREATE INDEX "OrderReturnLine_businessId_lineId_idx" ON "OrderReturnLine"("businessId", "lineId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderReturnLine_businessId_id_key" ON "OrderReturnLine"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "OrderReturnLine_businessId_returnId_lineId_key" ON "OrderReturnLine"("businessId", "returnId", "lineId");

-- CreateIndex
CREATE INDEX "Payment_businessId_orderId_id_idx" ON "Payment"("businessId", "orderId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_businessId_id_key" ON "Payment"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_businessId_provider_reference_key" ON "Payment"("businessId", "provider", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_businessId_id_key" ON "Refund"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_businessId_orderId_key_key" ON "Refund"("businessId", "orderId", "key");

-- CreateIndex
CREATE INDEX "ProductImport_businessId_actorId_createdAt_idx" ON "ProductImport"("businessId", "actorId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProductImport_businessId_id_key" ON "ProductImport"("businessId", "id");

-- CreateIndex
CREATE INDEX "ProductImportRow_businessId_importId_state_row_idx" ON "ProductImportRow"("businessId", "importId", "state", "row");

-- CreateIndex
CREATE INDEX "ProductImportRow_businessId_variantId_idx" ON "ProductImportRow"("businessId", "variantId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductImportRow_businessId_id_key" ON "ProductImportRow"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ProductImportRow_businessId_importId_row_key" ON "ProductImportRow"("businessId", "importId", "row");

-- AddForeignKey
ALTER TABLE "ProductCategory" ADD CONSTRAINT "ProductCategory_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductCategory" ADD CONSTRAINT "ProductCategory_businessId_parentId_fkey" FOREIGN KEY ("businessId", "parentId") REFERENCES "ProductCategory"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TaxRate" ADD CONSTRAINT "TaxRate_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_businessId_categoryId_fkey" FOREIGN KEY ("businessId", "categoryId") REFERENCES "ProductCategory"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_businessId_taxRateId_fkey" FOREIGN KEY ("businessId", "taxRateId") REFERENCES "TaxRate"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductOption" ADD CONSTRAINT "ProductOption_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductOption" ADD CONSTRAINT "ProductOption_businessId_productId_fkey" FOREIGN KEY ("businessId", "productId") REFERENCES "Product"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_businessId_productId_fkey" FOREIGN KEY ("businessId", "productId") REFERENCES "Product"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_businessId_productId_fkey" FOREIGN KEY ("businessId", "productId") REFERENCES "Product"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_businessId_actorId_fkey" FOREIGN KEY ("businessId", "actorId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Discount" ADD CONSTRAINT "Discount_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Warehouse" ADD CONSTRAINT "Warehouse_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Warehouse" ADD CONSTRAINT "Warehouse_businessId_branchId_fkey" FOREIGN KEY ("businessId", "branchId") REFERENCES "Branch"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockItem" ADD CONSTRAINT "StockItem_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockItem" ADD CONSTRAINT "StockItem_businessId_warehouseId_fkey" FOREIGN KEY ("businessId", "warehouseId") REFERENCES "Warehouse"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockItem" ADD CONSTRAINT "StockItem_businessId_variantId_fkey" FOREIGN KEY ("businessId", "variantId") REFERENCES "ProductVariant"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_businessId_warehouseId_fkey" FOREIGN KEY ("businessId", "warehouseId") REFERENCES "Warehouse"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_businessId_variantId_fkey" FOREIGN KEY ("businessId", "variantId") REFERENCES "ProductVariant"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_businessId_orderId_fkey" FOREIGN KEY ("businessId", "orderId") REFERENCES "Order"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockHold" ADD CONSTRAINT "StockHold_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockHold" ADD CONSTRAINT "StockHold_businessId_warehouseId_fkey" FOREIGN KEY ("businessId", "warehouseId") REFERENCES "Warehouse"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockHold" ADD CONSTRAINT "StockHold_businessId_variantId_fkey" FOREIGN KEY ("businessId", "variantId") REFERENCES "ProductVariant"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockHold" ADD CONSTRAINT "StockHold_businessId_lineId_fkey" FOREIGN KEY ("businessId", "lineId") REFERENCES "OrderLine"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ShopSetting" ADD CONSTRAINT "ShopSetting_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Cart" ADD CONSTRAINT "Cart_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Cart" ADD CONSTRAINT "Cart_businessId_conversationId_fkey" FOREIGN KEY ("businessId", "conversationId") REFERENCES "Conversation"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Cart" ADD CONSTRAINT "Cart_businessId_orderId_fkey" FOREIGN KEY ("businessId", "orderId") REFERENCES "Order"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CartLine" ADD CONSTRAINT "CartLine_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CartLine" ADD CONSTRAINT "CartLine_businessId_cartId_fkey" FOREIGN KEY ("businessId", "cartId") REFERENCES "Cart"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CartLine" ADD CONSTRAINT "CartLine_businessId_variantId_fkey" FOREIGN KEY ("businessId", "variantId") REFERENCES "ProductVariant"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_businessId_branchId_fkey" FOREIGN KEY ("businessId", "branchId") REFERENCES "Branch"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_businessId_ownerId_fkey" FOREIGN KEY ("businessId", "ownerId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_businessId_contactId_fkey" FOREIGN KEY ("businessId", "contactId") REFERENCES "Contact"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_businessId_conversationId_fkey" FOREIGN KEY ("businessId", "conversationId") REFERENCES "Conversation"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_businessId_discountId_fkey" FOREIGN KEY ("businessId", "discountId") REFERENCES "Discount"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderLine" ADD CONSTRAINT "OrderLine_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderLine" ADD CONSTRAINT "OrderLine_businessId_orderId_fkey" FOREIGN KEY ("businessId", "orderId") REFERENCES "Order"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderLine" ADD CONSTRAINT "OrderLine_businessId_variantId_fkey" FOREIGN KEY ("businessId", "variantId") REFERENCES "ProductVariant"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderEvent" ADD CONSTRAINT "OrderEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderEvent" ADD CONSTRAINT "OrderEvent_businessId_orderId_fkey" FOREIGN KEY ("businessId", "orderId") REFERENCES "Order"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderReturn" ADD CONSTRAINT "OrderReturn_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderReturn" ADD CONSTRAINT "OrderReturn_businessId_orderId_fkey" FOREIGN KEY ("businessId", "orderId") REFERENCES "Order"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderReturnLine" ADD CONSTRAINT "OrderReturnLine_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderReturnLine" ADD CONSTRAINT "OrderReturnLine_businessId_returnId_fkey" FOREIGN KEY ("businessId", "returnId") REFERENCES "OrderReturn"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "OrderReturnLine" ADD CONSTRAINT "OrderReturnLine_businessId_lineId_fkey" FOREIGN KEY ("businessId", "lineId") REFERENCES "OrderLine"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_businessId_orderId_fkey" FOREIGN KEY ("businessId", "orderId") REFERENCES "Order"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_businessId_orderId_fkey" FOREIGN KEY ("businessId", "orderId") REFERENCES "Order"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductImport" ADD CONSTRAINT "ProductImport_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductImport" ADD CONSTRAINT "ProductImport_businessId_actorId_fkey" FOREIGN KEY ("businessId", "actorId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductImportRow" ADD CONSTRAINT "ProductImportRow_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductImportRow" ADD CONSTRAINT "ProductImportRow_businessId_importId_fkey" FOREIGN KEY ("businessId", "importId") REFERENCES "ProductImport"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ProductImportRow" ADD CONSTRAINT "ProductImportRow_businessId_variantId_fkey" FOREIGN KEY ("businessId", "variantId") REFERENCES "ProductVariant"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ProductCategory','TaxRate','Product','ProductOption','ProductVariant',
    'ProductImage','Discount','Warehouse','StockItem','StockMovement','StockHold','ShopSetting',
    'Cart','CartLine','Order','OrderLine','OrderEvent','OrderReturn','OrderReturnLine','Payment',
    'Refund','ProductImport','ProductImportRow'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($policy$CREATE POLICY tenant_isolation ON %I
      USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)$policy$, t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO crm_app', t);
  END LOOP;
  -- What has happened stays as it was written.
  FOREACH t IN ARRAY ARRAY['StockMovement','OrderEvent','OrderReturn','OrderReturnLine','Refund'] LOOP
    EXECUTE format('CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON %I
      FOR EACH STATEMENT EXECUTE FUNCTION refuse_change()', t);
  END LOOP;
END $$;

GRANT UPDATE ("updatedAt",version,"deletedAt",name,"parentId",position) ON "ProductCategory" TO crm_app;
GRANT UPDATE ("updatedAt",version,"deletedAt",name,rate,included) ON "TaxRate" TO crm_app;
GRANT UPDATE ("updatedAt",version,name,"searchName",description,status,"trackStock","categoryId","taxRateId") ON "Product" TO crm_app;
GRANT UPDATE ("updatedAt",version,name,"values") ON "ProductOption" TO crm_app;
GRANT UPDATE ("updatedAt",version,position,"values",key,sku,barcode,price,"compareAt",cost,enabled) ON "ProductVariant" TO crm_app;
GRANT UPDATE ("updatedAt",version,"deletedAt",received,status,position) ON "ProductImage" TO crm_app;
GRANT UPDATE ("updatedAt",version,"deletedAt",title,"startsAt","endsAt",uses,used,enabled) ON "Discount" TO crm_app;
GRANT UPDATE ("updatedAt",version,"deletedAt",name) ON "Warehouse" TO crm_app;
GRANT UPDATE ("updatedAt",version,"onHand",held,"averageCost") ON "StockItem" TO crm_app;
GRANT UPDATE ("updatedAt",version,state,quantity) ON "StockHold" TO crm_app;
GRANT UPDATE ("updatedAt",version,"nextNumber","holdMinutes","shippingFee","freeShippingFrom","handLimit","lowStock",greeting) ON "ShopSetting" TO crm_app;
GRANT UPDATE ("updatedAt",version,"openKey","orderId",step,draft,code,"shownTotal") ON "Cart" TO crm_app;
GRANT UPDATE ("updatedAt",version,quantity,"seenPrice") ON "CartLine" TO crm_app;
GRANT DELETE ON "CartLine" TO crm_app;
GRANT UPDATE ("updatedAt",version,"ownerId","contactId",status,name,phone,address,"postalCode",note,rule,
  "discountId",subtotal,"discountTotal","taxTotal",shipping,total,paid,refunded,"holdUntil","confirmedAt",
  "sentAt","deliveredAt","cancelledAt","cancelReason","shipmentCode") ON "Order" TO crm_app;
GRANT UPDATE ("updatedAt",version,position,quantity,"unitPrice",discount,"taxRate","taxIncluded",tax,total,
  "unitCost",returned) ON "OrderLine" TO crm_app;
-- Only the lines of a draft are taken away; every other order keeps its lines.
GRANT DELETE ON "OrderLine" TO crm_app;
GRANT UPDATE ("updatedAt",version,status,reference,receipt,"testState","verifiedAt",note) ON "Payment" TO crm_app;
GRANT UPDATE ("updatedAt",version,status,added,changed,skipped) ON "ProductImport" TO crm_app;
GRANT UPDATE (state,problems,"variantId") ON "ProductImportRow" TO crm_app;
-- The lines of a file are not kept longer than those of the customers.
GRANT DELETE ON "ProductImportRow" TO crm_app;
GRANT UPDATE ("shopOn") ON "ChannelConnection" TO crm_app;

CREATE FUNCTION keep_order_lines() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF (SELECT status FROM "Order" WHERE id = OLD."orderId" AND "businessId" = OLD."businessId")
     IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'only a draft loses lines' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION keep_order_lines() FROM PUBLIC;
CREATE TRIGGER keep_order_lines BEFORE DELETE ON "OrderLine"
  FOR EACH ROW EXECUTE FUNCTION keep_order_lines();

CREATE UNIQUE INDEX "Warehouse_one_default" ON "Warehouse" ("businessId")
  WHERE "isDefault" AND "deletedAt" IS NULL;

ALTER TABLE "TaxRate" ADD CONSTRAINT tax_rate_range CHECK (rate BETWEEN 0 AND 10000);
ALTER TABLE "Product" ADD CONSTRAINT product_status CHECK (status IN ('draft','active','archived'));
ALTER TABLE "ProductVariant" ADD CONSTRAINT variant_amounts
  CHECK (price >= 0 AND ("compareAt" IS NULL OR "compareAt" > price) AND (cost IS NULL OR cost >= 0));
ALTER TABLE "ProductImage" ADD CONSTRAINT image_state CHECK (received BETWEEN 0 AND size
  AND status IN ('uploading','locked','clean','blocked'));
ALTER TABLE "Discount" ADD CONSTRAINT discount_rule CHECK (value > 0 AND used >= 0
  AND (uses IS NULL OR (uses > 0 AND used <= uses)) AND (most IS NULL OR most > 0)
  AND ("minOrder" IS NULL OR "minOrder" >= 0) AND ("endsAt" IS NULL OR "startsAt" IS NULL OR "endsAt" > "startsAt")
  AND (kind = 'amount' OR (kind = 'percent' AND value <= 10000)));
ALTER TABLE "StockItem" ADD CONSTRAINT stock_not_negative
  CHECK ("onHand" >= 0 AND held >= 0 AND "averageCost" >= 0);
ALTER TABLE "StockMovement" ADD CONSTRAINT movement_known CHECK (quantity <> 0 AND "onHand" >= 0
  AND "unitCost" >= 0 AND "averageCost" >= 0
  AND kind IN ('receive','count','sale','cancel','return'));
ALTER TABLE "StockHold" ADD CONSTRAINT hold_known
  CHECK (quantity > 0 AND state IN ('held','taken','released'));
ALTER TABLE "ShopSetting" ADD CONSTRAINT setting_range CHECK ("holdMinutes" BETWEEN 5 AND 1440
  AND "shippingFee" >= 0 AND ("freeShippingFrom" IS NULL OR "freeShippingFrom" >= 0)
  AND "handLimit" BETWEEN 0 AND 10000 AND "lowStock" >= 0);
ALTER TABLE "CartLine" ADD CONSTRAINT cart_line_range CHECK (quantity BETWEEN 1 AND 999 AND "seenPrice" >= 0);
ALTER TABLE "Order" ADD CONSTRAINT order_known CHECK (channel IN ('manual','telegram','agent')
  AND status IN ('draft','waiting','confirmed','sent','delivered','cancelled'));
ALTER TABLE "Order" ADD CONSTRAINT order_amounts CHECK (subtotal >= 0 AND "taxTotal" >= 0 AND shipping >= 0
  AND "discountTotal" BETWEEN 0 AND subtotal AND total >= 0 AND paid >= 0 AND refunded BETWEEN 0 AND paid);
ALTER TABLE "OrderLine" ADD CONSTRAINT order_line_amounts CHECK (quantity BETWEEN 1 AND 999
  AND returned BETWEEN 0 AND quantity AND "unitPrice" >= 0 AND discount BETWEEN 0 AND "unitPrice" * quantity
  AND tax >= 0 AND "taxRate" BETWEEN 0 AND 10000
  AND total = "unitPrice" * quantity - discount + CASE WHEN "taxIncluded" THEN 0 ELSE tax END);
ALTER TABLE "OrderReturn" ADD CONSTRAINT return_amount CHECK (amount >= 0);
ALTER TABLE "OrderReturnLine" ADD CONSTRAINT return_line_range CHECK (quantity > 0 AND amount >= 0);
ALTER TABLE "Payment" ADD CONSTRAINT payment_known CHECK (amount > 0
  AND status IN ('started','verified','failed') AND method IN ('online','cash','card','transfer')
  AND (status <> 'verified' OR "verifiedAt" IS NOT NULL));
ALTER TABLE "Refund" ADD CONSTRAINT refund_amount CHECK (amount > 0);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ProductCategory','TaxRate','Product','ProductOption','ProductVariant',
    'Discount','Warehouse','StockItem','StockMovement','StockHold','ShopSetting','Order','OrderLine',
    'OrderEvent','OrderReturn','OrderReturnLine'] LOOP
    PERFORM allow_support(format('%I', t)::regclass);
  END LOOP;
END $$;

-- Before going back past stage 08 for good. The program of stage 07 also runs with these tables there.
-- This deletes every product, order and payment. Take a copy first: docs/RUNBOOK.md.
DROP TABLE "ProductImportRow", "ProductImport", "Refund", "Payment", "OrderReturnLine", "OrderReturn",
  "OrderEvent", "OrderLine", "Order", "CartLine", "Cart", "ShopSetting", "StockHold", "StockMovement",
  "StockItem", "Warehouse", "Discount", "ProductImage", "ProductVariant", "ProductOption", "Product",
  "TaxRate", "ProductCategory";
DROP FUNCTION keep_order_lines();
ALTER TABLE "ChannelConnection" DROP COLUMN "shopOn";

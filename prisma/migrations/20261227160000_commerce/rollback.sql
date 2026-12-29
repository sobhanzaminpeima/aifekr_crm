-- Before launch only. Archive new data first. Existing store/POS orders block rollback.
BEGIN;
ALTER TABLE "Order" DROP CONSTRAINT order_known,
  ADD CONSTRAINT order_known CHECK (channel IN ('manual','telegram','agent')
    AND status IN ('draft','waiting','confirmed','sent','delivered','cancelled')),
  DROP COLUMN delivery, DROP COLUMN "zoneId", DROP COLUMN "shiftId", DROP COLUMN "saleKey";
ALTER TABLE "Cart" DROP COLUMN "consentedAt", DROP COLUMN "remindAt",
  DROP COLUMN reminded, DROP COLUMN phone, DROP COLUMN "tokenHash";
DROP TABLE "ParcelEvent","Parcel","ShippingZone","TillConflict","TillEntry","TillShift","Till",
  "StockTransferLine","StockTransfer","BranchPrice","StorePage","Store";
COMMIT;

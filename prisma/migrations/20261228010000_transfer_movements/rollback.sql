-- Refuse rollback if transfers are already on the ledger. Never rewrite a posted movement.
ALTER TABLE "StockMovement" DROP CONSTRAINT movement_known,
  ADD CONSTRAINT movement_known CHECK (quantity <> 0 AND "onHand" >= 0
    AND "unitCost" >= 0 AND "averageCost" >= 0
    AND kind IN ('receive','count','sale','cancel','return'));

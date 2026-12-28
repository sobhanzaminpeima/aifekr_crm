-- Both legs stay in the existing append-only stock ledger.
ALTER TABLE "StockMovement" DROP CONSTRAINT movement_known,
  ADD CONSTRAINT movement_known CHECK (quantity <> 0 AND "onHand" >= 0
    AND "unitCost" >= 0 AND "averageCost" >= 0
    AND (kind IN ('receive','count','sale','cancel','return')
      OR (kind = 'transfer_out' AND quantity < 0)
      OR (kind = 'transfer_in' AND quantity > 0)));

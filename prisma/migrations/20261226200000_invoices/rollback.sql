-- Before going back past stage 09 for good. The program of stage 08 also runs with these tables there only
-- while nobody has used them: it does not know payments of invoices or by cheque, nor requests of the
-- finance assistant. So stop it, run this, and start the old one. This deletes every quote, invoice, cheque and contract.
-- Take a copy first: docs/RUNBOOK.md. Issued invoices are business papers: export them before. Money
-- of an order that came by cheque stays, written down as a transfer.
DROP TRIGGER mirror_order_money ON "Order";
DROP TABLE "TaxSubmission", "PaymentTry", "MoneyEvent", "Deposit", "ContractVersion", "Contract", "Cheque",
  "Instalment", "MoneyTemplate", "InvoiceSeries", "MoneySetting";
ALTER TABLE "Payment" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "Refund" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "Refund" DISABLE TRIGGER append_only;
DELETE FROM "Refund" WHERE "orderId" IS NULL;
ALTER TABLE "Refund" ENABLE TRIGGER append_only;
DELETE FROM "Payment" WHERE "orderId" IS NULL;
UPDATE "Payment" SET method = 'transfer' WHERE method = 'cheque';
ALTER TABLE "Payment" FORCE ROW LEVEL SECURITY;
ALTER TABLE "Refund" FORCE ROW LEVEL SECURITY;
ALTER TABLE "Payment" DROP CONSTRAINT payment_known, DROP COLUMN "invoiceId", DROP COLUMN "claimId",
  ALTER COLUMN "orderId" SET NOT NULL;
ALTER TABLE "Refund" DROP CONSTRAINT refund_of_one, DROP COLUMN "invoiceId", ALTER COLUMN "orderId" SET NOT NULL;
ALTER TABLE "Payment" ADD CONSTRAINT payment_known CHECK (amount > 0
  AND status IN ('started','verified','failed') AND method IN ('online','cash','card','transfer')
  AND (status <> 'verified' OR "verifiedAt" IS NOT NULL)) NOT VALID;
ALTER TABLE "Order" DROP COLUMN "pricesAgreed";
DROP TABLE "InvoiceLine", "Invoice", "QuoteVersion", "Quote", "PaymentAccount";
DROP FUNCTION keep_invoice(), keep_invoice_line(), keep_sent_version(), keep_series(), mirror_order_money();
ALTER TABLE "AgentRequest" NO FORCE ROW LEVEL SECURITY;
DELETE FROM "AgentRequest" WHERE payload->>'tool' IN ('remind','match');
ALTER TABLE "AgentRequest" FORCE ROW LEVEL SECURITY;
ALTER TABLE "OutboxEvent" NO FORCE ROW LEVEL SECURITY;
DELETE FROM "OutboxEvent" WHERE topic IN ('payment.check','tax.submit');
ALTER TABLE "OutboxEvent" FORCE ROW LEVEL SECURITY;
ALTER TABLE "BusinessSignal" NO FORCE ROW LEVEL SECURITY;
DELETE FROM "BusinessSignal" WHERE "kind" = 'money.day';
ALTER TABLE "BusinessSignal" FORCE ROW LEVEL SECURITY;
ALTER TABLE "BusinessSignal" DROP CONSTRAINT "BusinessSignal_kind_check",
  ADD CONSTRAINT "BusinessSignal_kind_check"
    CHECK ("kind" IN ('health', 'welcome', 'first_result', 'weekly'));

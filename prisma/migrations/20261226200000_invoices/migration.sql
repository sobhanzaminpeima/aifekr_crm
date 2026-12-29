-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "claimId" UUID,
ADD COLUMN     "invoiceId" UUID,
ALTER COLUMN "orderId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "pricesAgreed" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Refund" ADD COLUMN     "invoiceId" UUID,
ALTER COLUMN "orderId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "MoneySetting" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "currency" TEXT NOT NULL,
    "sellerName" TEXT NOT NULL DEFAULT '',
    "nationalId" TEXT NOT NULL DEFAULT '',
    "economicCode" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "postalCode" TEXT NOT NULL DEFAULT '',
    "footer" TEXT NOT NULL DEFAULT '',
    "quoteDays" INTEGER NOT NULL DEFAULT 7,
    "dueDays" INTEGER NOT NULL DEFAULT 0,
    "linkDays" INTEGER NOT NULL DEFAULT 7,
    "remindDays" INTEGER NOT NULL DEFAULT 3,
    "nextQuote" INTEGER NOT NULL DEFAULT 1001,
    "nextContract" INTEGER NOT NULL DEFAULT 1001,

    CONSTRAINT "MoneySetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAccount" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "provider" TEXT NOT NULL,
    "secretBox" TEXT NOT NULL,
    "hint" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'new',
    "mode" TEXT,
    "troubleAt" TIMESTAMPTZ(3),
    "checkedAt" TIMESTAMPTZ(3),
    "actorType" "ActorType" NOT NULL,
    "actorId" TEXT NOT NULL,

    CONSTRAINT "PaymentAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceSeries" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "next" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "InvoiceSeries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MoneyTemplate" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "data" JSONB NOT NULL,

    CONSTRAINT "MoneyTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Quote" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "branchId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "contactId" UUID NOT NULL,
    "dealId" UUID,
    "orderId" UUID,
    "number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "round" INTEGER NOT NULL DEFAULT 1,
    "currency" TEXT NOT NULL,
    "total" BIGINT NOT NULL,
    "validUntil" DATE NOT NULL,
    "sentAt" TIMESTAMPTZ(3),
    "closedAt" TIMESTAMPTZ(3),
    "reason" TEXT,

    CONSTRAINT "Quote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuoteVersion" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "quoteId" UUID NOT NULL,
    "round" INTEGER NOT NULL,
    "lines" JSONB NOT NULL,
    "rule" JSONB,
    "note" TEXT NOT NULL DEFAULT '',
    "buyer" JSONB NOT NULL,
    "validUntil" DATE NOT NULL,
    "subtotal" BIGINT NOT NULL,
    "discountTotal" BIGINT NOT NULL,
    "taxTotal" BIGINT NOT NULL,
    "shipping" BIGINT NOT NULL,
    "total" BIGINT NOT NULL,
    "sentAt" TIMESTAMPTZ(3),

    CONSTRAINT "QuoteVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "branchId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "contactId" UUID,
    "orderId" UUID,
    "quoteId" UUID,
    "sourceId" UUID,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "year" INTEGER,
    "number" INTEGER,
    "currency" TEXT NOT NULL,
    "buyer" JSONB NOT NULL,
    "seller" JSONB,
    "issuedAt" TIMESTAMPTZ(3),
    "issuedOn" DATE,
    "dueOn" DATE,
    "note" TEXT NOT NULL DEFAULT '',
    "reason" TEXT,
    "key" TEXT,
    "rule" JSONB,
    "subtotal" BIGINT NOT NULL,
    "discountTotal" BIGINT NOT NULL,
    "taxTotal" BIGINT NOT NULL,
    "shipping" BIGINT NOT NULL,
    "total" BIGINT NOT NULL,
    "paid" BIGINT NOT NULL DEFAULT 0,
    "refunded" BIGINT NOT NULL DEFAULT 0,
    "credited" BIGINT NOT NULL DEFAULT 0,
    "planBase" BIGINT,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceLine" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "invoiceId" UUID NOT NULL,
    "sourceId" UUID,
    "position" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "unit" TEXT NOT NULL DEFAULT '',
    "quantity" INTEGER NOT NULL,
    "unitPrice" BIGINT NOT NULL,
    "discount" BIGINT NOT NULL,
    "taxRate" INTEGER NOT NULL,
    "taxIncluded" BOOLEAN NOT NULL,
    "tax" BIGINT NOT NULL,
    "total" BIGINT NOT NULL,
    "credited" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "InvoiceLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Instalment" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "invoiceId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "dueOn" DATE NOT NULL,
    "amount" BIGINT NOT NULL,
    "cancelledAt" TIMESTAMPTZ(3),

    CONSTRAINT "Instalment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cheque" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "branchId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "contactId" UUID,
    "invoiceId" UUID,
    "direction" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "number" TEXT NOT NULL,
    "sayad" TEXT,
    "bank" TEXT NOT NULL,
    "holder" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "dueOn" DATE NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "clearedOn" DATE,
    "reason" TEXT,

    CONSTRAINT "Cheque_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contract" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "branchId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "contactId" UUID NOT NULL,
    "quoteId" UUID,
    "number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "round" INTEGER NOT NULL DEFAULT 1,
    "startsOn" DATE,
    "endsOn" DATE,
    "signedOn" DATE,
    "reason" TEXT,

    CONSTRAINT "Contract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractVersion" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contractId" UUID NOT NULL,
    "round" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "values" JSONB NOT NULL,
    "sentAt" TIMESTAMPTZ(3),

    CONSTRAINT "ContractVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Deposit" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paymentId" UUID,
    "amount" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "paidOn" DATE NOT NULL,
    "text" TEXT NOT NULL DEFAULT '',
    "trace" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'open',
    "key" TEXT NOT NULL,
    "actorType" "ActorType" NOT NULL,
    "actorId" TEXT NOT NULL,

    CONSTRAINT "Deposit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MoneyEvent" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "subject" TEXT NOT NULL,
    "subjectId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "actorType" "ActorType" NOT NULL,
    "actorId" TEXT NOT NULL,

    CONSTRAINT "MoneyEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentTry" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paymentId" UUID NOT NULL,
    "accountId" UUID,
    "provider" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'open',
    "round" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PaymentTry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaxSubmission" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "invoiceId" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "reference" TEXT,
    "problems" JSONB NOT NULL DEFAULT '[]',
    "sentAt" TIMESTAMPTZ(3),

    CONSTRAINT "TaxSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MoneySetting_businessId_id_key" ON "MoneySetting"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "MoneySetting_businessId_key" ON "MoneySetting"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAccount_businessId_id_key" ON "PaymentAccount"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceSeries_businessId_id_key" ON "InvoiceSeries"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceSeries_businessId_kind_year_key" ON "InvoiceSeries"("businessId", "kind", "year");

-- CreateIndex
CREATE INDEX "MoneyTemplate_businessId_kind_idx" ON "MoneyTemplate"("businessId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "MoneyTemplate_businessId_id_key" ON "MoneyTemplate"("businessId", "id");

-- CreateIndex
CREATE INDEX "Quote_businessId_status_number_idx" ON "Quote"("businessId", "status", "number");

-- CreateIndex
CREATE INDEX "Quote_businessId_ownerId_number_idx" ON "Quote"("businessId", "ownerId", "number");

-- CreateIndex
CREATE INDEX "Quote_businessId_contactId_number_idx" ON "Quote"("businessId", "contactId", "number");

-- CreateIndex
CREATE INDEX "Quote_businessId_dealId_idx" ON "Quote"("businessId", "dealId");

-- CreateIndex
CREATE INDEX "Quote_businessId_orderId_idx" ON "Quote"("businessId", "orderId");

-- CreateIndex
CREATE UNIQUE INDEX "Quote_businessId_id_key" ON "Quote"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Quote_businessId_number_key" ON "Quote"("businessId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "QuoteVersion_businessId_id_key" ON "QuoteVersion"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "QuoteVersion_businessId_quoteId_round_key" ON "QuoteVersion"("businessId", "quoteId", "round");

-- CreateIndex
CREATE INDEX "Invoice_businessId_status_kind_id_idx" ON "Invoice"("businessId", "status", "kind", "id");

-- CreateIndex
CREATE INDEX "Invoice_businessId_ownerId_id_idx" ON "Invoice"("businessId", "ownerId", "id");

-- CreateIndex
CREATE INDEX "Invoice_businessId_contactId_id_idx" ON "Invoice"("businessId", "contactId", "id");

-- CreateIndex
CREATE INDEX "Invoice_businessId_dueOn_idx" ON "Invoice"("businessId", "dueOn");

-- CreateIndex
CREATE INDEX "Invoice_businessId_orderId_idx" ON "Invoice"("businessId", "orderId");

-- CreateIndex
CREATE INDEX "Invoice_businessId_quoteId_idx" ON "Invoice"("businessId", "quoteId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_businessId_id_key" ON "Invoice"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_businessId_kind_year_number_key" ON "Invoice"("businessId", "kind", "year", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_businessId_sourceId_key_key" ON "Invoice"("businessId", "sourceId", "key");

-- CreateIndex
CREATE INDEX "InvoiceLine_businessId_sourceId_idx" ON "InvoiceLine"("businessId", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceLine_businessId_id_key" ON "InvoiceLine"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceLine_businessId_invoiceId_position_key" ON "InvoiceLine"("businessId", "invoiceId", "position");

-- CreateIndex
CREATE INDEX "Instalment_businessId_invoiceId_idx" ON "Instalment"("businessId", "invoiceId");

-- CreateIndex
CREATE INDEX "Instalment_businessId_dueOn_idx" ON "Instalment"("businessId", "dueOn");

-- CreateIndex
CREATE UNIQUE INDEX "Instalment_businessId_id_key" ON "Instalment"("businessId", "id");

-- CreateIndex
CREATE INDEX "Cheque_businessId_status_dueOn_idx" ON "Cheque"("businessId", "status", "dueOn");

-- CreateIndex
CREATE INDEX "Cheque_businessId_ownerId_idx" ON "Cheque"("businessId", "ownerId");

-- CreateIndex
CREATE INDEX "Cheque_businessId_contactId_idx" ON "Cheque"("businessId", "contactId");

-- CreateIndex
CREATE INDEX "Cheque_businessId_invoiceId_idx" ON "Cheque"("businessId", "invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "Cheque_businessId_id_key" ON "Cheque"("businessId", "id");

-- CreateIndex
CREATE INDEX "Contract_businessId_status_number_idx" ON "Contract"("businessId", "status", "number");

-- CreateIndex
CREATE INDEX "Contract_businessId_ownerId_number_idx" ON "Contract"("businessId", "ownerId", "number");

-- CreateIndex
CREATE INDEX "Contract_businessId_contactId_idx" ON "Contract"("businessId", "contactId");

-- CreateIndex
CREATE INDEX "Contract_businessId_quoteId_idx" ON "Contract"("businessId", "quoteId");

-- CreateIndex
CREATE UNIQUE INDEX "Contract_businessId_id_key" ON "Contract"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Contract_businessId_number_key" ON "Contract"("businessId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "ContractVersion_businessId_id_key" ON "ContractVersion"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ContractVersion_businessId_contractId_round_key" ON "ContractVersion"("businessId", "contractId", "round");

-- CreateIndex
CREATE INDEX "Deposit_businessId_status_id_idx" ON "Deposit"("businessId", "status", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Deposit_businessId_id_key" ON "Deposit"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Deposit_businessId_key_key" ON "Deposit"("businessId", "key");

-- CreateIndex
CREATE INDEX "MoneyEvent_businessId_subject_subjectId_id_idx" ON "MoneyEvent"("businessId", "subject", "subjectId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "MoneyEvent_businessId_id_key" ON "MoneyEvent"("businessId", "id");

-- CreateIndex
CREATE INDEX "PaymentTry_businessId_paymentId_id_idx" ON "PaymentTry"("businessId", "paymentId", "id");

-- CreateIndex
CREATE INDEX "PaymentTry_businessId_accountId_idx" ON "PaymentTry"("businessId", "accountId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentTry_businessId_id_key" ON "PaymentTry"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentTry_businessId_provider_reference_key" ON "PaymentTry"("businessId", "provider", "reference");

-- CreateIndex
CREATE INDEX "TaxSubmission_businessId_status_idx" ON "TaxSubmission"("businessId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TaxSubmission_businessId_id_key" ON "TaxSubmission"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TaxSubmission_businessId_invoiceId_key" ON "TaxSubmission"("businessId", "invoiceId");

-- CreateIndex
CREATE INDEX "Payment_businessId_invoiceId_id_idx" ON "Payment"("businessId", "invoiceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_businessId_invoiceId_key_key" ON "Refund"("businessId", "invoiceId", "key");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_businessId_invoiceId_fkey" FOREIGN KEY ("businessId", "invoiceId") REFERENCES "Invoice"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_businessId_invoiceId_fkey" FOREIGN KEY ("businessId", "invoiceId") REFERENCES "Invoice"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MoneySetting" ADD CONSTRAINT "MoneySetting_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PaymentAccount" ADD CONSTRAINT "PaymentAccount_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "InvoiceSeries" ADD CONSTRAINT "InvoiceSeries_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MoneyTemplate" ADD CONSTRAINT "MoneyTemplate_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_businessId_branchId_fkey" FOREIGN KEY ("businessId", "branchId") REFERENCES "Branch"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_businessId_ownerId_fkey" FOREIGN KEY ("businessId", "ownerId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_businessId_contactId_fkey" FOREIGN KEY ("businessId", "contactId") REFERENCES "Contact"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_businessId_dealId_fkey" FOREIGN KEY ("businessId", "dealId") REFERENCES "Deal"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_businessId_orderId_fkey" FOREIGN KEY ("businessId", "orderId") REFERENCES "Order"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QuoteVersion" ADD CONSTRAINT "QuoteVersion_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QuoteVersion" ADD CONSTRAINT "QuoteVersion_businessId_quoteId_fkey" FOREIGN KEY ("businessId", "quoteId") REFERENCES "Quote"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_businessId_branchId_fkey" FOREIGN KEY ("businessId", "branchId") REFERENCES "Branch"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_businessId_ownerId_fkey" FOREIGN KEY ("businessId", "ownerId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_businessId_contactId_fkey" FOREIGN KEY ("businessId", "contactId") REFERENCES "Contact"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_businessId_orderId_fkey" FOREIGN KEY ("businessId", "orderId") REFERENCES "Order"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_businessId_quoteId_fkey" FOREIGN KEY ("businessId", "quoteId") REFERENCES "Quote"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_businessId_sourceId_fkey" FOREIGN KEY ("businessId", "sourceId") REFERENCES "Invoice"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "InvoiceLine" ADD CONSTRAINT "InvoiceLine_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "InvoiceLine" ADD CONSTRAINT "InvoiceLine_businessId_invoiceId_fkey" FOREIGN KEY ("businessId", "invoiceId") REFERENCES "Invoice"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "InvoiceLine" ADD CONSTRAINT "InvoiceLine_businessId_sourceId_fkey" FOREIGN KEY ("businessId", "sourceId") REFERENCES "InvoiceLine"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Instalment" ADD CONSTRAINT "Instalment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Instalment" ADD CONSTRAINT "Instalment_businessId_invoiceId_fkey" FOREIGN KEY ("businessId", "invoiceId") REFERENCES "Invoice"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Cheque" ADD CONSTRAINT "Cheque_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Cheque" ADD CONSTRAINT "Cheque_businessId_branchId_fkey" FOREIGN KEY ("businessId", "branchId") REFERENCES "Branch"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Cheque" ADD CONSTRAINT "Cheque_businessId_ownerId_fkey" FOREIGN KEY ("businessId", "ownerId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Cheque" ADD CONSTRAINT "Cheque_businessId_contactId_fkey" FOREIGN KEY ("businessId", "contactId") REFERENCES "Contact"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Cheque" ADD CONSTRAINT "Cheque_businessId_invoiceId_fkey" FOREIGN KEY ("businessId", "invoiceId") REFERENCES "Invoice"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_businessId_branchId_fkey" FOREIGN KEY ("businessId", "branchId") REFERENCES "Branch"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_businessId_ownerId_fkey" FOREIGN KEY ("businessId", "ownerId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_businessId_contactId_fkey" FOREIGN KEY ("businessId", "contactId") REFERENCES "Contact"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_businessId_quoteId_fkey" FOREIGN KEY ("businessId", "quoteId") REFERENCES "Quote"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ContractVersion" ADD CONSTRAINT "ContractVersion_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ContractVersion" ADD CONSTRAINT "ContractVersion_businessId_contractId_fkey" FOREIGN KEY ("businessId", "contractId") REFERENCES "Contract"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Deposit" ADD CONSTRAINT "Deposit_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Deposit" ADD CONSTRAINT "Deposit_businessId_paymentId_fkey" FOREIGN KEY ("businessId", "paymentId") REFERENCES "Payment"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MoneyEvent" ADD CONSTRAINT "MoneyEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PaymentTry" ADD CONSTRAINT "PaymentTry_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PaymentTry" ADD CONSTRAINT "PaymentTry_businessId_paymentId_fkey" FOREIGN KEY ("businessId", "paymentId") REFERENCES "Payment"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PaymentTry" ADD CONSTRAINT "PaymentTry_businessId_accountId_fkey" FOREIGN KEY ("businessId", "accountId") REFERENCES "PaymentAccount"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TaxSubmission" ADD CONSTRAINT "TaxSubmission_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TaxSubmission" ADD CONSTRAINT "TaxSubmission_businessId_invoiceId_fkey" FOREIGN KEY ("businessId", "invoiceId") REFERENCES "Invoice"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Whatever was begun at a bank before has one visit.
ALTER TABLE "Payment" NO FORCE ROW LEVEL SECURITY;
INSERT INTO "PaymentTry" ("businessId","paymentId",provider,reference,url,state,"createdAt")
  SELECT "businessId",id,provider,reference,'',
    CASE status WHEN 'started' THEN 'open' WHEN 'verified' THEN 'paid' ELSE 'failed' END,"createdAt"
  FROM "Payment" WHERE method = 'online' AND reference IS NOT NULL;
ALTER TABLE "Payment" FORCE ROW LEVEL SECURITY;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['MoneySetting','PaymentAccount','InvoiceSeries','MoneyTemplate','Quote',
    'QuoteVersion','Invoice','InvoiceLine','Instalment','Cheque','Contract','ContractVersion','Deposit',
    'MoneyEvent','PaymentTry','TaxSubmission'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($policy$CREATE POLICY tenant_isolation ON %I
      USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)$policy$, t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO crm_app', t);
  END LOOP;
  CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON "MoneyEvent"
    FOR EACH STATEMENT EXECUTE FUNCTION refuse_change();
END $$;

GRANT UPDATE ("updatedAt",version,"sellerName","nationalId","economicCode",phone,address,"postalCode",footer,
  "quoteDays","dueDays","linkDays","remindDays","nextQuote","nextContract") ON "MoneySetting" TO crm_app;
GRANT UPDATE ("updatedAt",version,"deletedAt",status,"checkedAt","troubleAt") ON "PaymentAccount" TO crm_app;
GRANT UPDATE ("updatedAt",version,next) ON "InvoiceSeries" TO crm_app;
GRANT UPDATE ("updatedAt",version,"deletedAt",name,data) ON "MoneyTemplate" TO crm_app;
GRANT UPDATE ("updatedAt",version,title,status,round,total,"validUntil","sentAt","closedAt",reason,"orderId")
  ON "Quote" TO crm_app;
GRANT UPDATE ("updatedAt",version,lines,rule,note,buyer,"validUntil",subtotal,"discountTotal","taxTotal",
  shipping,total,"sentAt") ON "QuoteVersion" TO crm_app;
GRANT UPDATE ("updatedAt",version,status,year,number,buyer,seller,"issuedAt","issuedOn","dueOn",note,rule,
  subtotal,"discountTotal","taxTotal",shipping,total,paid,refunded,credited,"planBase") ON "Invoice" TO crm_app;
GRANT DELETE ON "Invoice" TO crm_app;
GRANT UPDATE ("updatedAt",version,credited) ON "InvoiceLine" TO crm_app;
GRANT DELETE ON "InvoiceLine" TO crm_app;
GRANT UPDATE ("updatedAt",version,"cancelledAt") ON "Instalment" TO crm_app;
GRANT UPDATE ("updatedAt",version,status,"clearedOn",reason,"dueOn","invoiceId",note) ON "Cheque" TO crm_app;
GRANT UPDATE ("updatedAt",version,title,status,round,"startsOn","endsOn","signedOn",reason) ON "Contract" TO crm_app;
GRANT UPDATE ("updatedAt",version,body,"values","sentAt") ON "ContractVersion" TO crm_app;
GRANT UPDATE ("updatedAt",version,status,"paymentId") ON "Deposit" TO crm_app;
GRANT UPDATE ("updatedAt",version,state,round) ON "PaymentTry" TO crm_app;
GRANT UPDATE ("updatedAt",version,status,attempts,reference,problems,"sentAt") ON "TaxSubmission" TO crm_app;
GRANT UPDATE ("claimId") ON "Payment" TO crm_app;
GRANT UPDATE ("pricesAgreed") ON "Order" TO crm_app;
-- When somebody leaves, a colleague gets the papers.
GRANT UPDATE ("ownerId") ON "Quote", "Invoice", "Cheque", "Contract" TO crm_app;

-- One active merchant id, and one invoice for an order.
CREATE UNIQUE INDEX "PaymentAccount_one" ON "PaymentAccount" ("businessId") WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX "Invoice_one_for_order" ON "Invoice" ("businessId","orderId")
  WHERE kind = 'invoice' AND "orderId" IS NOT NULL;
CREATE UNIQUE INDEX "Invoice_one_for_quote" ON "Invoice" ("businessId","quoteId")
  WHERE kind = 'invoice' AND "quoteId" IS NOT NULL;

ALTER TABLE "Payment" DROP CONSTRAINT payment_known;
ALTER TABLE "Payment" ADD CONSTRAINT payment_known CHECK (amount > 0
  AND status IN ('started','verified','failed') AND method IN ('online','cash','card','transfer','cheque')
  AND (status <> 'verified' OR "verifiedAt" IS NOT NULL) AND num_nonnulls("orderId","invoiceId") = 1);
ALTER TABLE "Refund" ADD CONSTRAINT refund_of_one CHECK (num_nonnulls("orderId","invoiceId") = 1);
ALTER TABLE "PaymentAccount" ADD CONSTRAINT account_known
  CHECK (provider = 'zarinpal' AND status IN ('new','works','refused')
    AND mode IN ('sandbox','live') AND (status <> 'works' OR mode IS NOT NULL));
ALTER TABLE "MoneySetting" ADD CONSTRAINT money_setting_range CHECK ("quoteDays" BETWEEN 1 AND 365
  AND "dueDays" BETWEEN 0 AND 365 AND "linkDays" BETWEEN 1 AND 30 AND "remindDays" BETWEEN 0 AND 60);
ALTER TABLE "InvoiceSeries" ADD CONSTRAINT series_known CHECK (kind IN ('invoice','credit') AND next >= 1);
ALTER TABLE "MoneyTemplate" ADD CONSTRAINT template_known CHECK (kind IN ('quote','contract'));
ALTER TABLE "Quote" ADD CONSTRAINT quote_known CHECK (total >= 0 AND round >= 1
  AND status IN ('draft','sent','accepted','declined','converted'));
ALTER TABLE "QuoteVersion" ADD CONSTRAINT quote_version_amounts CHECK (subtotal >= 0 AND "taxTotal" >= 0
  AND shipping >= 0 AND "discountTotal" BETWEEN 0 AND subtotal AND total >= 0);
ALTER TABLE "Invoice" ADD CONSTRAINT invoice_known CHECK (kind IN ('invoice','credit')
  AND status IN ('draft','issued') AND (kind = 'credit') = ("sourceId" IS NOT NULL)
  AND (kind = 'invoice' OR (paid = 0 AND refunded = 0 AND credited = 0))
  AND (status = 'draft') = (number IS NULL)
  AND num_nonnulls(year,number,"issuedAt","issuedOn",seller) IN (0,5));
ALTER TABLE "Invoice" ADD CONSTRAINT invoice_amounts CHECK (subtotal >= 0 AND "taxTotal" >= 0
  AND shipping >= 0 AND total >= 0 AND paid >= 0 AND refunded BETWEEN 0 AND paid
  AND credited BETWEEN 0 AND total AND (status = 'issued' OR (paid = 0 AND credited = 0)));
ALTER TABLE "InvoiceLine" ADD CONSTRAINT invoice_line_amounts CHECK (quantity BETWEEN 1 AND 999999
  AND credited BETWEEN 0 AND quantity AND "unitPrice" >= 0 AND tax >= 0 AND "taxRate" BETWEEN 0 AND 10000
  AND total = "unitPrice" * quantity - discount + CASE WHEN "taxIncluded" THEN 0 ELSE tax END AND total >= 0);
ALTER TABLE "Instalment" ADD CONSTRAINT instalment_amount CHECK (amount > 0);
ALTER TABLE "Cheque" ADD CONSTRAINT cheque_known CHECK (amount > 0 AND direction IN ('received','issued')
  AND status IN ('pending','deposited','cleared','bounced','returned')
  AND (status = 'cleared') = ("clearedOn" IS NOT NULL) AND (sayad IS NULL OR sayad ~ '^\d{16}$'));
ALTER TABLE "Contract" ADD CONSTRAINT contract_known CHECK (round >= 1
  AND status IN ('draft','sent','signed','cancelled') AND (status <> 'signed' OR "signedOn" IS NOT NULL));
ALTER TABLE "Deposit" ADD CONSTRAINT deposit_known CHECK (amount > 0
  AND status IN ('open','matched','ignored') AND (status = 'matched') = ("paymentId" IS NOT NULL));
ALTER TABLE "PaymentTry" ADD CONSTRAINT try_known CHECK (state IN ('open','paid','failed','left','unclear'));
ALTER TABLE "TaxSubmission" ADD CONSTRAINT tax_known
  CHECK (status IN ('queued','sent','accepted','rejected','failed'));

-- What is issued never changes: only the sums of its money do. Not even a mistake of the program may.
CREATE FUNCTION keep_invoice() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE may text[] := ARRAY['paid','refunded','credited','planBase','ownerId','version','updatedAt'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'an invoice begins as a draft' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  -- The number that the series has just given, and no other: no gap, also not by a mistake.
  IF TG_OP = 'UPDATE' AND OLD.status = 'draft' AND NEW.status = 'issued' AND NOT EXISTS (
      SELECT FROM "InvoiceSeries" s WHERE s."businessId" = NEW."businessId" AND s.kind = NEW.kind
        AND s.year = NEW.year AND s.next = NEW.number + 1) THEN
    RAISE EXCEPTION 'the number is not the next one' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status = 'issued' AND (TG_OP = 'DELETE' OR to_jsonb(NEW) - may <> to_jsonb(OLD) - may) THEN
    RAISE EXCEPTION 'an issued invoice does not change' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER keep_invoice BEFORE INSERT OR UPDATE OR DELETE ON "Invoice"
  FOR EACH ROW EXECUTE FUNCTION keep_invoice();

CREATE FUNCTION keep_invoice_line() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  line "InvoiceLine" := CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
  may text[] := ARRAY['credited','version','updatedAt'];
BEGIN
  IF TG_OP = 'UPDATE' AND to_jsonb(NEW) - may = to_jsonb(OLD) - may THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' OR (SELECT status FROM "Invoice" WHERE id = line."invoiceId"
      AND "businessId" = line."businessId") IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'an issued invoice does not change' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN line;
END $$;
CREATE TRIGGER keep_invoice_line BEFORE INSERT OR UPDATE OR DELETE ON "InvoiceLine"
  FOR EACH ROW EXECUTE FUNCTION keep_invoice_line();

-- The same for what a customer has already received.
CREATE FUNCTION keep_sent_version() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF OLD."sentAt" IS NOT NULL THEN
    RAISE EXCEPTION 'a sent version does not change' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER keep_sent_version BEFORE UPDATE ON "QuoteVersion"
  FOR EACH ROW EXECUTE FUNCTION keep_sent_version();
CREATE TRIGGER keep_sent_version BEFORE UPDATE ON "ContractVersion"
  FOR EACH ROW EXECUTE FUNCTION keep_sent_version();

-- Numbers go up by one and never back.
CREATE FUNCTION keep_series() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NEW.next <> OLD.next + 1 THEN
    RAISE EXCEPTION 'numbers go up by one' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER keep_series BEFORE UPDATE ON "InvoiceSeries"
  FOR EACH ROW EXECUTE FUNCTION keep_series();

-- The money of an order stays with the order. Its invoice shows the same sums, in the same transaction.
CREATE FUNCTION mirror_order_money() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  UPDATE "Invoice" SET paid = NEW.paid, refunded = NEW.refunded, version = version + 1, "updatedAt" = now()
    WHERE "businessId" = NEW."businessId" AND "orderId" = NEW.id AND kind = 'invoice' AND status = 'issued';
  RETURN NULL;
END $$;
CREATE TRIGGER mirror_order_money AFTER UPDATE OF paid, refunded ON "Order"
  FOR EACH ROW WHEN (OLD.paid <> NEW.paid OR OLD.refunded <> NEW.refunded)
  EXECUTE FUNCTION mirror_order_money();
REVOKE ALL ON FUNCTION keep_invoice(), keep_invoice_line(), keep_sent_version(), keep_series(),
  mirror_order_money() FROM PUBLIC;

-- The numbers of the day are told once a day.
ALTER TABLE "BusinessSignal" DROP CONSTRAINT "BusinessSignal_kind_check",
  ADD CONSTRAINT "BusinessSignal_kind_check"
    CHECK ("kind" IN ('health', 'welcome', 'first_result', 'weekly', 'money.day'));

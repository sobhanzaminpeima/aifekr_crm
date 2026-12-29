-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "resellerId" UUID;

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "discount" INTEGER;

-- AlterTable
ALTER TABLE "Announcement" ADD COLUMN     "toResellers" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "PlatformInvoice" ADD COLUMN     "couponId" UUID;

-- CreateTable
CREATE TABLE "Reseller" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "name" TEXT NOT NULL,
    "region" "Region" NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'applied',
    "level" TEXT NOT NULL DEFAULT 'start',
    "stage" TEXT NOT NULL DEFAULT 'good',
    "stageAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contactName" TEXT,
    "contactPhone" TEXT,
    "note" TEXT,
    "reason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Reseller_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResellerMember" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "resellerId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResellerMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerSession" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "memberId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "PartnerSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResellerTerms" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "resellerId" UUID NOT NULL,
    "percent" INTEGER NOT NULL,
    "steps" JSONB NOT NULL DEFAULT '[]',
    "maxPercent" INTEGER NOT NULL,
    "lowPercent" INTEGER NOT NULL,
    "minBusinesses" INTEGER NOT NULL,
    "minFrom" TIMESTAMPTZ(3) NOT NULL,
    "creditLimit" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "dueDays" INTEGER NOT NULL,
    "blockDays" INTEGER NOT NULL,
    "graceDays" INTEGER NOT NULL,
    "trialDays" INTEGER NOT NULL,
    "note" TEXT,
    "staffId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "agreedAt" TIMESTAMPTZ(3),
    "agreedById" UUID,

    CONSTRAINT "ResellerTerms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResellerBrand" (
    "resellerId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "colour" TEXT,
    "logoId" UUID,
    "senderLine" TEXT,
    "supportPhone" TEXT,
    "supportEmail" TEXT,
    "chatLine" TEXT,
    "domain" TEXT,
    "domainToken" TEXT,
    "domainProvedAt" TIMESTAMPTZ(3),
    "careOff" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResellerBrand_pkey" PRIMARY KEY ("resellerId")
);

-- CreateTable
CREATE TABLE "ResellerEntry" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "resellerId" UUID NOT NULL,
    "forBusinessId" UUID,
    "kind" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "detail" JSONB NOT NULL DEFAULT '{}',
    "periodStart" TIMESTAMPTZ(3),
    "periodEnd" TIMESTAMPTZ(3),
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT clock_timestamp(),

    CONSTRAINT "ResellerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResellerInvoice" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "resellerId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "month" TEXT NOT NULL,
    "fromAt" TIMESTAMPTZ(3) NOT NULL,
    "untilAt" TIMESTAMPTZ(3) NOT NULL,
    "total" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "dueAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResellerInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResellerPayment" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "resellerId" UUID NOT NULL,
    "amount" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'reported',
    "reason" TEXT,
    "reportedById" UUID NOT NULL,
    "staffId" UUID,
    "decidedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResellerPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessMove" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "fromId" UUID,
    "toId" UUID,
    "reason" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'asked',
    "askedByType" "ActorType" NOT NULL,
    "askedById" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BusinessMove_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerThread" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "resellerId" UUID,
    "forBusinessId" UUID,
    "subject" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "lastSide" TEXT NOT NULL DEFAULT 'them',
    "lastAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartnerThread_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerMessage" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "threadId" UUID NOT NULL,
    "resellerId" UUID,
    "forBusinessId" UUID,
    "side" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "fileId" UUID,
    "mailingId" UUID,
    "readAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartnerMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerFile" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "resellerId" UUID,
    "forBusinessId" UUID,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "hash" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'quarantine',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartnerFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Mailing" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "resellerId" UUID,
    "target" TEXT NOT NULL,
    "filter" JSONB NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "sendAt" TIMESTAMPTZ(3) NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'planned',
    "total" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Mailing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MailingItem" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "mailingId" UUID NOT NULL,
    "toId" UUID NOT NULL,
    "toName" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'waiting',
    "reason" TEXT,
    "threadId" UUID,
    "sentAt" TIMESTAMPTZ(3),

    CONSTRAINT "MailingItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CareJourney" (
    "code" TEXT NOT NULL,
    "isOn" BOOLEAN NOT NULL DEFAULT true,
    "needsYes" BOOLEAN NOT NULL DEFAULT true,
    "holdout" INTEGER NOT NULL DEFAULT 10,
    "textFa" TEXT,
    "textEn" TEXT,
    "updatedById" UUID,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CareJourney_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "CareTouch" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "journey" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "reason" TEXT,
    "data" JSONB NOT NULL DEFAULT '{}',
    "text" TEXT,
    "why" JSONB,
    "essential" BOOLEAN NOT NULL DEFAULT false,
    "marketing" BOOLEAN NOT NULL DEFAULT false,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "credit" INTEGER NOT NULL DEFAULT 0,
    "dueAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "sentAt" TIMESTAMPTZ(3),
    "toldIds" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    "toldAt" TIMESTAMPTZ(3),
    "goalAt" TIMESTAMPTZ(3),
    "decidedById" UUID,
    "decidedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CareTouch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CareChoice" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "marketingAt" TIMESTAMPTZ(3),
    "off" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "quietFrom" INTEGER NOT NULL DEFAULT 21,
    "quietTo" INTEGER NOT NULL DEFAULT 9,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CareChoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformBrief" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "kind" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformBrief_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReferralCode" (
    "businessId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReferralCode_pkey" PRIMARY KEY ("businessId")
);

-- CreateTable
CREATE TABLE "Referral" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "newBusinessId" UUID NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'waiting',
    "reason" TEXT,
    "units" INTEGER NOT NULL DEFAULT 0,
    "decidedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Referral_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Coupon" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "code" TEXT NOT NULL,
    "percent" INTEGER NOT NULL,
    "planIds" UUID[] DEFAULT ARRAY[]::UUID[],
    "maxUses" INTEGER NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "retiredAt" TIMESTAMPTZ(3),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Thanks" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "fromId" UUID NOT NULL,
    "toId" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Thanks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Reseller_status_id_idx" ON "Reseller"("status", "id");

-- CreateIndex
CREATE INDEX "ResellerMember_userId_idx" ON "ResellerMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ResellerMember_resellerId_userId_key" ON "ResellerMember"("resellerId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "PartnerSession_tokenHash_key" ON "PartnerSession"("tokenHash");

-- CreateIndex
CREATE INDEX "PartnerSession_memberId_idx" ON "PartnerSession"("memberId");

-- CreateIndex
CREATE INDEX "PartnerSession_expiresAt_idx" ON "PartnerSession"("expiresAt");

-- CreateIndex
CREATE INDEX "ResellerTerms_resellerId_id_idx" ON "ResellerTerms"("resellerId", "id");

-- CreateIndex
CREATE INDEX "ResellerEntry_resellerId_id_idx" ON "ResellerEntry"("resellerId", "id");

-- CreateIndex
CREATE INDEX "ResellerEntry_forBusinessId_idx" ON "ResellerEntry"("forBusinessId");

-- CreateIndex
CREATE UNIQUE INDEX "ResellerEntry_resellerId_key_key" ON "ResellerEntry"("resellerId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "ResellerInvoice_number_key" ON "ResellerInvoice"("number");

-- CreateIndex
CREATE UNIQUE INDEX "ResellerInvoice_resellerId_month_key" ON "ResellerInvoice"("resellerId", "month");

-- CreateIndex
CREATE INDEX "ResellerPayment_status_id_idx" ON "ResellerPayment"("status", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ResellerPayment_resellerId_reference_key" ON "ResellerPayment"("resellerId", "reference");

-- CreateIndex
CREATE INDEX "BusinessMove_state_id_idx" ON "BusinessMove"("state", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessMove_businessId_id_key" ON "BusinessMove"("businessId", "id");

-- CreateIndex
CREATE INDEX "PartnerThread_forBusinessId_lastAt_idx" ON "PartnerThread"("forBusinessId", "lastAt");

-- CreateIndex
CREATE INDEX "PartnerThread_resellerId_lastAt_idx" ON "PartnerThread"("resellerId", "lastAt");

-- CreateIndex
CREATE INDEX "PartnerThread_status_lastAt_idx" ON "PartnerThread"("status", "lastAt");

-- CreateIndex
CREATE INDEX "PartnerMessage_threadId_id_idx" ON "PartnerMessage"("threadId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PartnerMessage_mailingId_threadId_key" ON "PartnerMessage"("mailingId", "threadId");

-- CreateIndex
CREATE UNIQUE INDEX "PartnerFile_storageKey_key" ON "PartnerFile"("storageKey");

-- CreateIndex
CREATE INDEX "PartnerFile_state_id_idx" ON "PartnerFile"("state", "id");

-- CreateIndex
CREATE INDEX "Mailing_state_sendAt_idx" ON "Mailing"("state", "sendAt");

-- CreateIndex
CREATE INDEX "Mailing_resellerId_id_idx" ON "Mailing"("resellerId", "id");

-- CreateIndex
CREATE INDEX "MailingItem_mailingId_state_id_idx" ON "MailingItem"("mailingId", "state", "id");

-- CreateIndex
CREATE UNIQUE INDEX "MailingItem_mailingId_toId_key" ON "MailingItem"("mailingId", "toId");

-- CreateIndex
CREATE INDEX "CareTouch_businessId_state_dueAt_idx" ON "CareTouch"("businessId", "state", "dueAt");

-- CreateIndex
CREATE INDEX "CareTouch_state_id_idx" ON "CareTouch"("state", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CareTouch_businessId_id_key" ON "CareTouch"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CareTouch_businessId_key_key" ON "CareTouch"("businessId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "CareChoice_businessId_userId_key" ON "CareChoice"("businessId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformBrief_kind_day_key" ON "PlatformBrief"("kind", "day");

-- CreateIndex
CREATE UNIQUE INDEX "ReferralCode_code_key" ON "ReferralCode"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Referral_newBusinessId_key" ON "Referral"("newBusinessId");

-- CreateIndex
CREATE UNIQUE INDEX "Referral_businessId_id_key" ON "Referral"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Coupon_code_key" ON "Coupon"("code");

-- CreateIndex
CREATE INDEX "Thanks_businessId_toId_idx" ON "Thanks"("businessId", "toId");

-- CreateIndex
CREATE UNIQUE INDEX "Thanks_businessId_id_key" ON "Thanks"("businessId", "id");

-- CreateIndex
CREATE INDEX "Business_resellerId_idx" ON "Business"("resellerId");

-- AddForeignKey
ALTER TABLE "Business" ADD CONSTRAINT "Business_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "Reseller"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PlatformInvoice" ADD CONSTRAINT "PlatformInvoice_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ResellerMember" ADD CONSTRAINT "ResellerMember_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "Reseller"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ResellerMember" ADD CONSTRAINT "ResellerMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PartnerSession" ADD CONSTRAINT "PartnerSession_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "ResellerMember"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ResellerTerms" ADD CONSTRAINT "ResellerTerms_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "Reseller"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ResellerBrand" ADD CONSTRAINT "ResellerBrand_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "Reseller"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ResellerEntry" ADD CONSTRAINT "ResellerEntry_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "Reseller"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ResellerInvoice" ADD CONSTRAINT "ResellerInvoice_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "Reseller"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ResellerPayment" ADD CONSTRAINT "ResellerPayment_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "Reseller"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BusinessMove" ADD CONSTRAINT "BusinessMove_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PartnerMessage" ADD CONSTRAINT "PartnerMessage_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "PartnerThread"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PartnerMessage" ADD CONSTRAINT "PartnerMessage_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "PartnerFile"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MailingItem" ADD CONSTRAINT "MailingItem_mailingId_fkey" FOREIGN KEY ("mailingId") REFERENCES "Mailing"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CareTouch" ADD CONSTRAINT "CareTouch_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CareChoice" ADD CONSTRAINT "CareChoice_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CareChoice" ADD CONSTRAINT "CareChoice_businessId_userId_fkey" FOREIGN KEY ("businessId", "userId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ReferralCode" ADD CONSTRAINT "ReferralCode_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Thanks" ADD CONSTRAINT "Thanks_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Thanks" ADD CONSTRAINT "Thanks_businessId_fromId_fkey" FOREIGN KEY ("businessId", "fromId") REFERENCES "Membership"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Thanks" ADD CONSTRAINT "Thanks_businessId_toId_fkey" FOREIGN KEY ("businessId", "toId") REFERENCES "Membership"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- The role crm_partner comes from `npm run db:setup`, like the others. Run that first.
GRANT USAGE ON SCHEMA public TO crm_partner;

-- ---------------------------------------------------------------- who may see what
-- The reseller of the person whose session this transaction carries. crm_partner cannot name one: it
-- shows the hash of a session, and gets nothing without a living one.
GRANT CREATE ON SCHEMA public TO crm_definer;
GRANT SELECT ON "Reseller", "ResellerMember", "PartnerSession", "ResellerTerms", "ResellerBrand", "ResellerEntry",
  "ResellerInvoice", "ResellerPayment", "BusinessMove", "PartnerThread", "Coupon", "Referral", "ReferralCode",
  "CareTouch", "BusinessSignal" TO crm_definer;
GRANT SELECT ("resellerId"), UPDATE ("resellerId") ON "Business" TO crm_definer;
GRANT SELECT (id, "userId", "endedAt", "expiresAt", "provedAt", "provedWith", "currentBusinessId", "lastSeenAt") ON "Session" TO crm_definer;
GRANT SELECT (id, status, name, phone) ON "User" TO crm_definer;
GRANT INSERT, UPDATE (role, status, name, "updatedAt") ON "ResellerMember" TO crm_definer;
GRANT INSERT, UPDATE ("updatedAt") ON "Reseller" TO crm_definer;
GRANT INSERT, UPDATE ("lastSeenAt", "endedAt"), DELETE ON "PartnerSession" TO crm_definer;
GRANT UPDATE ("agreedAt", "agreedById") ON "ResellerTerms" TO crm_definer;
GRANT INSERT ON "ResellerEntry", "ResellerInvoice", "BusinessMove", "Referral" TO crm_definer;
GRANT UPDATE (status, "staffId", "decidedAt", reason) ON "ResellerPayment" TO crm_definer;
GRANT UPDATE (state, "decidedById", "decidedAt") ON "BusinessMove" TO crm_definer;
GRANT UPDATE (status, "updatedAt") ON "PartnerThread" TO crm_definer;
GRANT UPDATE (state, reason, units, "decidedAt") ON "Referral" TO crm_definer;
GRANT UPDATE (state, reason) ON "CareTouch" TO crm_definer;
GRANT UPDATE (discount) ON "Subscription" TO crm_definer;
GRANT SELECT (agent, state, "createdAt") ON "AgentRequest" TO crm_definer;
GRANT UPDATE ("retiredAt") ON "Coupon" TO crm_definer;
GRANT INSERT ON "PlatformAuditLog" TO crm_definer;
GRANT SELECT (id, "businessId", action, "after", "createdAt") ON "AuditLog" TO crm_definer;
INSERT INTO "PlatformCounter" (name, next) VALUES ('reseller', 1001);

SET ROLE crm_definer;
CREATE FUNCTION partner_member() RETURNS TABLE ("memberId" uuid, "resellerId" uuid, "userId" uuid, role text, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT m.id, m."resellerId", m."userId", m.role, m.name
  FROM public."PartnerSession" p
  JOIN public."ResellerMember" m ON m.id = p."memberId" AND m.status = 'active'
  JOIN public."Reseller" r ON r.id = m."resellerId" AND r.status <> 'refused'
  JOIN public."User" u ON u.id = m."userId" AND u.status = 'active'
  JOIN public."Session" s ON s.id = p."sessionId" AND s."userId" = m."userId" AND s."endedAt" IS NULL
    AND s."expiresAt" > clock_timestamp()
  WHERE p."tokenHash" = nullif(current_setting('app.partner_token', true), '') AND p."endedAt" IS NULL
    AND p."expiresAt" > clock_timestamp() AND p."lastSeenAt" > clock_timestamp() - interval '30 minutes'
$$;
CREATE FUNCTION partner_here() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT m."resellerId" FROM public.partner_member() m
$$;
-- True only while this business belongs to the reseller of the session.
CREATE FUNCTION partner_has(p_business uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM public."Business" b WHERE b.id = p_business AND b."resellerId" = public.partner_here())
$$;
RESET ROLE;

DO $$
DECLARE t text;
BEGIN
  -- Rows of a business.
  FOREACH t IN ARRAY ARRAY['BusinessMove','CareTouch','CareChoice','ReferralCode','Referral','Thanks'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($policy$CREATE POLICY tenant_isolation ON %I
      USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)$policy$, t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['BusinessMove','CareTouch','Referral'] LOOP
    EXECUTE format('CREATE POLICY platform_reads ON %I FOR SELECT TO crm_platform USING (true)', t);
    EXECUTE format('GRANT SELECT ON %I TO crm_platform', t);
  END LOOP;
  -- Rows of a reseller. crm_app has no right on them.
  FOREACH t IN ARRAY ARRAY['ResellerMember','ResellerTerms','ResellerBrand','ResellerEntry','ResellerInvoice',
    'ResellerPayment'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY platform_works ON %I TO crm_platform USING (true) WITH CHECK (true)', t);
    EXECUTE format('CREATE POLICY own_reseller ON %I TO crm_partner USING ("resellerId" = (SELECT partner_here()))
      WITH CHECK ("resellerId" = (SELECT partner_here()))', t);
    EXECUTE format('GRANT SELECT ON %I TO crm_platform, crm_partner', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['ResellerEntry','ResellerInvoice','Thanks'] LOOP
    EXECUTE format('CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON %I
      FOR EACH STATEMENT EXECUTE FUNCTION refuse_change()', t);
  END LOOP;
  -- Conversations have three possible sides. We do not see what a reseller and its customer write.
  FOREACH t IN ARRAY ARRAY['PartnerThread','PartnerMessage','PartnerFile'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($policy$CREATE POLICY of_business ON %I TO crm_app
      USING ("forBusinessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK ("forBusinessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)$policy$, t);
    EXECUTE format($policy$CREATE POLICY of_reseller ON %I TO crm_partner
      USING ("resellerId" = (SELECT partner_here()) AND ("forBusinessId" IS NULL OR partner_has("forBusinessId")))
      WITH CHECK ("resellerId" = (SELECT partner_here()) AND ("forBusinessId" IS NULL OR partner_has("forBusinessId")))$policy$, t);
    EXECUTE format($policy$CREATE POLICY of_platform ON %I TO crm_platform
      USING ("resellerId" IS NULL OR "forBusinessId" IS NULL)
      WITH CHECK ("resellerId" IS NULL OR "forBusinessId" IS NULL)$policy$, t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO crm_app, crm_partner, crm_platform', t);
  END LOOP;
  ALTER TABLE "Reseller" ENABLE ROW LEVEL SECURITY;
  ALTER TABLE "Reseller" FORCE ROW LEVEL SECURITY;
  CREATE POLICY platform_works ON "Reseller" TO crm_platform USING (true) WITH CHECK (true);
  CREATE POLICY own_reseller ON "Reseller" FOR SELECT TO crm_partner USING (id = (SELECT partner_here()));
  FOREACH t IN ARRAY ARRAY['Mailing','MailingItem'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO crm_partner, crm_platform', t);
  END LOOP;
  CREATE POLICY platform_works ON "Mailing" TO crm_platform USING ("resellerId" IS NULL) WITH CHECK ("resellerId" IS NULL);
  CREATE POLICY own_reseller ON "Mailing" TO crm_partner USING ("resellerId" = (SELECT partner_here()))
    WITH CHECK ("resellerId" = (SELECT partner_here()));
  -- "Mailing" shows here only what the policies above let through.
  CREATE POLICY of_mailing ON "MailingItem" USING (EXISTS (SELECT FROM "Mailing" m WHERE m.id = "mailingId"))
    WITH CHECK (EXISTS (SELECT FROM "Mailing" m WHERE m.id = "mailingId"));
  ALTER TABLE "PartnerSession" ENABLE ROW LEVEL SECURITY;
  ALTER TABLE "PartnerSession" FORCE ROW LEVEL SECURITY;
END $$;

GRANT SELECT, INSERT ON "Reseller" TO crm_platform;
GRANT SELECT (id, name, region, status, level, stage, "stageAt", reason, "createdAt") ON "Reseller" TO crm_partner;
GRANT UPDATE (name, status, level, stage, "stageAt", "contactName", "contactPhone", note, reason, version, "updatedAt")
  ON "Reseller" TO crm_platform;
GRANT INSERT ON "ResellerTerms" TO crm_platform;
GRANT INSERT, UPDATE (name, colour, "logoId", "senderLine", "supportPhone", "supportEmail", "chatLine", domain, "domainToken",
  "domainProvedAt", "careOff", version, "updatedAt") ON "ResellerBrand" TO crm_partner;
GRANT INSERT ("resellerId", amount, currency, reference, "reportedById") ON "ResellerPayment" TO crm_partner;
GRANT UPDATE (status, "lastSide", "lastAt", "updatedAt") ON "PartnerThread" TO crm_app, crm_partner, crm_platform;
GRANT UPDATE ("readAt") ON "PartnerMessage" TO crm_app, crm_partner, crm_platform;
GRANT UPDATE (state, "updatedAt", "endedAt") ON "Mailing" TO crm_platform, crm_partner;
GRANT UPDATE (state, reason, "threadId", "sentAt") ON "MailingItem" TO crm_platform, crm_partner;
GRANT SELECT ON "Plan", "PlanPrice", "PlanLimit", "SaleItem" TO crm_partner;

GRANT INSERT, UPDATE (state, "decidedById", "decidedAt") ON "BusinessMove" TO crm_platform;
GRANT SELECT ON "BusinessMove" TO crm_app;
GRANT SELECT, INSERT, UPDATE (state, reason, "sentAt", "goalAt", "toldIds", "toldAt") ON "CareTouch" TO crm_app;
GRANT INSERT, UPDATE (state, reason, text, credit, "dueAt", "decidedById", "decidedAt") ON "CareTouch" TO crm_platform;
GRANT SELECT ON "CareJourney" TO crm_app, crm_platform;
GRANT UPDATE ("isOn", "needsYes", holdout, "textFa", "textEn", "updatedById", "updatedAt") ON "CareJourney" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("marketingAt", "off", "quietFrom", "quietTo", "updatedAt") ON "CareChoice" TO crm_app;
GRANT SELECT, INSERT ON "ReferralCode", "Thanks" TO crm_app;
GRANT SELECT ON "Referral" TO crm_app;
GRANT SELECT, INSERT ON "PlatformBrief" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("retiredAt") ON "Coupon" TO crm_platform;
GRANT INSERT ("toResellers"), UPDATE ("toResellers") ON "Announcement" TO crm_platform;

DROP POLICY for_this_business ON "Announcement";
CREATE POLICY for_this_business ON "Announcement" FOR SELECT TO crm_app USING (
  "publishedAt" IS NOT NULL AND "withdrawnAt" IS NULL
  AND "startsAt" <= clock_timestamp() AND ("endsAt" IS NULL OR "endsAt" > clock_timestamp())
  AND EXISTS (
    SELECT FROM "Business" b JOIN "Subscription" s ON s."businessId" = b."id"
    WHERE b."id" = nullif(current_setting('app.tenant_id', true), '')::uuid
      AND ("toResellers" OR b."resellerId" IS NULL)
      AND (cardinality("regions") = 0 OR b."region" = ANY ("regions"))
      AND (cardinality("planIds") = 0 OR s."planId" = ANY ("planIds"))
  )
);

-- ---------------------------------------------------------------- what is always true
ALTER TABLE "Reseller" ADD CONSTRAINT reseller_known CHECK (status IN ('applied','active','stopped','ended','refused')
  AND level IN ('start','silver','gold') AND stage IN ('good','late','blocked','released'));
ALTER TABLE "ResellerMember" ADD CONSTRAINT reseller_member_known CHECK (role IN ('owner','sales','finance','support')
  AND status IN ('active','inactive'));
CREATE UNIQUE INDEX "ResellerMember_one_place" ON "ResellerMember" ("userId") WHERE status = 'active';
ALTER TABLE "ResellerTerms" ADD CONSTRAINT reseller_terms_known CHECK (percent BETWEEN 0 AND 60 AND "maxPercent" BETWEEN percent AND 60
  AND "lowPercent" BETWEEN 0 AND percent AND "minBusinesses" BETWEEN 0 AND 1000 AND "creditLimit" >= 0
  AND "dueDays" BETWEEN 1 AND 60 AND "blockDays" BETWEEN 1 AND 90 AND "graceDays" BETWEEN 7 AND 180
  AND "trialDays" BETWEEN 0 AND 60 AND jsonb_typeof(steps) = 'array' AND ("agreedAt" IS NULL) = ("agreedById" IS NULL));
ALTER TABLE "ResellerBrand" ADD CONSTRAINT reseller_domain CHECK (domain IS NULL OR (domain = lower(domain) AND "domainToken" IS NOT NULL));
CREATE UNIQUE INDEX "ResellerBrand_domain_proved" ON "ResellerBrand" (domain) WHERE "domainProvedAt" IS NOT NULL;
ALTER TABLE "ResellerEntry" ADD CONSTRAINT reseller_entry_known CHECK (kind IN ('charge','item','unused','refund','payment','correction')
  AND amount <> 0 AND (kind NOT IN ('charge','item') OR (amount < 0 AND "forBusinessId" IS NOT NULL)) AND (kind NOT IN ('unused','refund','payment') OR amount > 0)
  AND (kind <> 'charge' OR num_nonnulls("periodStart","periodEnd") = 2));
ALTER TABLE "ResellerPayment" ADD CONSTRAINT reseller_payment_known CHECK (amount > 0 AND status IN ('reported','confirmed','refused'));
ALTER TABLE "BusinessMove" ADD CONSTRAINT business_move_known CHECK (state IN ('asked','done','refused','withdrawn')
  AND "fromId" IS DISTINCT FROM "toId");
CREATE UNIQUE INDEX "BusinessMove_one_asked" ON "BusinessMove" ("businessId") WHERE state = 'asked';
ALTER TABLE "PartnerThread" ADD CONSTRAINT partner_thread_known CHECK (status IN ('open','closed') AND "lastSide" IN ('us','them')
  AND num_nonnulls("resellerId","forBusinessId") >= 1);
ALTER TABLE "PartnerMessage" ADD CONSTRAINT partner_message_known CHECK (side IN ('us','them') AND length(text) BETWEEN 1 AND 4000);
ALTER TABLE "PartnerFile" ADD CONSTRAINT partner_file_known CHECK (state IN ('quarantine','clean','refused') AND size BETWEEN 1 AND 1000000);
ALTER TABLE "Mailing" ADD CONSTRAINT mailing_known CHECK (state IN ('planned','sending','done','stopped')
  AND target IN ('businesses','resellers','staff') AND kind IN ('service','marketing') AND ("resellerId" IS NULL OR target = 'businesses'));
ALTER TABLE "MailingItem" ADD CONSTRAINT mailing_item_known CHECK (state IN ('waiting','sent','skipped'));
ALTER TABLE "CareJourney" ADD CONSTRAINT care_journey_known CHECK (holdout BETWEEN 0 AND 50);
ALTER TABLE "CareTouch" ADD CONSTRAINT care_touch_known CHECK (
  state IN ('proposed','waiting','held','sent','stopped','skipped','dismissed','called') AND credit BETWEEN 0 AND 1000
  AND (state = 'sent') = ("sentAt" IS NOT NULL));
ALTER TABLE "CareChoice" ADD CONSTRAINT care_choice_known CHECK ("quietFrom" BETWEEN 0 AND 23 AND "quietTo" BETWEEN 0 AND 23);
ALTER TABLE "PlatformBrief" ADD CONSTRAINT brief_known CHECK (kind IN ('adviser','retention'));
ALTER TABLE "Referral" ADD CONSTRAINT referral_known CHECK (state IN ('waiting','earned','refused') AND "businessId" <> "newBusinessId"
  AND (state = 'earned') = (units > 0));
ALTER TABLE "Coupon" ADD CONSTRAINT coupon_known CHECK (percent BETWEEN 1 AND 90 AND "maxUses" BETWEEN 1 AND 100000 AND code = upper(code));
ALTER TABLE "Thanks" ADD CONSTRAINT thanks_known CHECK ("fromId" <> "toId" AND length(text) BETWEEN 1 AND 300);
-- What the owners hear once about their reseller.
ALTER TABLE "BusinessSignal" DROP CONSTRAINT "BusinessSignal_kind_check",
  ADD CONSTRAINT "BusinessSignal_kind_check" CHECK ("kind" IN ('health', 'welcome', 'first_result', 'weekly', 'money.day',
    'provider_unpaid', 'provider_released'));
ALTER TABLE "Subscription" ADD CONSTRAINT subscription_discount CHECK (discount BETWEEN 0 AND 60);
ALTER TABLE "WalletEntry" DROP CONSTRAINT wallet_known;
ALTER TABLE "WalletEntry" ADD CONSTRAINT wallet_known CHECK (units <> 0 AND bucket IN ('included','bought')
  AND kind IN ('included','expired','bought','charge','reversal','dispute','gift','referral')
  AND (kind IN ('charge','expired')) = (units < 0));

INSERT INTO "CareJourney" (code, "needsYes", holdout) VALUES ('welcome', false, 0), ('first_steps', false, 0),
  ('first_result', false, 0), ('weekly', false, 0), ('monthly', false, 0), ('unused_feature', true, 10), ('use_falls', true, 10),
  ('bad_experience', true, 0), ('year_results', false, 0), ('anniversary', false, 0), ('after_leaving', false, 0),
  ('reason_fixed', true, 0);

-- ---------------------------------------------------------------- triggers of the caller
-- The side comes from the role. The other side cannot be spoken for.
CREATE FUNCTION check_partner_row() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE t "PartnerThread"%ROWTYPE;
BEGIN
  IF current_user = 'crm_app' THEN
    NEW."resellerId" := (SELECT "resellerId" FROM "Business" WHERE id = NEW."forBusinessId");
  END IF;
  IF TG_TABLE_NAME = 'PartnerMessage' THEN
    NEW.side := CASE WHEN current_user = 'crm_app' OR (current_user = 'crm_partner' AND NEW."forBusinessId" IS NULL) THEN 'them' ELSE 'us' END;
    SELECT * INTO t FROM "PartnerThread" WHERE id = NEW."threadId";
    IF NOT FOUND OR t."resellerId" IS DISTINCT FROM NEW."resellerId" OR t."forBusinessId" IS DISTINCT FROM NEW."forBusinessId" THEN
      RAISE EXCEPTION 'this message is not for this conversation' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW."fileId" IS NOT NULL AND NOT EXISTS (SELECT FROM "PartnerFile" f WHERE f.id = NEW."fileId"
        AND f."resellerId" IS NOT DISTINCT FROM NEW."resellerId" AND f."forBusinessId" IS NOT DISTINCT FROM NEW."forBusinessId") THEN
      RAISE EXCEPTION 'this file is not for this conversation' USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSIF TG_TABLE_NAME = 'PartnerFile' THEN
    NEW.state := 'quarantine';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER check_partner_row BEFORE INSERT ON "PartnerThread" FOR EACH ROW EXECUTE FUNCTION check_partner_row();
CREATE TRIGGER check_partner_row BEFORE INSERT ON "PartnerMessage" FOR EACH ROW EXECUTE FUNCTION check_partner_row();
CREATE TRIGGER check_partner_row BEFORE INSERT ON "PartnerFile" FOR EACH ROW EXECUTE FUNCTION check_partner_row();
-- The roles inside a reseller hold for plain SQL too, and a proof belongs to the domain that stands there.
CREATE FUNCTION check_partner_role() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF current_user <> 'crm_partner' THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT FROM partner_member() m WHERE m.role = 'owner' OR (m.role = 'finance' AND TG_TABLE_NAME = 'ResellerPayment')) THEN
    RAISE EXCEPTION 'partner_denied: not for this person' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_TABLE_NAME = 'ResellerBrand' THEN
    IF NEW."domainProvedAt" IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.domain IS DISTINCT FROM OLD.domain
      OR NEW."domainToken" IS DISTINCT FROM OLD."domainToken") THEN
      RAISE EXCEPTION 'a new domain has no proof' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER check_partner_role BEFORE INSERT OR UPDATE ON "ResellerBrand" FOR EACH ROW EXECUTE FUNCTION check_partner_role();
CREATE TRIGGER check_partner_role BEFORE INSERT ON "ResellerPayment" FOR EACH ROW EXECUTE FUNCTION check_partner_role();

-- A proposal becomes a message only by a person of ours. The program of a business sends what waits, once.
CREATE FUNCTION check_care() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE j "CareJourney"%ROWTYPE;
BEGIN
  SELECT * INTO j FROM "CareJourney" WHERE code = NEW.journey;
  IF NOT FOUND THEN RAISE EXCEPTION 'unknown journey' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.state IN ('proposed','held') OR (NEW.state = 'waiting' AND current_user = 'crm_app' AND j."isOn" AND NOT j."needsYes"
      AND NEW.credit = 0) THEN RETURN NEW; END IF;
  ELSIF NEW.state = OLD.state AND NEW.text IS NOT DISTINCT FROM OLD.text AND NEW.credit = OLD.credit THEN RETURN NEW;
  -- To stop is always allowed.
  ELSIF OLD.state IN ('proposed','waiting') AND NEW.state = 'stopped' THEN RETURN NEW;
  ELSIF current_user = 'crm_app' THEN
    IF OLD.state = 'waiting' AND NEW.state IN ('sent','skipped') THEN RETURN NEW; END IF;
  ELSIF OLD.state = 'proposed' AND NEW.state IN ('waiting','dismissed','called') AND acting_staff() IS NOT NULL
    AND NEW."decidedById" = acting_staff() THEN RETURN NEW;
  END IF;
  RAISE EXCEPTION 'this message has no yes' USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER check_care BEFORE INSERT OR UPDATE ON "CareTouch" FOR EACH ROW EXECUTE FUNCTION check_care();

-- As before, and two more: a customer of a reseller buys nothing from us, and a coupon lowers the price.
CREATE OR REPLACE FUNCTION check_platform_invoice() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  price "PlanPrice"%ROWTYPE;
  thing "SaleItem"%ROWTYPE;
  sub "Subscription"%ROWTYPE;
  place "Region";
  seller uuid;
  cut integer := 0;
  extra interval := '0';
BEGIN
  IF current_user <> 'crm_app' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status <> NEW.status AND NOT (OLD.status = 'open' AND NEW.status = 'void') THEN
      RAISE EXCEPTION 'only the database settles an invoice' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  SELECT region, "resellerId" INTO place, seller FROM "Business" WHERE id = NEW."businessId";
  SELECT * INTO sub FROM "Subscription" WHERE "businessId" = NEW."businessId";
  IF seller IS NOT NULL THEN
    RAISE EXCEPTION 'this business buys from its reseller' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.status = 'open' AND NEW.kind = 'plan' THEN
    SELECT * INTO price FROM "PlanPrice" WHERE id = NEW."planPriceId" AND "planId" = NEW."planId";
    IF NEW."couponId" IS NOT NULL THEN cut := coupon_percent(NEW."couponId", NEW."planId"); END IF;
    IF sub.status = 'trial' AND sub."endsAt" > now() THEN extra := sub."endsAt" - now(); END IF;
    IF price.region = place AND price.amount - price.amount * cut / 100 = NEW.subtotal AND price.currency = NEW.currency
      AND (price.id = sub."planPriceId" OR price.id = (SELECT x.id FROM "PlanPrice" x
        WHERE x."planId" = price."planId" AND x.region = price.region AND x.period = price.period
          AND x."validFrom" <= clock_timestamp() ORDER BY x."validFrom" DESC, x.id DESC LIMIT 1))
      AND (NEW."planId" = sub."planId"
        OR EXISTS (SELECT FROM "Plan" p WHERE p.id = NEW."planId" AND p."retiredAt" IS NULL))
      AND NEW.credit <= billing_unused()
      AND NEW."periodStart" IN (now()::timestamptz(3), sub."endsAt")
      AND NEW."periodEnd" > NEW."periodStart" AND NEW."periodEnd" <= NEW."periodStart" + extra
        + (CASE price.period WHEN 'month' THEN interval '32 days' ELSE interval '367 days' END)
    THEN RETURN NEW; END IF;
  ELSIF NEW.status = 'open' AND NEW.kind = 'item' THEN
    SELECT * INTO thing FROM "SaleItem" WHERE id = NEW."itemId" AND "retiredAt" IS NULL;
    IF thing.region = place AND thing.amount = NEW.subtotal AND thing.currency = NEW.currency
      AND thing.units = NEW.units AND NEW.credit = 0 AND NEW."couponId" IS NULL
    THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'this is not what the price list says' USING ERRCODE = 'insufficient_privilege';
END $$;

-- ---------------------------------------------------------------- functions
SET ROLE crm_definer;
CREATE FUNCTION care_rule(p_name text, p_default integer) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT (value->>p_name)::integer FROM public."PlatformSetting" WHERE name = 'care.rules'), p_default)
$$;

-- What this coupon takes off, or 0. One use for a business, only for its first plan with us.
CREATE FUNCTION coupon_percent(p_coupon uuid, p_plan uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := public.billing_tenant(); c public."Coupon"%ROWTYPE;
BEGIN
  SELECT * INTO c FROM public."Coupon" WHERE id = p_coupon FOR NO KEY UPDATE;
  IF NOT FOUND OR c."retiredAt" IS NOT NULL OR c."endsAt" <= now()
    OR (cardinality(c."planIds") > 0 AND NOT p_plan = ANY (c."planIds"))
    OR EXISTS (SELECT FROM public."PlatformInvoice" WHERE "businessId" = tenant AND kind = 'plan' AND status = 'paid')
    OR (SELECT count(*) FROM public."PlatformInvoice" WHERE "couponId" = c.id AND status IN ('open','paid')
      AND "businessId" <> tenant) >= c."maxUses"
  THEN RETURN 0; END IF;
  RETURN c.percent;
END $$;
CREATE FUNCTION coupon_of(p_code text, p_plan uuid) RETURNS TABLE (id uuid, percent integer) LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
  SELECT x.id, x.percent FROM (SELECT c.id, public.coupon_percent(c.id, p_plan) AS percent FROM public."Coupon" c
    WHERE c.code = upper(p_code)) x WHERE x.percent > 0
$$;

-- What the plan of now brings us in a month. A reseller pays less than the list says.
CREATE FUNCTION plan_worth() RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT CASE WHEN s.status IN ('active','past_due')
      THEN public.monthly_worth(s."planPriceId") * (100 - coalesce(s.discount, 0)) / 100 ELSE 0 END
    FROM public."Subscription" s WHERE s."businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid), 0)
$$;
CREATE OR REPLACE FUNCTION billing_note(p_kind text, p_before bigint, p_reason text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO public."SubscriptionEvent" ("businessId", kind, "planId", monthly, before, currency, reason)
  SELECT s."businessId", p_kind, s."planId", public.plan_worth(), p_before,
    (SELECT currency FROM public."PlanPrice" WHERE id = s."planPriceId"), p_reason
  FROM public."Subscription" s WHERE s."businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid
$$;
CREATE OR REPLACE FUNCTION use_plan_invoice(p_invoice uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  tenant uuid := public.billing_tenant();
  i public."PlatformInvoice"%ROWTYPE;
  s public."Subscription"%ROWTYPE;
  worth bigint := public.plan_worth();
BEGIN
  SELECT * INTO STRICT i FROM public."PlatformInvoice" WHERE id = p_invoice AND "businessId" = tenant AND status = 'paid';
  SELECT * INTO STRICT s FROM public."Subscription" WHERE "businessId" = tenant FOR UPDATE;
  UPDATE public."Subscription" SET "planId" = i."planId", "planPriceId" = i."planPriceId", status = 'active',
    "startedAt" = CASE WHEN s."planPriceId" IS DISTINCT FROM i."planPriceId" THEN now() ELSE s."startedAt" END,
    "periodStart" = i."periodStart", "endsAt" = i."periodEnd", "nextPriceId" = NULL, "graceUntil" = NULL,
    "pausedUntil" = NULL, discount = NULL, "updatedAt" = now()
  WHERE "businessId" = tenant;
  PERFORM public.billing_note(CASE WHEN worth = 0 THEN 'start' WHEN s."planPriceId" = i."planPriceId" THEN 'renew'
    ELSE 'change' END, worth, NULL);
  PERFORM public.fit_plan();
END $$;
CREATE OR REPLACE FUNCTION billing_settle(p_payment uuid, p_receipt text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  tenant uuid := public.billing_tenant();
  p public."PlatformPayment"%ROWTYPE;
  i public."PlatformInvoice"%ROWTYPE;
  s public."Subscription"%ROWTYPE;
  begins timestamptz;
BEGIN
  SELECT * INTO p FROM public."PlatformPayment" WHERE id = p_payment AND "businessId" = tenant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'no such payment' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF p.status = 'verified' THEN RETURN 'already'; END IF;
  -- The application asks the bank about an online payment. A transfer is seen by a person of ours.
  IF (session_user = 'crm_app' AND (p.method <> 'online' OR p."askedAt" IS NULL)) OR p.status = 'failed' THEN
    RAISE EXCEPTION 'this payment is not for you to settle' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO STRICT i FROM public."PlatformInvoice" WHERE id = p."invoiceId" AND "businessId" = tenant FOR UPDATE;
  UPDATE public."PlatformPayment" SET status = 'verified', "verifiedAt" = clock_timestamp(), receipt = p_receipt,
    version = version + 1, "updatedAt" = now() WHERE id = p.id;
  -- What the credit stood for was given back or used in another way meanwhile: this money is not enough.
  IF i.status = 'open' AND i.credit > 0 AND i.credit > public.billing_unused(i."periodStart") THEN
    UPDATE public."PlatformInvoice" SET status = 'void', version = version + 1, "updatedAt" = now() WHERE id = i.id;
    i.status := 'void';
  END IF;
  IF i.status <> 'open' THEN
    INSERT INTO public."PlatformInvoice" ("businessId", kind, status, key, title, buyer, subtotal, total, currency, "dueAt", "sourceId")
      VALUES (tenant, 'refund', 'due', 'back:' || p.id, i.title, i.buyer, p.amount, p.amount, p.currency, now(), i.id);
    RETURN 'excess';
  END IF;
  SELECT * INTO STRICT s FROM public."Subscription" WHERE "businessId" = tenant;
  begins := i."periodStart";
  IF i.kind = 'plan' THEN
    -- The next period follows the present one. A new plan begins when its money is there.
    begins := CASE WHEN i.key LIKE 'renew:%' AND s."endsAt" IS NOT NULL AND s.status IN ('active','past_due')
      THEN s."endsAt" WHEN i."periodStart" > now() + interval '1 minute' THEN i."periodStart"
      -- The clock of a server is set back a little now and then: a paid plan opens all the same.
      ELSE now() END;
  END IF;
  UPDATE public."PlatformInvoice" SET status = 'paid', "paidAt" = clock_timestamp(), version = version + 1, "updatedAt" = now(),
    number = x.taken, "periodStart" = begins, "periodEnd" = i."periodEnd" + (begins - i."periodStart")
  FROM (SELECT public.take_number() AS taken) x WHERE id = i.id;
  IF i.kind = 'item' THEN
    IF i.units > 0 THEN
      INSERT INTO public."WalletEntry" ("businessId", kind, bucket, units, key, "invoiceId")
        VALUES (tenant, 'bought', 'bought', i.units, 'bought:' || i.id, i.id);
    END IF;
  ELSE
    -- Who pays wants to stay.
    UPDATE public."Subscription" SET "cancelledAt" = NULL, "pauseMonths" = NULL WHERE "businessId" = tenant;
    IF begins <= now() THEN
      IF i.key NOT LIKE 'renew:%' THEN
        UPDATE public."PlatformInvoice" SET "endedAt" = now() WHERE "businessId" = tenant AND kind = 'plan'
          AND status = 'paid' AND "endedAt" IS NULL AND id <> i.id;
      END IF;
      PERFORM public.use_plan_invoice(i.id);
    END IF;
  END IF;
  RETURN 'paid';
END $$;
CREATE OR REPLACE FUNCTION end_plan(p_why text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := public.billing_tenant(); s public."Subscription"%ROWTYPE; worth bigint := public.plan_worth();
BEGIN
  SELECT * INTO STRICT s FROM public."Subscription" WHERE "businessId" = tenant FOR UPDATE;
  UPDATE public."Subscription" SET status = 'ended', "graceUntil" = NULL, "updatedAt" = now(), discount = NULL,
    "pausedUntil" = CASE WHEN p_why = 'pause' THEN greatest(now(), "endsAt") + make_interval(months => s."pauseMonths") END,
    "pauseMonths" = NULL,
    -- Who rests keeps the agreed price. Who leaves and comes back later pays the price of that day.
    "planPriceId" = CASE WHEN p_why = 'pause' THEN s."planPriceId" END
  WHERE "businessId" = tenant;
  UPDATE public."PlatformInvoice" SET status = 'void', version = version + 1, "updatedAt" = now()
    WHERE "businessId" = tenant AND kind = 'plan' AND status = 'open' AND NOT public.payment_waits(id);
  -- The reason is a name of our own list. The words of the owner stay in the log of the business.
  PERFORM public.billing_note(p_why, worth, CASE WHEN p_why = 'cancelled' THEN (SELECT a."after"->>'reason' FROM public."AuditLog" a
    WHERE a."businessId" = tenant AND a.action = 'billing.cancel' ORDER BY a."createdAt" DESC, a.id DESC LIMIT 1) END);
  PERFORM public.fit_plan();
END $$;
-- As before. A customer of a reseller gets the longer days of grace of the contract, because it may be
-- the reseller who did not pay.
CREATE OR REPLACE FUNCTION billing_day() RETURNS text LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := public.billing_tenant(); s public."Subscription"%ROWTYPE; upcoming uuid; grace integer;
BEGIN
  SELECT * INTO s FROM public."Subscription" WHERE "businessId" = tenant FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF s.status = 'ended' THEN
    IF s."pausedUntil" <= now() THEN
      UPDATE public."Subscription" SET "pausedUntil" = NULL, "updatedAt" = now() WHERE "businessId" = tenant;
      RETURN 'pause_over';
    END IF;
    RETURN NULL;
  END IF;
  IF s."endsAt" > now() OR (s."endsAt" IS NULL AND s."cancelledAt" IS NULL) THEN RETURN NULL; END IF;
  SELECT id INTO upcoming FROM public."PlatformInvoice" WHERE "businessId" = tenant AND kind = 'plan' AND status = 'paid'
    AND "endedAt" IS NULL AND "periodStart" >= s."endsAt" ORDER BY "periodStart" LIMIT 1;
  IF upcoming IS NOT NULL THEN
    PERFORM public.use_plan_invoice(upcoming);
    RETURN 'renewed';
  END IF;
  IF s.status = 'trial' THEN PERFORM public.end_plan('trial_end'); RETURN 'trial_end'; END IF;
  IF s."pauseMonths" IS NOT NULL THEN PERFORM public.end_plan('pause'); RETURN 'pause'; END IF;
  IF s."cancelledAt" IS NOT NULL THEN PERFORM public.end_plan('cancelled'); RETURN 'cancelled'; END IF;
  IF s.status = 'active' THEN
    SELECT t."graceDays" INTO grace FROM public."Business" b, public.reseller_terms(b."resellerId") t WHERE b.id = tenant;
    grace := coalesce(grace, public.billing_rule('graceDays', 7));
    UPDATE public."Subscription" SET status = 'past_due', "updatedAt" = now(),
      "graceUntil" = greatest("endsAt" + make_interval(days => grace), now() + interval '1 day') WHERE "businessId" = tenant;
    PERFORM public.billing_note('past_due', public.plan_worth(), NULL);
    RETURN 'past_due';
  END IF;
  IF s."graceUntil" <= now() THEN PERFORM public.end_plan('unpaid'); RETURN 'unpaid'; END IF;
  RETURN NULL;
END $$;

-- ---------- the account of a reseller
CREATE FUNCTION reseller_terms(p_reseller uuid) RETURNS SETOF public."ResellerTerms" LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
  SELECT * FROM public."ResellerTerms" WHERE "resellerId" = p_reseller AND "agreedAt" IS NOT NULL ORDER BY "agreedAt" DESC, id DESC LIMIT 1
$$;
CREATE FUNCTION reseller_balance(p_reseller uuid) RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(sum(amount), 0)::bigint FROM public."ResellerEntry" WHERE "resellerId" = p_reseller
$$;
-- The businesses of a reseller that pay for a plan now, without the one that is being sold to.
CREATE FUNCTION reseller_paying(p_reseller uuid, p_except uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
  SELECT count(*)::integer FROM public."Business" b JOIN public."Subscription" s ON s."businessId" = b.id
  WHERE b."resellerId" = p_reseller AND b.status <> 'closed' AND b.id IS DISTINCT FROM p_except
    AND s.status IN ('active','past_due') AND public.monthly_worth(s."planPriceId") > 0
$$;
-- The same without those whose first sale can still be given back: a sale of today earns no higher discount
-- for the others, because its refund would leave the discount behind.
CREATE FUNCTION reseller_settled(p_reseller uuid, p_except uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
  SELECT count(*)::integer FROM public."Business" b JOIN public."Subscription" s ON s."businessId" = b.id
  WHERE b."resellerId" = p_reseller AND b.status <> 'closed' AND b.id IS DISTINCT FROM p_except
    AND s.status IN ('active','past_due') AND public.monthly_worth(s."planPriceId") > 0
    AND coalesce((SELECT min(e."createdAt") FROM public."ResellerEntry" e WHERE e."resellerId" = p_reseller
      AND e."forBusinessId" = b.id AND e.kind = 'charge') <= now() - make_interval(days => public.billing_rule('refundDays', 7)), true)
$$;
CREATE FUNCTION reseller_percent(p_reseller uuid, p_paying integer) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN p_paying < t."minBusinesses" AND t."minFrom" <= now() THEN t."lowPercent"
    ELSE least(t."maxPercent", greatest(t.percent, (SELECT max((x->>'percent')::integer) FROM jsonb_array_elements(t.steps) x
      WHERE (x->>'from')::integer <= p_paying))) END
  FROM public.reseller_terms(p_reseller) t
$$;

-- Sells a time of a plan to the business of the context and writes it on the account of its reseller.
-- p_kind: new, renew. Returns done, or why not: terms, status, blocked, price, period, later, ahead, limit.
CREATE FUNCTION reseller_sell(p_price uuid, p_end timestamptz, p_kind text, p_key text, p_actor text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  tenant uuid := public.billing_tenant();
  b record;
  r public."Reseller"%ROWTYPE;
  t public."ResellerTerms"%ROWTYPE;
  price public."PlanPrice"%ROWTYPE;
  s public."Subscription"%ROWTYPE;
  old public."ResellerEntry"%ROWTYPE;
  worth bigint := public.plan_worth();
  begins timestamptz := now();
  extra interval := '0';
  back bigint := 0;
  percent integer;
  amount bigint;
BEGIN
  SELECT id, region, status, "resellerId" INTO STRICT b FROM public."Business" WHERE id = tenant;
  SELECT * INTO r FROM public."Reseller" WHERE id = b."resellerId" FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN 'status'; END IF;
  IF EXISTS (SELECT FROM public."ResellerEntry" WHERE "resellerId" = r.id AND key = p_key) THEN RETURN 'done'; END IF;
  SELECT * INTO t FROM public.reseller_terms(r.id);
  IF NOT FOUND THEN RETURN 'terms'; END IF;
  IF b.status <> 'active' OR NOT (r.status = 'active' OR (r.status = 'stopped' AND p_kind = 'renew')) THEN RETURN 'status'; END IF;
  IF r.stage IN ('blocked','released') THEN RETURN 'blocked'; END IF;
  SELECT * INTO STRICT s FROM public."Subscription" WHERE "businessId" = tenant FOR UPDATE;
  SELECT * INTO price FROM public."PlanPrice" x WHERE x.id = p_price AND x.region = b.region AND x.currency = t.currency AND x.amount > 0
    AND (x.id = s."planPriceId" OR (x.id = (SELECT y.id FROM public."PlanPrice" y WHERE y."planId" = x."planId" AND y.region = x.region
        AND y.period = x.period AND y."validFrom" <= clock_timestamp() ORDER BY y."validFrom" DESC, y.id DESC LIMIT 1)
      AND EXISTS (SELECT FROM public."Plan" p WHERE p.id = x."planId" AND (p."retiredAt" IS NULL OR p.id = s."planId"))));
  IF NOT FOUND THEN RETURN 'price'; END IF;
  IF p_kind = 'renew' THEN
    IF s.status NOT IN ('active','past_due') OR s."endsAt" > now() OR s."cancelledAt" IS NOT NULL THEN RETURN 'period'; END IF;
    begins := s."endsAt";
  ELSIF s.status = 'trial' AND s."endsAt" > now() THEN extra := s."endsAt" - now();
  ELSIF s.status IN ('active','past_due') AND s."planPriceId" IS NOT NULL THEN
    IF s."endsAt" > now() THEN
      SELECT * INTO old FROM public."ResellerEntry" e WHERE e."resellerId" = r.id AND e."forBusinessId" = tenant AND e.kind = 'charge'
        AND e."periodEnd" = s."endsAt" AND NOT EXISTS (SELECT FROM public."ResellerEntry" x WHERE x."resellerId" = r.id
          AND x.key IN ('unused:' || e.id, 'refund:' || e.id)) ORDER BY e.id DESC LIMIT 1;
      -- The time that runs was paid to somebody else. It stays, and this reseller begins after it.
      IF NOT FOUND THEN RETURN 'ahead'; END IF;
      IF public.monthly_worth(price.id) <= public.monthly_worth(s."planPriceId") THEN RETURN 'later'; END IF;
      back := floor(-old.amount::numeric * extract(epoch FROM old."periodEnd" - greatest(now(), old."periodStart"))
        / extract(epoch FROM old."periodEnd" - old."periodStart"));
    ELSE begins := s."endsAt"; END IF;
  END IF;
  IF p_end <= begins OR p_end > begins + extra + (CASE price.period WHEN 'month' THEN interval '32 days' ELSE interval '367 days' END)
    THEN RETURN 'period'; END IF;
  percent := public.reseller_percent(r.id, public.reseller_settled(r.id, tenant) + 1);
  amount := price.amount - price.amount * percent / 100;
  IF public.reseller_balance(r.id) + back - amount < -t."creditLimit" THEN RETURN 'limit'; END IF;
  IF back > 0 THEN
    INSERT INTO public."ResellerEntry" ("resellerId", "forBusinessId", kind, amount, currency, key, detail, "actorId")
      VALUES (r.id, tenant, 'unused', back, old.currency, 'unused:' || old.id, jsonb_build_object('of', old.id), p_actor);
  END IF;
  INSERT INTO public."ResellerEntry" ("resellerId", "forBusinessId", kind, amount, currency, key, detail, "periodStart", "periodEnd", "actorId")
    VALUES (r.id, tenant, 'charge', -amount, price.currency, p_key, jsonb_build_object('list', price.amount, 'percent', percent,
      'priceId', price.id, 'planId', price."planId", 'way', p_kind), begins, p_end, p_actor);
  UPDATE public."Subscription" SET "planId" = price."planId", "planPriceId" = price.id, status = 'active', discount = percent,
    "startedAt" = CASE WHEN s."planPriceId" IS DISTINCT FROM price.id THEN now() ELSE s."startedAt" END, "periodStart" = begins,
    "endsAt" = p_end, "nextPriceId" = NULL, "graceUntil" = NULL, "pausedUntil" = NULL, "pauseMonths" = NULL, "cancelledAt" = NULL,
    "updatedAt" = now() WHERE "businessId" = tenant;
  PERFORM public.billing_note(CASE WHEN worth = 0 THEN 'start' WHEN s."planPriceId" = price.id THEN 'renew' ELSE 'change' END, worth, NULL);
  PERFORM public.fit_plan();
  RETURN 'done';
END $$;
-- For the worker, in the context of one business.
CREATE FUNCTION reseller_renew(p_price uuid, p_end timestamptz) RETURNS text LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := public.billing_tenant(); ends timestamptz;
BEGIN
  SELECT "endsAt" INTO ends FROM public."Subscription" WHERE "businessId" = tenant;
  RETURN public.reseller_sell(p_price, p_end, 'renew', 'renew:' || tenant || ':' || extract(epoch FROM ends), 'worker');
END $$;

-- ---------- what a person of a reseller may do
-- Looks who is there and sets the business of the transaction. Nobody gets further with another one.
CREATE FUNCTION partner_works(p_business uuid, p_roles text[]) RETURNS text LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE me record;
BEGIN
  SELECT * INTO me FROM public.partner_member();
  IF me."memberId" IS NULL OR NOT me.role = ANY (p_roles) THEN
    RAISE EXCEPTION 'partner_denied: not for this person' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_business IS NOT NULL THEN
    IF NOT public.partner_has(p_business) THEN
      RAISE EXCEPTION 'partner_denied: no such business' USING ERRCODE = 'insufficient_privilege';
    END IF;
    PERFORM set_config('app.tenant_id', p_business::text, true);
    PERFORM public.billing_tenant();
    -- It may have moved while we waited for the lock.
    IF NOT public.partner_has(p_business) THEN
      RAISE EXCEPTION 'partner_denied: no such business' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN me."userId"::text;
END $$;
CREATE FUNCTION partner_note(p_action text, p_target uuid, p_after jsonb) RETURNS void LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO public."PlatformAuditLog" ("actorType", "actorId", action, "targetType", "targetId", after)
    SELECT 'user', m."userId"::text, p_action, 'Reseller', m."resellerId"::text, p_after || jsonb_build_object('target', p_target)
    FROM public.partner_member() m;
  INSERT INTO public."AuditLog" ("businessId", "actorType", "actorId", action, "targetType", "targetId", after)
    SELECT p_target, 'support', 'reseller', p_action, 'Subscription', p_target::text, p_after
    WHERE p_target IS NOT NULL AND EXISTS (SELECT FROM public."Business" WHERE id = p_target)
$$;
-- For what the panel changes itself. The person and the reseller come from the session.
CREATE FUNCTION partner_log(p_action text, p_after jsonb) RETURNS void LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$ SELECT public.partner_note(p_action, NULL, p_after) $$;
CREATE FUNCTION partner_sell(p_business uuid, p_price uuid, p_end timestamptz, p_key text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE me text := public.partner_works(p_business, ARRAY['owner','sales']); what text;
BEGIN
  what := public.reseller_sell(p_price, p_end, 'new', 'new:' || p_key, me);
  IF what = 'done' THEN PERFORM public.partner_note('partner.sell', p_business, jsonb_build_object('priceId', p_price, 'endsAt', p_end)); END IF;
  RETURN what;
END $$;
-- Bought credits for a business, or work of ours, at the discount of the reseller.
CREATE FUNCTION partner_item(p_business uuid, p_item uuid, p_key text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE me text := public.partner_works(p_business, ARRAY['owner','sales']); r public."Reseller"%ROWTYPE;
  t public."ResellerTerms"%ROWTYPE; i public."SaleItem"%ROWTYPE; percent integer; amount bigint;
BEGIN
  SELECT * INTO r FROM public."Reseller" WHERE id = public.partner_here() FOR NO KEY UPDATE;
  IF EXISTS (SELECT FROM public."ResellerEntry" WHERE "resellerId" = r.id AND key = 'item:' || p_key) THEN RETURN 'done'; END IF;
  SELECT * INTO t FROM public.reseller_terms(r.id);
  IF NOT FOUND THEN RETURN 'terms'; END IF;
  IF r.status <> 'active' OR NOT EXISTS (SELECT FROM public."Business" WHERE id = p_business AND status = 'active') THEN RETURN 'status'; END IF;
  IF r.stage IN ('blocked','released') THEN RETURN 'blocked'; END IF;
  SELECT x.* INTO i FROM public."SaleItem" x JOIN public."Business" b ON b.id = p_business AND b.region = x.region
    WHERE x.id = p_item AND x."retiredAt" IS NULL AND x.currency = t.currency AND x.amount > 0;
  IF NOT FOUND THEN RETURN 'price'; END IF;
  percent := public.reseller_percent(r.id, public.reseller_settled(r.id, NULL));
  amount := i.amount - i.amount * percent / 100;
  IF public.reseller_balance(r.id) - amount < -t."creditLimit" THEN RETURN 'limit'; END IF;
  INSERT INTO public."ResellerEntry" ("resellerId", "forBusinessId", kind, amount, currency, key, detail, "actorId")
    VALUES (r.id, p_business, 'item', -amount, i.currency, 'item:' || p_key,
      jsonb_build_object('list', i.amount, 'percent', percent, 'itemId', i.id, 'units', i.units), me);
  IF i.units > 0 THEN
    INSERT INTO public."WalletEntry" ("businessId", kind, bucket, units, key)
      VALUES (p_business, 'bought', 'bought', i.units, 'reseller:' || r.id || ':' || p_key);
  END IF;
  PERFORM public.partner_note('partner.item', p_business, jsonb_build_object('itemId', i.id));
  RETURN 'done';
END $$;
-- The plan of the next time, or none. p_stop: it ends with the paid time.
CREATE FUNCTION partner_next(p_business uuid, p_price uuid, p_stop boolean) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE me text := public.partner_works(p_business, ARRAY['owner','sales']); done integer;
BEGIN
  UPDATE public."Subscription" s SET "nextPriceId" = p_price, "cancelledAt" = CASE WHEN p_stop THEN now() END, "updatedAt" = now()
    WHERE s."businessId" = p_business AND s.status IN ('active','past_due','trial') AND s."endsAt" IS NOT NULL
      AND (p_price IS NULL OR (NOT p_stop AND EXISTS (SELECT FROM public."PlanPrice" x JOIN public."Plan" p ON p.id = x."planId"
        JOIN public."Business" b ON b.id = p_business AND b.region = x.region WHERE x.id = p_price AND x.amount > 0 AND p."retiredAt" IS NULL)));
  GET DIAGNOSTICS done = ROW_COUNT;
  IF done = 1 THEN PERFORM public.partner_note('partner.next', p_business, jsonb_build_object('priceId', p_price, 'stop', p_stop)); END IF;
  RETURN done = 1;
END $$;
-- The whole price goes back within the days that we promise, once a year for a business. The plan ends.
CREATE FUNCTION partner_refund(p_business uuid) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE me text := public.partner_works(p_business, ARRAY['owner','finance']); e public."ResellerEntry"%ROWTYPE; rid uuid := public.partner_here();
BEGIN
  PERFORM 1 FROM public."Reseller" WHERE id = rid FOR NO KEY UPDATE;
  SELECT x.* INTO e FROM public."ResellerEntry" x JOIN public."Subscription" s ON s."businessId" = p_business AND s."endsAt" = x."periodEnd"
    WHERE x."resellerId" = rid AND x."forBusinessId" = p_business AND x.kind = 'charge' AND x."periodEnd" > now()
      AND x."createdAt" > now() - make_interval(days => public.billing_rule('refundDays', 7))
    ORDER BY x.id DESC LIMIT 1;
  IF NOT FOUND OR EXISTS (SELECT FROM public."ResellerEntry" x WHERE x."forBusinessId" = p_business AND x.kind = 'refund'
    AND x."createdAt" > now() - interval '365 days') THEN RETURN NULL; END IF;
  INSERT INTO public."ResellerEntry" ("resellerId", "forBusinessId", kind, amount, currency, key, detail, "actorId")
    VALUES (rid, p_business, 'refund', -e.amount, e.currency, 'refund:' || e.id, jsonb_build_object('of', e.id), me);
  PERFORM public.end_plan('refund');
  PERFORM public.partner_note('partner.refund', p_business, jsonb_build_object('amount', (-e.amount)::text));
  RETURN -e.amount;
END $$;
CREATE FUNCTION partner_trial(p_business uuid, p_plan uuid) RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE me text := public.partner_works(p_business, ARRAY['owner','sales']); days integer; ends timestamptz;
BEGIN
  SELECT t."trialDays" INTO days FROM public."Reseller" r, public.reseller_terms(r.id) t
    WHERE r.id = public.partner_here() AND r.status = 'active' AND r.stage IN ('good','late');
  IF coalesce(days, 0) = 0 THEN RETURN NULL; END IF;
  UPDATE public."Subscription" SET "planId" = p_plan, "planPriceId" = NULL, status = 'trial', "trialUsedAt" = now(), "startedAt" = now(),
    "periodStart" = now(), "endsAt" = now() + make_interval(days => days), "cancelledAt" = NULL, "pausedUntil" = NULL, "updatedAt" = now()
  WHERE "businessId" = p_business AND "trialUsedAt" IS NULL AND "planPriceId" IS NULL
    AND EXISTS (SELECT FROM public."Plan" p WHERE p.id = p_plan AND p."retiredAt" IS NULL AND NOT p."isDefault")
    AND NOT EXISTS (SELECT FROM public."ResellerEntry" WHERE "forBusinessId" = p_business AND kind = 'charge')
  RETURNING "endsAt" INTO ends;
  IF ends IS NOT NULL THEN
    PERFORM public.billing_note('trial', 0, NULL);
    PERFORM public.fit_plan();
    PERFORM public.partner_note('partner.trial', p_business, jsonb_build_object('planId', p_plan));
  END IF;
  RETURN ends;
END $$;
CREATE FUNCTION partner_create_business(p_id uuid, p_phone text, p_owner text, p_name text, p_industry text, p_branch text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE me text := public.partner_works(NULL, ARRAY['owner','sales']); r public."Reseller"%ROWTYPE; person uuid;
BEGIN
  SELECT * INTO STRICT r FROM public."Reseller" WHERE id = public.partner_here() FOR NO KEY UPDATE;
  IF r.status <> 'active' OR r.stage IN ('blocked','released') OR NOT EXISTS (SELECT FROM public.reseller_terms(r.id)) THEN RETURN NULL; END IF;
  -- Against a mistake or a stolen session.
  IF (SELECT count(*) FROM public."Business" WHERE "resellerId" = r.id AND "createdAt" > now() - interval '1 day') >= 50 THEN RETURN NULL; END IF;
  SELECT x."userId" INTO person FROM public.sign_in_user(p_phone) x;
  UPDATE public."User" SET name = p_owner, "updatedAt" = clock_timestamp() WHERE id = person AND name IS NULL;
  PERFORM set_config('app.tenant_id', p_id::text, true);
  PERFORM public.add_business(person, p_name, r.region, p_industry, p_branch, 'support', 'reseller');
  UPDATE public."Business" SET "resellerId" = r.id WHERE id = p_id;
  PERFORM public.partner_note('partner.create_business', p_id, jsonb_build_object('name', p_name));
  RETURN p_id;
END $$;
-- Account and use. Nothing that the business keeps about its customers.
CREATE FUNCTION partner_businesses(p_id uuid, p_search text, p_before uuid, p_limit integer) RETURNS TABLE (id uuid, name text,
  industry text, status text, "createdAt" timestamptz, "planFa" text, "planEn" text, "planPriceId" uuid, "nextPriceId" uuid, subscription text,
  "endsAt" timestamptz, "cancelledAt" timestamptz, "graceUntil" timestamptz, "trialUsedAt" timestamptz, discount integer, members integer,
  "lastSeenAt" timestamptz, health jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT b.id, b.name, b.industry, b.status::text, b."createdAt", p."nameFa", p."nameEn", s."planPriceId", s."nextPriceId", s.status::text, s."endsAt",
    s."cancelledAt", s."graceUntil", s."trialUsedAt", s.discount,
    (SELECT count(*)::int FROM public."Membership" m WHERE m."businessId" = b.id AND m.status = 'active'),
    (SELECT max(x."lastSeenAt") FROM public."Session" x WHERE x."currentBusinessId" = b.id),
    (SELECT jsonb_build_object('colour', g.data->'colour', 'reasons', g.data->'reasons', 'activeDays', g.data->'activeDays')
      FROM public."BusinessSignal" g WHERE g."businessId" = b.id AND g.kind = 'health' ORDER BY g.day DESC LIMIT 1)
  FROM public."Business" b LEFT JOIN public."Subscription" s ON s."businessId" = b.id LEFT JOIN public."Plan" p ON p.id = s."planId"
  WHERE b."resellerId" = public.partner_here() AND (p_id IS NULL OR b.id = p_id) AND (p_before IS NULL OR b.id < p_before)
    AND (coalesce(p_search, '') = '' OR strpos(lower(b.name), lower(p_search)) > 0)
  ORDER BY b.id DESC LIMIT least(greatest(p_limit, 1), 200)
$$;
CREATE FUNCTION partner_account() RETURNS TABLE (balance bigint, paying integer, percent integer, businesses integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT public.reseller_balance(r.id), n.paying, public.reseller_percent(r.id, n.paying + 1),
    (SELECT count(*)::int FROM public."Business" WHERE "resellerId" = r.id AND status <> 'closed')
  FROM (SELECT public.partner_here() AS id) r, LATERAL (SELECT public.reseller_paying(r.id, NULL) AS paying) n WHERE r.id IS NOT NULL
$$;
CREATE FUNCTION partner_agree(p_terms uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE me text := public.partner_works(NULL, ARRAY['owner']); rid uuid := public.partner_here(); done integer;
BEGIN
  PERFORM 1 FROM public."Reseller" WHERE id = rid FOR NO KEY UPDATE;
  UPDATE public."ResellerTerms" SET "agreedAt" = clock_timestamp(), "agreedById" = me::uuid WHERE id = p_terms AND "resellerId" = rid
    AND "agreedAt" IS NULL AND id = (SELECT max(x.id::text)::uuid FROM public."ResellerTerms" x WHERE x."resellerId" = rid);
  GET DIAGNOSTICS done = ROW_COUNT;
  IF done = 1 THEN PERFORM public.partner_note('partner.agree', NULL, jsonb_build_object('terms', p_terms)); END IF;
  RETURN done = 1;
END $$;
-- Adds a person or changes one. Returns why not: denied, elsewhere, last_owner.
CREATE FUNCTION partner_staff(p_member uuid, p_phone text, p_name text, p_role text, p_status text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE me text := public.partner_works(NULL, ARRAY['owner']); rid uuid := public.partner_here(); person uuid; target uuid := p_member;
BEGIN
  PERFORM 1 FROM public."Reseller" WHERE id = rid AND (status = 'active' OR (status = 'stopped' AND p_status = 'inactive')) FOR NO KEY UPDATE;
  -- Somebody who only asked to be a reseller takes nobody's place.
  IF NOT FOUND THEN RETURN 'denied'; END IF;
  IF target IS NULL THEN
    SELECT x."userId" INTO person FROM public.sign_in_user(p_phone) x;
  ELSE
    SELECT "userId" INTO person FROM public."ResellerMember" WHERE id = target AND "resellerId" = rid;
    IF NOT FOUND THEN RETURN 'denied'; END IF;
  END IF;
  IF p_status = 'active' AND EXISTS (SELECT FROM public."ResellerMember" WHERE "userId" = person AND status = 'active' AND "resellerId" <> rid)
    THEN RETURN 'elsewhere'; END IF;
  INSERT INTO public."ResellerMember" ("resellerId", "userId", role, status, name) VALUES (rid, person, p_role, p_status, p_name)
    ON CONFLICT ("resellerId", "userId") DO UPDATE SET role = p_role, status = p_status, name = p_name, "updatedAt" = now()
    RETURNING id INTO target;
  IF NOT EXISTS (SELECT FROM public."ResellerMember" WHERE "resellerId" = rid AND role = 'owner' AND status = 'active') THEN
    RAISE EXCEPTION 'partner_last_owner: one owner stays' USING ERRCODE = 'CRM03';
  END IF;
  IF p_status = 'inactive' THEN
    UPDATE public."PartnerSession" SET "endedAt" = clock_timestamp() WHERE "memberId" = target AND "endedAt" IS NULL;
  END IF;
  PERFORM public.partner_note('partner.staff', NULL, jsonb_build_object('member', target, 'role', p_role, 'status', p_status));
  RETURN 'done';
END $$;
CREATE FUNCTION partner_seen() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE public."PartnerSession" SET "lastSeenAt" = clock_timestamp()
  WHERE "tokenHash" = nullif(current_setting('app.partner_token', true), '') AND "endedAt" IS NULL
    AND "lastSeenAt" BETWEEN clock_timestamp() - interval '30 minutes' AND clock_timestamp() - interval '1 minute'
$$;
CREATE FUNCTION partner_leave() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE public."PartnerSession" SET "endedAt" = clock_timestamp()
  WHERE "tokenHash" = nullif(current_setting('app.partner_token', true), '') AND "endedAt" IS NULL
$$;

-- ---------- for the application
-- Opens the way into /partner for a session that showed a passkey or an authenticator in the last minutes.
CREATE FUNCTION open_partner(p_session uuid, p_hash text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE member uuid;
BEGIN
  SELECT m.id INTO member FROM public."Session" s JOIN public."User" u ON u.id = s."userId" AND u.status = 'active'
    JOIN public."ResellerMember" m ON m."userId" = s."userId" AND m.status = 'active'
    JOIN public."Reseller" r ON r.id = m."resellerId" AND r.status <> 'refused'
  WHERE s.id = p_session AND s."endedAt" IS NULL AND s."expiresAt" > clock_timestamp()
    AND s."provedWith" IN ('passkey','authenticator') AND s."provedAt" > clock_timestamp() - interval '10 minutes';
  IF member IS NULL THEN RETURN false; END IF;
  DELETE FROM public."PartnerSession" WHERE "expiresAt" < clock_timestamp() - interval '30 days';
  UPDATE public."PartnerSession" SET "endedAt" = clock_timestamp() WHERE "sessionId" = p_session AND "endedAt" IS NULL;
  INSERT INTO public."PartnerSession" ("memberId", "sessionId", "tokenHash", "expiresAt")
    VALUES (member, p_session, p_hash, clock_timestamp() + interval '8 hours');
  INSERT INTO public."PlatformAuditLog" ("actorType", "actorId", action, "targetType", "targetId")
    SELECT 'user', "userId"::text, 'partner.sign_in', 'Reseller', "resellerId"::text FROM public."ResellerMember" WHERE id = member;
  RETURN true;
END $$;
-- A no gives its people free: they may apply again or work for another reseller.
CREATE FUNCTION free_people() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  UPDATE public."ResellerMember" SET status = 'inactive', "updatedAt" = now() WHERE "resellerId" = NEW.id AND status = 'active';
  RETURN NULL;
END $$;
-- What this person is for a reseller, if anything. For the link in the menu and the page of the application.
CREATE FUNCTION partnership_of(p_user uuid) RETURNS TABLE (status text, name text) LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.status, r.name FROM public."ResellerMember" m JOIN public."Reseller" r ON r.id = m."resellerId"
  WHERE m."userId" = p_user AND p_user = nullif(current_setting('app.user_id', true), '')::uuid AND m.status = 'active'
  ORDER BY m.id DESC LIMIT 1
$$;
CREATE FUNCTION apply_reseller(p_name text, p_person text, p_region public."Region", p_note text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE person uuid := nullif(current_setting('app.user_id', true), '')::uuid; made uuid; number text;
BEGIN
  SELECT phone INTO number FROM public."User" WHERE id = person AND status = 'active';
  IF NOT FOUND OR (SELECT count(*) FROM public."ResellerMember" WHERE "userId" = person AND "createdAt" > now() - interval '90 days') >= 3
    OR EXISTS (SELECT FROM public."ResellerMember" WHERE "userId" = person AND status = 'active') THEN RETURN NULL; END IF;
  INSERT INTO public."Reseller" (name, region, "contactName", "contactPhone", note) VALUES (p_name, p_region, p_person, number, p_note)
    RETURNING id INTO made;
  INSERT INTO public."ResellerMember" ("resellerId", "userId", role, name) VALUES (made, person, 'owner', p_person);
  INSERT INTO public."PlatformAuditLog" ("actorType", "actorId", action, "targetType", "targetId")
    VALUES ('user', person::text, 'reseller.apply', 'Reseller', made::text);
  RETURN made;
END $$;
-- May this business come to us without asking? When its reseller did not pay for long or is gone, and also
-- when the reseller did not renew this one plan: nobody is held by the credit limit of somebody else.
CREATE FUNCTION may_leave(p_business uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM public."Business" b JOIN public."Reseller" r ON r.id = b."resellerId"
    WHERE b.id = p_business AND (r.stage = 'released' OR r.status = 'ended' OR EXISTS (
      SELECT FROM public."Subscription" s JOIN public."BusinessSignal" g ON g."businessId" = s."businessId"
        AND g.kind = 'provider_unpaid' AND g.day = (s."endsAt" AT TIME ZONE 'UTC')::date
      WHERE s."businessId" = b.id AND s.status IN ('past_due','ended') AND s."endsAt" <= now())
      -- What this reseller sold is over, whoever ended it. A trial that is over stays with the reseller.
      OR (EXISTS (SELECT FROM public."Subscription" s WHERE s."businessId" = b.id AND s.status = 'ended')
        AND EXISTS (SELECT FROM public."ResellerEntry" e WHERE e."resellerId" = r.id AND e."forBusinessId" = b.id AND e.kind = 'charge'))))
$$;
-- The face that a visitor sees. Only what everybody may know.
CREATE FUNCTION brand_of(p_host text) RETURNS TABLE ("resellerId" uuid, name text, colour text, "logoId" uuid, "senderLine" text,
  "supportPhone" text, "supportEmail" text, "chatLine" text, domain text, "careOff" text[], stage text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.id, coalesce(b.name, r.name), b.colour, b."logoId", b."senderLine", b."supportPhone", b."supportEmail", b."chatLine",
    CASE WHEN b."domainProvedAt" IS NOT NULL THEN b.domain END, coalesce(b."careOff", '{}'),
    -- After the end of the contract its customers are free to come to us, as after a long time without payment.
    CASE WHEN r.status = 'ended' OR (p_host IS NULL AND public.may_leave(nullif(current_setting('app.tenant_id', true), '')::uuid))
      THEN 'released' ELSE r.stage END
  FROM public."Reseller" r LEFT JOIN public."ResellerBrand" b ON b."resellerId" = r.id
  WHERE CASE WHEN p_host IS NOT NULL THEN b.domain = lower(p_host) AND b."domainProvedAt" IS NOT NULL AND r.status IN ('active','stopped')
    ELSE r.id = (SELECT x."resellerId" FROM public."Business" x WHERE x.id = nullif(current_setting('app.tenant_id', true), '')::uuid) END
$$;
CREATE FUNCTION partner_domains() RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT b.domain FROM public."ResellerBrand" b JOIN public."Reseller" r ON r.id = b."resellerId" AND r.status IN ('active','stopped')
  WHERE b."domainProvedAt" IS NOT NULL
$$;

-- ---------- moving
CREATE FUNCTION move_business(p_to uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := public.billing_tenant();
BEGIN
  UPDATE public."Business" SET "resellerId" = p_to, "updatedAt" = now() WHERE id = tenant;
  -- The paid time stays as it is. What was planned with the old side does not bind the new one.
  UPDATE public."Subscription" SET "nextPriceId" = NULL, "updatedAt" = now() WHERE "businessId" = tenant;
  UPDATE public."PlatformInvoice" SET status = 'void', version = version + 1, "updatedAt" = now()
    WHERE "businessId" = tenant AND status = 'open' AND NOT public.payment_waits(id);
  UPDATE public."PartnerThread" SET status = 'closed', "updatedAt" = now() WHERE "forBusinessId" = tenant AND status = 'open';
  UPDATE public."CareTouch" SET state = 'stopped', reason = 'moved' WHERE "businessId" = tenant AND state IN ('proposed','waiting');
END $$;
-- The owner answers. Nobody else can: the membership is read here.
CREATE FUNCTION decide_move(p_move uuid, p_user uuid, p_yes boolean) RETURNS text LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := public.billing_tenant(); m public."BusinessMove"%ROWTYPE;
BEGIN
  SELECT * INTO m FROM public."BusinessMove" WHERE id = p_move AND "businessId" = tenant AND state = 'asked' AND "expiresAt" > now() FOR UPDATE;
  IF NOT FOUND THEN RETURN 'over'; END IF;
  IF NOT EXISTS (SELECT FROM public."Membership" WHERE "businessId" = tenant AND "userId" = p_user AND role = 'owner' AND status = 'active')
    THEN RETURN 'denied'; END IF;
  IF p_yes THEN
    IF m."fromId" IS DISTINCT FROM (SELECT "resellerId" FROM public."Business" WHERE id = tenant)
      OR (m."toId" IS NOT NULL AND NOT EXISTS (SELECT FROM public."Reseller" r JOIN public."Business" b ON b.id = tenant AND b.region = r.region
        WHERE r.id = m."toId" AND r.status = 'active' AND r.stage IN ('good','late'))) THEN RETURN 'over'; END IF;
    PERFORM public.move_business(m."toId");
  END IF;
  UPDATE public."BusinessMove" SET state = CASE WHEN p_yes THEN 'done' ELSE 'refused' END, "decidedById" = p_user::text, "decidedAt" = now()
    WHERE id = m.id;
  RETURN 'done';
END $$;
-- When the reseller has not paid for long, or is gone, the owner needs nobody's yes to come to us.
CREATE FUNCTION leave_reseller(p_user uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := public.billing_tenant(); old uuid;
BEGIN
  SELECT r.id INTO old FROM public."Business" b JOIN public."Reseller" r ON r.id = b."resellerId"
    WHERE b.id = tenant AND public.may_leave(tenant);
  IF old IS NULL OR NOT EXISTS (SELECT FROM public."Membership" WHERE "businessId" = tenant AND "userId" = p_user AND role = 'owner'
    AND status = 'active') THEN RETURN false; END IF;
  UPDATE public."BusinessMove" SET state = 'withdrawn', "decidedAt" = now() WHERE "businessId" = tenant AND state = 'asked';
  PERFORM public.move_business(NULL);
  INSERT INTO public."BusinessMove" ("businessId", "fromId", "toId", reason, state, "askedByType", "askedById", "expiresAt", "decidedById", "decidedAt")
    VALUES (tenant, old, NULL, 'released', 'done', 'user', p_user::text, now(), p_user::text, now());
  RETURN true;
END $$;

-- The name of a reseller, for a business that was with it or is asked to go there.
CREATE FUNCTION move_name(p_reseller uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(b.name, r.name) FROM public."Reseller" r LEFT JOIN public."ResellerBrand" b ON b."resellerId" = r.id
  WHERE r.id = p_reseller AND EXISTS (SELECT FROM public."BusinessMove" m WHERE p_reseller IN (m."fromId", m."toId")
    AND m."businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
$$;

-- ---------- referrals
CREATE FUNCTION claim_referral(p_code text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := public.billing_tenant(); giver uuid; own boolean;
BEGIN
  SELECT c."businessId" INTO giver FROM public."ReferralCode" c JOIN public."Business" b ON b.id = c."businessId"
    WHERE c.code = upper(p_code) AND b.status = 'active' AND b."resellerId" IS NULL;
  IF giver IS NULL OR giver = tenant OR NOT EXISTS (SELECT FROM public."Business" WHERE id = tenant AND "resellerId" IS NULL
      AND "createdAt" > now() - interval '14 days')
    OR EXISTS (SELECT FROM public."PlatformInvoice" WHERE "businessId" = tenant AND status = 'paid')
    OR EXISTS (SELECT FROM public."Referral" WHERE "newBusinessId" = tenant OR ("businessId" = tenant AND "newBusinessId" = giver))
  THEN RETURN 'no'; END IF;
  own := public.same_people(giver, tenant);
  INSERT INTO public."Referral" ("businessId", "newBusinessId", state, reason, "decidedAt")
    VALUES (giver, tenant, CASE WHEN own THEN 'refused' ELSE 'waiting' END, CASE WHEN own THEN 'self' END, CASE WHEN own THEN now() END);
  RETURN CASE WHEN own THEN 'self' ELSE 'yes' END;
END $$;
-- One person in both, now or before: it is the same company.
CREATE FUNCTION same_people(p_one uuid, p_two uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM public."Membership" a JOIN public."Membership" b ON b."userId" = a."userId"
    WHERE a."businessId" = p_one AND b."businessId" = p_two)
$$;
-- For the worker, in the context of the new business. Money must have come, and be past the days of refund.
CREATE FUNCTION referral_day() RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  tenant uuid := nullif(current_setting('app.tenant_id', true), '')::uuid;
  f public."Referral"%ROWTYPE;
  units_ integer := public.care_rule('referralUnits', 200);
  why text;
BEGIN
  SELECT * INTO f FROM public."Referral" WHERE "newBusinessId" = tenant AND state = 'waiting';
  IF NOT FOUND THEN RETURN NULL; END IF;
  -- Always in the same order, so that two businesses never wait for each other.
  PERFORM 1 FROM public."Business" WHERE id IN (f."businessId", tenant) ORDER BY id FOR NO KEY UPDATE;
  SELECT * INTO f FROM public."Referral" WHERE id = f.id AND state = 'waiting' FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  why := CASE
    WHEN public.same_people(f."businessId", tenant) THEN 'self'
    WHEN NOT EXISTS (SELECT FROM public."Business" WHERE id = f."businessId" AND status = 'active' AND "resellerId" IS NULL) THEN 'gone'
    WHEN f."createdAt" < now() - interval '180 days' THEN 'late' END;
  IF why IS NULL THEN
    IF NOT EXISTS (SELECT FROM public."PlatformPayment" p JOIN public."PlatformInvoice" i ON i.id = p."invoiceId" AND i."businessId" = p."businessId"
      WHERE p."businessId" = tenant AND p.status = 'verified' AND p.amount > 0 AND i.kind = 'plan' AND i.status = 'paid'
        AND p."verifiedAt" < now() - make_interval(days => public.billing_rule('refundDays', 7))
        AND NOT EXISTS (SELECT FROM public."PlatformInvoice" x WHERE x."businessId" = tenant AND x.kind = 'refund')) THEN RETURN NULL; END IF;
    IF (SELECT count(*) FROM public."Referral" WHERE "businessId" = f."businessId" AND state = 'earned' AND "decidedAt" > now() - interval '30 days')
      >= public.care_rule('referralMonth', 5) THEN why := 'many'; END IF;
  END IF;
  IF why IS NOT NULL THEN
    UPDATE public."Referral" SET state = 'refused', reason = why, "decidedAt" = now() WHERE id = f.id;
    RETURN 'refused';
  END IF;
  UPDATE public."Referral" SET state = 'earned', units = units_, "decidedAt" = now() WHERE id = f.id;
  INSERT INTO public."WalletEntry" ("businessId", kind, bucket, units, key) VALUES (f."businessId", 'referral', 'bought', units_, 'referral:' || f.id);
  INSERT INTO public."Alert" ("userId", kind, data) SELECT "userId", 'referral_earned', jsonb_build_object('units', units_::text)
    FROM public."Membership" WHERE "businessId" = f."businessId" AND role = 'owner' AND status = 'active';
  RETURN 'earned';
END $$;

-- ---------- for /admin
-- As before, and the owners also hear of a proposal to move and of a gift.
CREATE OR REPLACE FUNCTION alert_owners(p_business uuid, p_kind text, p_data jsonb) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  told integer;
BEGIN
  IF public.acting_staff() IS NULL
    OR p_kind NOT IN ('support_requested', 'support_ended', 'business_suspended', 'business_closed', 'business_opened',
      'plan_changed', 'erasure_approved', 'plan_paid', 'plan_paid_twice', 'plan_transfer_refused', 'plan_refunded',
      'credit_dispute_decided', 'move_asked', 'gift_given')
  THEN
    RAISE EXCEPTION 'The platform cannot send this alert' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO public."Alert" ("userId", "kind", "data")
    SELECT m."userId", p_kind, p_data || jsonb_build_object('business', b."name")
    FROM public."Membership" m JOIN public."Business" b ON b."id" = m."businessId"
    WHERE m."businessId" = p_business AND m."role" = 'owner' AND m."status" = 'active';
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $$;
-- A person of ours has seen the money of a reseller, or has not found it.
CREATE FUNCTION decide_reseller_payment(p_payment uuid, p_yes boolean, p_reason text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE me uuid := public.acting_staff(); p public."ResellerPayment"%ROWTYPE;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Only the platform does this' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT * INTO p FROM public."ResellerPayment" WHERE id = p_payment;
  PERFORM 1 FROM public."Reseller" WHERE id = p."resellerId" FOR NO KEY UPDATE;
  UPDATE public."ResellerPayment" SET status = CASE WHEN p_yes THEN 'confirmed' ELSE 'refused' END, "staffId" = me, "decidedAt" = now(),
    reason = p_reason WHERE id = p_payment AND status = 'reported';
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_yes THEN
    INSERT INTO public."ResellerEntry" ("resellerId", kind, amount, currency, key, detail, "actorId")
      VALUES (p."resellerId", 'payment', p.amount, p.currency, 'payment:' || p.id, jsonb_build_object('reference', p.reference), me::text);
  END IF;
  RETURN true;
END $$;
-- A mistake is put right with a second line, never by changing the first.
CREATE FUNCTION correct_reseller(p_reseller uuid, p_amount bigint, p_reason text, p_key text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE me uuid := public.acting_staff();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Only the platform does this' USING ERRCODE = 'insufficient_privilege'; END IF;
  PERFORM 1 FROM public."Reseller" WHERE id = p_reseller FOR NO KEY UPDATE;
  INSERT INTO public."ResellerEntry" ("resellerId", kind, amount, currency, key, detail, "actorId")
    SELECT p_reseller, 'correction', p_amount, t.currency, 'correction:' || p_key, jsonb_build_object('reason', p_reason), me::text
    FROM public.reseller_terms(p_reseller) t ON CONFLICT DO NOTHING;
END $$;
-- Writes the invoice of a month that is over. The sum comes from the lines and from nowhere else.
CREATE FUNCTION close_reseller_month(p_reseller uuid, p_month text, p_from timestamptz, p_until timestamptz) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE sum_ bigint; made uuid; t public."ResellerTerms"%ROWTYPE; num integer;
BEGIN
  PERFORM 1 FROM public."Reseller" WHERE id = p_reseller FOR NO KEY UPDATE;
  IF p_until > now() OR p_until <= p_from OR EXISTS (SELECT FROM public."ResellerInvoice" WHERE "resellerId" = p_reseller
    AND ("month" = p_month OR "untilAt" > p_from)) THEN RETURN NULL; END IF;
  SELECT * INTO t FROM public.reseller_terms(p_reseller);
  SELECT -sum(amount) INTO sum_ FROM public."ResellerEntry" WHERE "resellerId" = p_reseller AND kind IN ('charge','item','unused','refund')
    AND "createdAt" >= p_from AND "createdAt" < p_until;
  IF t.id IS NULL OR sum_ IS NULL THEN RETURN NULL; END IF;
  UPDATE public."PlatformCounter" SET next = next + 1 WHERE name = 'reseller' RETURNING next - 1 INTO num;
  INSERT INTO public."ResellerInvoice" ("resellerId", number, month, "fromAt", "untilAt", total, currency, "dueAt")
    VALUES (p_reseller, num, p_month, p_from, p_until, sum_, t.currency, now() + make_interval(days => t."dueDays")) RETURNING id INTO made;
  RETURN made;
END $$;
-- A small gift after a bad experience, with the yes of a person of ours and within the limit of the owner.
CREATE FUNCTION give_credit(p_units integer, p_key text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := public.billing_tenant();
BEGIN
  IF public.acting_staff() IS NULL OR p_units NOT BETWEEN 1 AND public.care_rule('giftUnits', 100) THEN
    RAISE EXCEPTION 'too much, or not for you' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO public."WalletEntry" ("businessId", kind, bucket, units, key) VALUES (tenant, 'gift', 'bought', p_units, 'gift:' || p_key);
END $$;
-- The first person of a reseller that we enter ourselves.
CREATE FUNCTION platform_add_partner(p_reseller uuid, p_phone text, p_name text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE person uuid;
BEGIN
  IF public.acting_staff() IS NULL THEN RAISE EXCEPTION 'Only the platform does this' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT x."userId" INTO person FROM public.sign_in_user(p_phone) x;
  IF EXISTS (SELECT FROM public."ResellerMember" WHERE "userId" = person AND status = 'active') THEN RETURN 'elsewhere'; END IF;
  INSERT INTO public."ResellerMember" ("resellerId", "userId", role, name) VALUES (p_reseller, person, 'owner', p_name);
  RETURN 'done';
END $$;
-- The list of the platform about resellers, in one question.
CREATE FUNCTION platform_resellers() RETURNS TABLE (id uuid, balance bigint, paying integer, businesses integer, percent integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.id, public.reseller_balance(r.id), n.paying, (SELECT count(*)::int FROM public."Business" b WHERE b."resellerId" = r.id
    AND b.status <> 'closed'), public.reseller_percent(r.id, public.reseller_settled(r.id, NULL))
  FROM public."Reseller" r, LATERAL (SELECT public.reseller_paying(r.id, NULL) AS paying) n
$$;

-- What the assistants of all businesses did, as numbers: no text, no customer and no business.
CREATE FUNCTION platform_agents(p_from timestamptz)
RETURNS TABLE (agent text, runs integer, helped integer, handed integer, cost bigint, asked integer, refused integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(r.agent, q.agent), coalesce(r.runs, 0), coalesce(r.helped, 0), coalesce(r.handed, 0), coalesce(r.cost, 0),
    coalesce(q.asked, 0), coalesce(q.refused, 0)
  FROM (SELECT x.agent, count(*)::int AS runs, count(*) FILTER (WHERE x.outcome IN ('suggested','reported'))::int AS helped,
      count(*) FILTER (WHERE x.outcome NOT IN ('suggested','reported'))::int AS handed, sum(x.cost)::bigint AS cost
    FROM public."AgentRun" x WHERE x."createdAt" >= p_from GROUP BY 1) r
  FULL JOIN (SELECT y.agent, count(*)::int AS asked, count(*) FILTER (WHERE y.state = 'rejected')::int AS refused
    FROM public."AgentRequest" y WHERE y."createdAt" >= p_from GROUP BY 1) q ON q.agent = r.agent
$$;
RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM crm_definer;

REVOKE ALL ON FUNCTION check_partner_row(), check_partner_role(), check_care() FROM PUBLIC;
CREATE TRIGGER free_people AFTER UPDATE OF status ON "Reseller" FOR EACH ROW WHEN (NEW.status = 'refused' AND OLD.status <> 'refused')
  EXECUTE FUNCTION free_people();
SET ROLE crm_definer;
DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS name, p.proname FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
    AND p.proname IN ('partner_member','partner_here','partner_has','care_rule','coupon_percent','coupon_of','plan_worth','reseller_terms',
      'reseller_balance','reseller_paying','reseller_settled','may_leave','free_people','reseller_percent','reseller_sell','reseller_renew','partner_works','partner_note','partner_log','partner_sell',
      'partner_next','partner_item','partner_refund','partner_trial','partner_create_business','partner_businesses','partner_account','partner_agree',
      'partner_staff','partner_seen','partner_leave','open_partner','partnership_of','apply_reseller','brand_of','partner_domains',
      'move_business','decide_move','leave_reseller','claim_referral','same_people','referral_day','decide_reseller_payment',
      'correct_reseller','close_reseller_month','give_credit','platform_resellers','platform_agents','platform_add_partner','move_name') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f.name);
    IF f.proname IN ('partner_member','partner_here','partner_has','partner_sell','partner_next','partner_item','partner_item','partner_refund','partner_trial',
      'partner_create_business','partner_businesses','partner_account','partner_agree','partner_staff','partner_seen','partner_leave','partner_log') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO crm_partner', f.name);
    ELSIF f.proname IN ('coupon_percent','coupon_of','reseller_renew','open_partner','partnership_of','apply_reseller','brand_of',
      'partner_domains','move_name','decide_move','leave_reseller','claim_referral','referral_day') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO crm_app', f.name);
    ELSIF f.proname IN ('decide_reseller_payment','correct_reseller','close_reseller_month','give_credit','platform_resellers','platform_agents','platform_add_partner') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO crm_platform', f.name);
    ELSIF f.proname = 'care_rule' THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO crm_app, crm_platform', f.name);
    END IF;
  END LOOP;
END $$;
RESET ROLE;

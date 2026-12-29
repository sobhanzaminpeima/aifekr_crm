-- Before going back past stage 10b for good. Stop the program first, run this, and start the old one.
-- Take a copy before: docs/RUNBOOK.md. This deletes every reseller with its account, all messages with
-- resellers, the queue of the messages that keep customers, referrals, coupons and thanks. Export the
-- account and the invoices of resellers before: they are business papers. A business of a reseller stays,
-- keeps its plan and its last day, and from then on it is served by us.
DROP POLICY for_this_business ON "Announcement";
ALTER TABLE "Business" DROP COLUMN "resellerId";
ALTER TABLE "PlatformInvoice" DROP COLUMN "couponId";
DROP FUNCTION reseller_terms(uuid);
DROP TABLE "Thanks", "Coupon", "Referral", "ReferralCode", "PlatformBrief", "CareChoice", "CareTouch", "CareJourney", "MailingItem", "Mailing", "PartnerFile", "PartnerMessage", "PartnerThread", "BusinessMove", "ResellerPayment", "ResellerInvoice", "ResellerEntry", "ResellerBrand", "ResellerTerms", "PartnerSession", "ResellerMember", "Reseller";
CREATE POLICY for_this_business ON "Announcement" FOR SELECT TO crm_app USING (
  "publishedAt" IS NOT NULL AND "withdrawnAt" IS NULL
  AND "startsAt" <= clock_timestamp() AND ("endsAt" IS NULL OR "endsAt" > clock_timestamp())
  AND EXISTS (
    SELECT FROM "Business" b JOIN "Subscription" s ON s."businessId" = b."id"
    WHERE b."id" = nullif(current_setting('app.tenant_id', true), '')::uuid
      AND (cardinality("regions") = 0 OR b."region" = ANY ("regions"))
      AND (cardinality("planIds") = 0 OR s."planId" = ANY ("planIds"))
  )
);
-- Gifts leave the wallet, because the older program does not know them.
ALTER TABLE "WalletEntry" NO FORCE ROW LEVEL SECURITY, DISABLE TRIGGER USER;
DELETE FROM "WalletEntry" WHERE kind IN ('gift','referral');
ALTER TABLE "WalletEntry" FORCE ROW LEVEL SECURITY, ENABLE TRIGGER USER;
ALTER TABLE "WalletEntry" DROP CONSTRAINT wallet_known;
ALTER TABLE "WalletEntry" ADD CONSTRAINT wallet_known CHECK (units <> 0 AND bucket IN ('included','bought')
  AND kind IN ('included','expired','bought','charge','reversal','dispute')
  AND (kind IN ('charge','expired')) = (units < 0));
CREATE OR REPLACE FUNCTION check_platform_invoice() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  price "PlanPrice"%ROWTYPE;
  thing "SaleItem"%ROWTYPE;
  sub "Subscription"%ROWTYPE;
  place "Region";
  extra interval := '0';
BEGIN
  IF current_user <> 'crm_app' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status <> NEW.status AND NOT (OLD.status = 'open' AND NEW.status = 'void') THEN
      RAISE EXCEPTION 'only the database settles an invoice' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  SELECT region INTO place FROM "Business" WHERE id = NEW."businessId";
  SELECT * INTO sub FROM "Subscription" WHERE "businessId" = NEW."businessId";
  IF NEW.status = 'open' AND NEW.kind = 'plan' THEN
    SELECT * INTO price FROM "PlanPrice" WHERE id = NEW."planPriceId" AND "planId" = NEW."planId";
    IF sub.status = 'trial' AND sub."endsAt" > now() THEN extra := sub."endsAt" - now(); END IF;
    IF price.region = place AND price.amount = NEW.subtotal AND price.currency = NEW.currency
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
      AND thing.units = NEW.units AND NEW.credit = 0
    THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'this is not what the price list says' USING ERRCODE = 'insufficient_privilege';
END $$;

GRANT CREATE ON SCHEMA public TO crm_definer;
SET ROLE crm_definer;
CREATE OR REPLACE FUNCTION billing_note(p_kind text, p_before bigint, p_reason text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO public."SubscriptionEvent" ("businessId", kind, "planId", monthly, before, currency, reason)
  SELECT s."businessId", p_kind, s."planId",
    CASE WHEN s.status IN ('active','past_due') THEN public.monthly_worth(s."planPriceId") ELSE 0 END, p_before,
    (SELECT currency FROM public."PlanPrice" WHERE id = s."planPriceId"), p_reason
  FROM public."Subscription" s WHERE s."businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid
$$;
CREATE OR REPLACE FUNCTION use_plan_invoice(p_invoice uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  tenant uuid := public.billing_tenant();
  i public."PlatformInvoice"%ROWTYPE;
  s public."Subscription"%ROWTYPE;
  worth bigint;
BEGIN
  SELECT * INTO STRICT i FROM public."PlatformInvoice" WHERE id = p_invoice AND "businessId" = tenant AND status = 'paid';
  SELECT * INTO STRICT s FROM public."Subscription" WHERE "businessId" = tenant FOR UPDATE;
  worth := CASE WHEN s.status IN ('active','past_due') THEN public.monthly_worth(s."planPriceId") ELSE 0 END;
  UPDATE public."Subscription" SET "planId" = i."planId", "planPriceId" = i."planPriceId", status = 'active',
    "startedAt" = CASE WHEN s."planPriceId" IS DISTINCT FROM i."planPriceId" THEN now() ELSE s."startedAt" END,
    "periodStart" = i."periodStart", "endsAt" = i."periodEnd", "nextPriceId" = NULL, "graceUntil" = NULL,
    "pausedUntil" = NULL, "updatedAt" = now()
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
      THEN s."endsAt" ELSE greatest(now(), i."periodStart") END;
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
DECLARE tenant uuid := public.billing_tenant(); s public."Subscription"%ROWTYPE; worth bigint;
BEGIN
  SELECT * INTO STRICT s FROM public."Subscription" WHERE "businessId" = tenant FOR UPDATE;
  worth := CASE WHEN s.status IN ('active','past_due') THEN public.monthly_worth(s."planPriceId") ELSE 0 END;
  UPDATE public."Subscription" SET status = 'ended', "graceUntil" = NULL, "updatedAt" = now(),
    "pausedUntil" = CASE WHEN p_why = 'pause' THEN greatest(now(), "endsAt") + make_interval(months => s."pauseMonths") END,
    "pauseMonths" = NULL,
    -- Who rests keeps the agreed price. Who leaves and comes back later pays the price of that day.
    "planPriceId" = CASE WHEN p_why = 'pause' THEN s."planPriceId" END
  WHERE "businessId" = tenant;
  UPDATE public."PlatformInvoice" SET status = 'void', version = version + 1, "updatedAt" = now()
    WHERE "businessId" = tenant AND kind = 'plan' AND status = 'open' AND NOT public.payment_waits(id);
  PERFORM public.billing_note(p_why, worth, NULL);
  PERFORM public.fit_plan();
END $$;
CREATE OR REPLACE FUNCTION billing_day() RETURNS text LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := public.billing_tenant(); s public."Subscription"%ROWTYPE; upcoming uuid;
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
    UPDATE public."Subscription" SET status = 'past_due', "updatedAt" = now(),
      "graceUntil" = "endsAt" + make_interval(days => public.billing_rule('graceDays', 7)) WHERE "businessId" = tenant;
    PERFORM public.billing_note('past_due', public.monthly_worth(s."planPriceId"), NULL);
    -- The worker was away for longer than the grace: the customer still gets a day to pay.
    UPDATE public."Subscription" SET "graceUntil" = greatest("graceUntil", now() + interval '1 day') WHERE "businessId" = tenant;
    RETURN 'past_due';
  END IF;
  IF s."graceUntil" <= now() THEN PERFORM public.end_plan('unpaid'); RETURN 'unpaid'; END IF;
  RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION alert_owners(p_business uuid, p_kind text, p_data jsonb) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  told integer;
BEGIN
  IF public.acting_staff() IS NULL
    OR p_kind NOT IN ('support_requested', 'support_ended', 'business_suspended', 'business_closed', 'business_opened',
      'plan_changed', 'erasure_approved', 'plan_paid', 'plan_paid_twice', 'plan_transfer_refused', 'plan_refunded',
      'credit_dispute_decided')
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
RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM crm_definer;
DROP FUNCTION apply_reseller(text,text,"Region",text), brand_of(text), care_rule(text,integer), check_care(), check_partner_role(), check_partner_row(), claim_referral(text), close_reseller_month(uuid,text,timestamptz,timestamptz), correct_reseller(uuid,bigint,text,text), coupon_of(text,uuid), coupon_percent(uuid,uuid), decide_move(uuid,uuid,boolean), decide_reseller_payment(uuid,boolean,text), free_people(), give_credit(integer,text), leave_reseller(uuid), may_leave(uuid), move_business(uuid), move_name(uuid), open_partner(uuid,text), partner_account(), partner_agree(uuid), partner_businesses(uuid,text,uuid,integer), partner_create_business(uuid,text,text,text,text,text), partner_domains(), partner_has(uuid), partner_here(), partner_item(uuid,uuid,text), partner_leave(), partner_log(text,jsonb), partner_member(), partner_next(uuid,uuid,boolean), partner_note(text,uuid,jsonb), partner_refund(uuid), partner_seen(), partner_sell(uuid,uuid,timestamptz,text), partner_staff(uuid,text,text,text,text), partner_trial(uuid,uuid), partner_works(uuid,text[]), partnership_of(uuid), plan_worth(), platform_add_partner(uuid,text,text), platform_agents(timestamptz), platform_resellers(), referral_day(), reseller_balance(uuid), reseller_paying(uuid,uuid), reseller_percent(uuid,integer), reseller_renew(uuid,timestamptz), reseller_sell(uuid,timestamptz,text,text,text), reseller_settled(uuid,uuid), same_people(uuid,uuid);
ALTER TABLE "BusinessSignal" NO FORCE ROW LEVEL SECURITY;
DELETE FROM "BusinessSignal" WHERE kind IN ('provider_unpaid','provider_released');
ALTER TABLE "BusinessSignal" FORCE ROW LEVEL SECURITY, DROP CONSTRAINT "BusinessSignal_kind_check",
  ADD CONSTRAINT "BusinessSignal_kind_check" CHECK ("kind" IN ('health', 'welcome', 'first_result', 'weekly', 'money.day'));
ALTER TABLE "Subscription" DROP COLUMN "discount";
ALTER TABLE "Announcement" DROP COLUMN "toResellers";
DELETE FROM "PlatformCounter" WHERE name = 'reseller';
DELETE FROM "PlatformSetting" WHERE name IN ('care.rules', 'agents.rules', 'maintenance');
-- The rights that only the new functions needed.
REVOKE ALL ON "PlatformAuditLog", "BusinessSignal" FROM crm_definer;
GRANT SELECT (id) ON "PlatformAuditLog" TO crm_definer;
REVOKE SELECT ("provedAt", "provedWith") ON "Session" FROM crm_definer;
REVOKE ALL ON "Plan", "PlanPrice", "PlanLimit", "SaleItem" FROM crm_partner;
REVOKE USAGE ON SCHEMA public FROM crm_partner;
REVOKE SELECT ("businessId", action, "after", "createdAt") ON "AuditLog" FROM crm_definer;
REVOKE SELECT (agent, state, "createdAt") ON "AgentRequest" FROM crm_definer;

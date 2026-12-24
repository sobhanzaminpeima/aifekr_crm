-- What the check of /admin found. No table changes. Back: put the bodies of the migration
-- 20261224002155 back, and drop staff_loses_work() with its trigger and waiting_outbox_events().

GRANT CREATE ON SCHEMA public TO crm_definer;
GRANT SELECT ("id", "requestedById", "decidedById", "status"), UPDATE ("status")
  ON "PlatformApproval" TO crm_definer;
-- Whoever loses the account or gets another role leaves nothing behind that still works: no yes, no
-- wish, and no look into a business. Nothing of it comes back with the account.
CREATE FUNCTION staff_loses_work() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  a record;
BEGIN
  UPDATE public."PlatformApproval" SET "status" = 'withdrawn'
  WHERE "status" IN ('waiting', 'approved') AND (
    "requestedById" = NEW."id" OR ("status" = 'approved' AND "decidedById" = NEW."id"));
  IF NEW."status" <> 'active' OR NEW."role" NOT IN ('owner', 'support', 'technical') THEN
    FOR a IN SELECT x."id", x."businessId", x."status" FROM public."SupportAccess" x
      WHERE x."staffId" = NEW."id" AND x."status" IN ('open', 'requested') ORDER BY x."id"
    LOOP
      IF public.end_support(a."id") AND a."status" = 'open' THEN
        PERFORM public.alert_owners(a."businessId", 'support_ended', '{}');
      END IF;
    END LOOP;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER staff_loses_work AFTER UPDATE OF "role", "status" ON "PlatformStaff"
  FOR EACH ROW WHEN (OLD."role" <> NEW."role" OR OLD."status" <> NEW."status")
  EXECUTE FUNCTION staff_loses_work();
REVOKE ALL ON FUNCTION staff_loses_work() FROM PUBLIC;
ALTER FUNCTION staff_loses_work() OWNER TO crm_definer;

SET ROLE crm_definer;

-- As before, and a yes counts only while the account of the one who gave it is open.
CREATE OR REPLACE FUNCTION platform_approval_rules() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  me uuid := public.acting_staff();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF me IS NULL OR NEW."requestedById" <> me OR NEW."status" <> 'waiting' THEN
      RAISE EXCEPTION 'An approval is asked for by the person who acts'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW."createdAt" := clock_timestamp();
    RETURN NEW;
  END IF;
  IF me IS NULL OR NOT (CASE
    WHEN OLD."status" = 'waiting' AND NEW."status" IN ('approved', 'refused') THEN
      me <> OLD."requestedById" AND OLD."expiresAt" > clock_timestamp()
      AND EXISTS (SELECT FROM public."PlatformStaff" s WHERE s."id" = me AND NOT s."isEmergency")
    WHEN OLD."status" IN ('waiting', 'approved') AND NEW."status" = 'withdrawn' THEN
      -- An owner does so by changing the place of one of the two, see staff_loses_work().
      me = OLD."requestedById"
      OR EXISTS (SELECT FROM public."PlatformStaff" s WHERE s."id" = me AND s."role" = 'owner')
    WHEN OLD."status" = 'approved' AND NEW."status" = 'used' THEN
      me = OLD."requestedById" AND OLD."expiresAt" > clock_timestamp()
      AND EXISTS (SELECT FROM public."PlatformStaff" s
        WHERE s."id" = OLD."decidedById" AND s."status" = 'active')
    ELSE false
  END) THEN
    RAISE EXCEPTION 'This approval cannot change like that' USING ERRCODE = 'insufficient_privilege';
  END IF;
  NEW."decidedById" := CASE WHEN OLD."status" = 'waiting' AND NEW."status" <> 'withdrawn'
    THEN me ELSE OLD."decidedById" END;
  NEW."decidedAt" := CASE WHEN OLD."status" = 'waiting' AND NEW."status" <> 'withdrawn'
    THEN clock_timestamp() ELSE OLD."decidedAt" END;
  NEW."usedAt" := CASE WHEN NEW."status" = 'used' THEN clock_timestamp() END;
  RETURN NEW;
END $$;

-- As before, and closing has its own words.
CREATE OR REPLACE FUNCTION alert_owners(p_business uuid, p_kind text, p_data jsonb) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  told integer;
BEGIN
  IF public.acting_staff() IS NULL
    OR p_kind NOT IN ('support_requested', 'support_ended', 'business_suspended', 'business_closed', 'business_opened',
      'plan_changed')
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

-- As before, and with a line in the log of every business that the person belongs to.
CREATE OR REPLACE FUNCTION set_account_status(p_user uuid, p_status public."UserStatus") RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  me uuid := public.acting_staff();
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Only the platform does this' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public."User" SET "status" = p_status, "updatedAt" = clock_timestamp()
  WHERE "id" = p_user AND "status" <> p_status;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF p_status <> 'active' THEN
    UPDATE public."Session" SET "endedAt" = clock_timestamp(), "endReason" = 'account_closed'
    WHERE "userId" = p_user AND "endedAt" IS NULL;
  END IF;
  -- Every business of this person sees that it was us, and not one of its own people. The reason stays
  -- with us: it may be about another business.
  INSERT INTO public."AuditLog"
    ("businessId", "actorType", "actorId", "action", "targetType", "targetId", "after")
  SELECT m."businessId", 'support', me::text,
    CASE p_status WHEN 'active' THEN 'member.account_open' ELSE 'member.account_close' END,
    'Membership', m."id"::text, jsonb_build_object('person', u."name")
  FROM public."Membership" m JOIN public."User" u ON u."id" = m."userId"
  WHERE m."userId" = p_user AND m."status" = 'active';
  RETURN true;
END $$;

-- As before, with two more filters.
DROP FUNCTION platform_businesses(text, public."BusinessStatus", uuid, uuid, integer);
CREATE FUNCTION platform_businesses(
  p_search text, p_status public."BusinessStatus", p_plan uuid, p_before uuid, p_limit integer,
  p_region public."Region" DEFAULT NULL, p_subscription public."SubscriptionStatus" DEFAULT NULL
) RETURNS TABLE (
  "id" uuid, "name" text, "region" public."Region", "industry" text, "status" public."BusinessStatus",
  "createdAt" timestamptz, "planId" uuid, "planCode" text, "subscriptionStatus" public."SubscriptionStatus",
  "endsAt" timestamptz, "members" integer, "branches" integer, "lastSeenAt" timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT b."id", b."name", b."region", b."industry", b."status", b."createdAt", s."planId", p."code",
    s."status", s."endsAt",
    (SELECT count(*)::int FROM public."Membership" m
      WHERE m."businessId" = b."id" AND m."status" = 'active'),
    (SELECT count(*)::int FROM public."Branch" r
      WHERE r."businessId" = b."id" AND r."deletedAt" IS NULL),
    (SELECT max(x."lastSeenAt") FROM public."Session" x WHERE x."currentBusinessId" = b."id")
  FROM public."Business" b
  LEFT JOIN public."Subscription" s ON s."businessId" = b."id"
  LEFT JOIN public."Plan" p ON p."id" = s."planId"
  WHERE (p_status IS NULL OR b."status" = p_status)
    AND (p_plan IS NULL OR s."planId" = p_plan)
    AND (p_region IS NULL OR b."region" = p_region)
    AND (p_subscription IS NULL OR s."status" = p_subscription)
    AND (p_before IS NULL OR b."id" < p_before)
    AND (coalesce(p_search, '') = ''
      OR strpos(lower(b."name"), lower(p_search)) > 0
      OR b."id"::text = lower(p_search)
      OR EXISTS (SELECT FROM public."Membership" m JOIN public."User" u ON u."id" = m."userId"
        WHERE m."businessId" = b."id" AND m."role" = 'owner' AND m."status" = 'active'
          AND (strpos(lower(u."name"), lower(p_search)) > 0 OR u."phone" = p_search)))
  ORDER BY b."id" DESC
  LIMIT least(greatest(p_limit, 1), 200)
$$;

-- For the page about the health of the system: how many events wait, and since when. Only numbers.
CREATE FUNCTION waiting_outbox_events() RETURNS TABLE ("total" bigint, "oldest" timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT count(*), min(e."nextAttemptAt") FROM public."OutboxEvent" e
  WHERE e."status" IN ('pending', 'processing')
$$;

REVOKE ALL ON FUNCTION waiting_outbox_events(),
  platform_businesses(text, public."BusinessStatus", uuid, uuid, integer, public."Region",
    public."SubscriptionStatus") FROM PUBLIC;
GRANT EXECUTE ON FUNCTION waiting_outbox_events(),
  platform_businesses(text, public."BusinessStatus", uuid, uuid, integer, public."Region",
    public."SubscriptionStatus") TO crm_platform;
RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM crm_definer;

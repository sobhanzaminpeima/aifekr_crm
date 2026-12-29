BEGIN;
GRANT SELECT ("lastSeenAt") ON "PlatformSession" TO crm_definer;
GRANT CREATE ON SCHEMA public TO crm_definer;
SET LOCAL ROLE crm_definer;
-- Match ADMIN_IDLE_SECONDS at admission and on each subsequent statement.
CREATE OR REPLACE FUNCTION enter_support(p_access uuid, p_session uuid, p_what text)
RETURNS TABLE ("businessId" uuid, "businessName" text, "scope" public."SupportScope", "endsAt" timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE
  a public."SupportAccess"%ROWTYPE;
BEGIN
  SELECT x.* INTO a FROM public."SupportAccess" x
  JOIN public."PlatformSession" s ON s."id" = p_session AND s."staffId" = x."staffId"
  WHERE x."id" = p_access AND x."staffId" = public.acting_staff() AND x."status" = 'open'
    AND x."endsAt" > clock_timestamp() AND s."endedAt" IS NULL AND s."expiresAt" > clock_timestamp()
    AND s."lastSeenAt" > clock_timestamp() - interval '30 minutes';
  IF NOT FOUND THEN
    RETURN;
  END IF;
  INSERT INTO public."SupportLog"
    ("businessId", "accessId", "staffId", "staffName", "sessionId", "what", "txid", "createdAt")
  VALUES (a."businessId", a."id", a."staffId", a."staffName", p_session, p_what,
    pg_current_xact_id()::text::bigint, clock_timestamp());
  RETURN QUERY SELECT b."id", b."name", a."scope", a."endsAt" FROM public."Business" b
    WHERE b."id" = a."businessId";
END $$;

-- The one question of every support policy: did enter_support() open the business of the context in
-- this same transaction, and is the access still good at this moment? The number of a transaction can
-- come again after a restore into a new server, so the row must also be as young as the transaction.
CREATE OR REPLACE FUNCTION support_open(p_write boolean) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT FROM public."SupportLog" l
    JOIN public."SupportAccess" a ON a."businessId" = l."businessId" AND a."id" = l."accessId"
    JOIN public."PlatformSession" s ON s."id" = l."sessionId"
    JOIN public."PlatformStaff" p ON p."id" = s."staffId"
    WHERE l."businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid
      AND l."txid" = pg_current_xact_id_if_assigned()::text::bigint
      AND l."createdAt" >= transaction_timestamp() - interval '1 second'
      AND a."status" = 'open' AND a."endsAt" > clock_timestamp()
      AND (a."scope" = 'write' OR NOT p_write)
      AND a."staffId" = p."id" AND p."status" = 'active'
      AND s."endedAt" IS NULL AND s."expiresAt" > clock_timestamp()
      AND s."lastSeenAt" > clock_timestamp() - interval '30 minutes'
  )
$$;
RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM crm_definer;
COMMIT;

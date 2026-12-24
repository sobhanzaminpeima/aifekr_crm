-- Security of the first tables. Runs as crm_owner. Roles are made by tools/db-setup.ts.
-- No default grants: a new table is closed for everybody until its migration opens it.

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO crm_app, crm_platform, crm_definer;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- ---------------------------------------------------------------- tenant isolation
-- FORCE binds the owner too. No context gives NULL, and NULL matches no row.

-- Business is the tenant itself, so its id takes the place of businessId.
ALTER TABLE "Business" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Business" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Business"
  USING ("id" = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("id" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "Membership" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Membership" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Membership"
  USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditLog" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AuditLog"
  USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "OutboxEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OutboxEvent" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "OutboxEvent"
  USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "IdempotencyKey" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "IdempotencyKey" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "IdempotencyKey"
  USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- Listed exception: a person reads their own memberships before a business is chosen.
-- It gives nothing while a business is set, so the two contexts cannot be mixed.
CREATE POLICY own_memberships ON "Membership" FOR SELECT TO crm_app
  USING (
    "userId" = nullif(current_setting('app.user_id', true), '')::uuid
    AND nullif(current_setting('app.tenant_id', true), '') IS NULL
  );

-- Users are global. The application sees a person only through a membership it may see.
-- Not FORCED: crm_owner may add people, for example in the seed.
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
CREATE POLICY visible_through_membership ON "User" FOR SELECT TO crm_app
  USING (EXISTS (SELECT 1 FROM "Membership" m WHERE m."userId" = "User"."id"));

-- ---------------------------------------------------------------- grants
GRANT SELECT, INSERT, UPDATE ("name", "status", "updatedAt") ON "Business" TO crm_app;
GRANT SELECT ON "User" TO crm_app;
GRANT SELECT, INSERT ON "Membership" TO crm_app;
GRANT SELECT, INSERT ON "AuditLog" TO crm_app;
GRANT SELECT, INSERT, UPDATE ("status", "attempts", "nextAttemptAt", "lastError", "updatedAt")
  ON "OutboxEvent" TO crm_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "IdempotencyKey" TO crm_app;

-- The application reports sign-in events but cannot read the platform log.
GRANT INSERT ON "PlatformAuditLog" TO crm_app;
GRANT SELECT, INSERT ON "PlatformAuditLog" TO crm_platform;

-- ---------------------------------------------------------------- triggers
CREATE FUNCTION refuse_change() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END $$;

CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON "AuditLog"
  FOR EACH STATEMENT EXECUTE FUNCTION refuse_change();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON "PlatformAuditLog"
  FOR EACH STATEMENT EXECUTE FUNCTION refuse_change();

CREATE FUNCTION refuse_region_change() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'The region of a business is fixed' USING ERRCODE = 'insufficient_privilege';
END $$;

CREATE TRIGGER region_is_fixed BEFORE UPDATE ON "Business"
  FOR EACH ROW WHEN (OLD."region" IS DISTINCT FROM NEW."region")
  EXECUTE FUNCTION refuse_region_change();

-- ---------------------------------------------------------------- crm_definer
-- Gives due events of all businesses to a worker, but only their ids. The worker reads the event
-- inside withTenant(). A claim lasts p_lease_seconds: when a worker dies, the event is due again.
CREATE FUNCTION claim_outbox_events(p_limit integer, p_lease_seconds integer)
RETURNS TABLE ("eventId" uuid, "businessId" uuid)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH due AS MATERIALIZED (
    SELECT e."id"
    FROM public."OutboxEvent" e
    WHERE e."status" IN ('pending', 'processing') AND e."nextAttemptAt" <= now()
    ORDER BY e."nextAttemptAt", e."id"
    LIMIT least(greatest(p_limit, 1), 100)
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public."OutboxEvent" o
  SET "status" = 'processing',
      "attempts" = o."attempts" + 1,
      "nextAttemptAt" = now() + make_interval(secs => least(greatest(p_lease_seconds, 1), 3600)),
      "updatedAt" = now()
  FROM due
  WHERE o."id" = due."id"
  RETURNING o."id", o."businessId"
$$;

GRANT SELECT, UPDATE ("status", "attempts", "nextAttemptAt", "updatedAt")
  ON "OutboxEvent" TO crm_definer;
REVOKE ALL ON FUNCTION claim_outbox_events(integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION claim_outbox_events(integer, integer) TO crm_app;

-- A new owner needs CREATE on the schema, but only at this moment.
GRANT CREATE ON SCHEMA public TO crm_definer;
ALTER FUNCTION claim_outbox_events(integer, integer) OWNER TO crm_definer;
REVOKE CREATE ON SCHEMA public FROM crm_definer;

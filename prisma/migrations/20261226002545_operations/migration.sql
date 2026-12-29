-- CreateTable
CREATE TABLE "OperationReport" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "kind" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "scope" TEXT NOT NULL,
    "reason" TEXT,
    "data" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OperationReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OperationIncident" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "key" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "openedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMPTZ(3),
    "insideAt" TIMESTAMPTZ(3),
    "outsideAt" TIMESTAMPTZ(3),
    "outsideTries" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "OperationIncident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OperationError" (
    "hour" TIMESTAMPTZ(3) NOT NULL,
    "source" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "OperationError_pkey" PRIMARY KEY ("hour","source","code")
);

-- CreateTable
CREATE TABLE "BusinessSignal" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BusinessSignal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessCopy" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "digest" TEXT NOT NULL,
    "counts" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "removedAt" TIMESTAMPTZ(3),

    CONSTRAINT "BusinessCopy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ErasureRequest" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "requestedBy" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readyAt" TIMESTAMPTZ(3) NOT NULL,
    "cancelledAt" TIMESTAMPTZ(3),
    "approvedById" UUID,
    "approvedAt" TIMESTAMPTZ(3),
    "erasedAt" TIMESTAMPTZ(3),
    "counts" JSONB,

    CONSTRAINT "ErasureRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OperationReport_kind_createdAt_idx" ON "OperationReport"("kind", "createdAt");

-- CreateIndex
CREATE INDEX "OperationIncident_key_openedAt_idx" ON "OperationIncident"("key", "openedAt");

-- CreateIndex
CREATE INDEX "OperationIncident_openedAt_idx" ON "OperationIncident"("openedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessSignal_businessId_kind_day_key" ON "BusinessSignal"("businessId", "kind", "day");

-- CreateIndex
CREATE INDEX "BusinessCopy_businessId_kind_createdAt_idx" ON "BusinessCopy"("businessId", "kind", "createdAt");

-- CreateIndex
CREATE INDEX "ErasureRequest_businessId_createdAt_idx" ON "ErasureRequest"("businessId", "createdAt");

-- AddForeignKey
ALTER TABLE "BusinessSignal" ADD CONSTRAINT "BusinessSignal_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BusinessCopy" ADD CONSTRAINT "BusinessCopy_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- ---------------------------------------------------------------- rules
ALTER TABLE "OperationReport"
  ADD CHECK ("kind" IN ('backup', 'files', 'drill', 'disk')),
  ADD CHECK ("scope" IN ('test', 'live')),
  ADD CHECK ("reason" ~ '^[a-z_]{1,60}$');
ALTER TABLE "OperationIncident" ADD CHECK ("key" ~ '^[a-z_]{1,60}$');
CREATE UNIQUE INDEX "OperationIncident_open" ON "OperationIncident"("key") WHERE "resolvedAt" IS NULL;
ALTER TABLE "BusinessSignal"
  ADD CHECK ("kind" IN ('health', 'welcome', 'first_result', 'weekly'));
ALTER TABLE "BusinessCopy"
  ADD CHECK ("kind" IN ('daily', 'before_restore', 'export')),
  ADD CHECK ("bytes" >= 0);
ALTER TABLE "ErasureRequest"
  ADD CHECK ("status" IN ('waiting', 'cancelled', 'approved', 'done'));
CREATE UNIQUE INDEX "ErasureRequest_open" ON "ErasureRequest"("businessId")
  WHERE "status" IN ('waiting', 'approved');

CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON "OperationReport"
  FOR EACH STATEMENT EXECUTE FUNCTION refuse_change();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['BusinessSignal', 'BusinessCopy', 'ErasureRequest'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($policy$CREATE POLICY tenant_isolation ON %I
      USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)$policy$, t);
    -- Account and usage: dates, sizes and counts. Nothing that a business wrote.
    EXECUTE format('CREATE POLICY platform_reads ON %I FOR SELECT TO crm_platform USING (true)', t);
    EXECUTE format('GRANT SELECT ON %I TO crm_platform', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT ON "BusinessSignal" TO crm_app;
GRANT SELECT, INSERT, UPDATE ("removedAt") ON "BusinessCopy" TO crm_app;
GRANT SELECT, INSERT ("id", "businessId", "status", "requestedBy", "createdAt", "readyAt"), UPDATE ("status", "cancelledAt")
  ON "ErasureRequest" TO crm_app;
GRANT UPDATE ("status", "approvedById", "approvedAt") ON "ErasureRequest" TO crm_platform;

GRANT SELECT, INSERT ON "OperationReport" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("data", "lastSeenAt", "resolvedAt", "insideAt", "outsideAt", "outsideTries")
  ON "OperationIncident" TO crm_platform;
GRANT SELECT, DELETE ON "OperationError" TO crm_platform;

-- An owner asks and takes back; the platform agrees; only the tool of the operator, which works as the
-- owner of the tables, says that it is done. The waiting time is a rule of the database.
CREATE FUNCTION erasure_rules() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" <> 'waiting' OR NEW."readyAt" < clock_timestamp() + interval '29 days' THEN
      RAISE EXCEPTION 'An erasure waits for 30 days' USING ERRCODE = 'check_violation';
    END IF;
    NEW."createdAt" := clock_timestamp();
    RETURN NEW;
  END IF;
  -- One branch for each role: only crm_platform may ask who acts.
  IF current_user = 'crm_app' THEN
    IF OLD."status" IN ('waiting', 'approved') AND NEW."status" = 'cancelled' THEN
      RETURN NEW;
    END IF;
  ELSIF current_user = 'crm_platform' THEN
    IF OLD."status" = 'waiting' AND NEW."status" = 'approved'
      AND NEW."approvedById" = public.acting_staff() THEN
      RETURN NEW;
    END IF;
  ELSIF current_user = 'crm_owner' THEN
    IF OLD."status" = 'approved' AND NEW."status" = 'done' AND OLD."readyAt" <= clock_timestamp() THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'This step of an erasure is not allowed' USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER erasure_steps BEFORE INSERT OR UPDATE ON "ErasureRequest"
  FOR EACH ROW EXECUTE FUNCTION erasure_rules();
REVOKE ALL ON FUNCTION erasure_rules() FROM PUBLIC;

-- ---------------------------------------------------------------- functions over all businesses
GRANT SELECT, INSERT, UPDATE ("count") ON "OperationError" TO crm_definer;
GRANT SELECT ("status", "createdAt", "direction", "deletedAt") ON "InboxMessage" TO crm_definer;
GRANT SELECT ("processedAt", "createdAt", "deletedAt") ON "ChannelReceipt" TO crm_definer;
GRANT SELECT ("outcome", "createdAt") ON "AgentRun" TO crm_definer;

GRANT CREATE ON SCHEMA public TO crm_definer;
SET ROLE crm_definer;

-- Both are names of our own code. Anything else is refused, so no text of a customer gets in.
CREATE FUNCTION record_error(p_source text, p_code text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF p_source !~ '^[A-Za-z0-9_./()\[\]-]{1,120}$' OR p_code !~ '^[A-Za-z0-9_.-]{1,60}$' THEN
    RAISE EXCEPTION 'An error is recorded by names only' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO public."OperationError" AS e ("hour", "source", "code")
  VALUES (date_trunc('hour', clock_timestamp()), p_source, p_code)
  ON CONFLICT ("hour", "source", "code") DO UPDATE SET "count" = e."count" + 1;
END $$;

-- For the daily work of the worker. Only ids, in pages.
CREATE FUNCTION active_businesses(p_after uuid, p_limit integer) RETURNS TABLE ("businessId" uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT b."id" FROM public."Business" b
  WHERE b."status" = 'active' AND (p_after IS NULL OR b."id" > p_after)
  ORDER BY b."id" LIMIT least(greatest(p_limit, 1), 500)
$$;

-- For the watch of the platform. Only numbers over all businesses.
CREATE FUNCTION operation_counts()
RETURNS TABLE ("channelFailed" integer, "receiptsLate" integer, "agentRuns" integer, "agentFailed" integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT
    (SELECT count(*)::int FROM public."InboxMessage" m WHERE m."direction" = 'out'
      AND m."status" IN ('failed', 'unknown') AND m."deletedAt" IS NULL
      AND m."createdAt" > clock_timestamp() - interval '24 hours'),
    (SELECT count(*)::int FROM public."ChannelReceipt" r WHERE r."processedAt" IS NULL
      AND r."deletedAt" IS NULL AND r."createdAt" < clock_timestamp() - interval '10 minutes'),
    (SELECT count(*)::int FROM public."AgentRun" a
      WHERE a."createdAt" > clock_timestamp() - interval '24 hours'),
    (SELECT count(*)::int FROM public."AgentRun" a
      WHERE a."createdAt" > clock_timestamp() - interval '24 hours'
        AND a."outcome" IN ('provider', 'region'))
$$;

-- The same as before, with one more kind.
CREATE OR REPLACE FUNCTION alert_owners(p_business uuid, p_kind text, p_data jsonb) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  told integer;
BEGIN
  IF public.acting_staff() IS NULL
    OR p_kind NOT IN ('support_requested', 'support_ended', 'business_suspended', 'business_closed', 'business_opened',
      'plan_changed', 'erasure_approved')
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

REVOKE ALL ON FUNCTION record_error(text, text), active_businesses(uuid, integer), operation_counts()
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION record_error(text, text) TO crm_app, crm_platform;
GRANT EXECUTE ON FUNCTION active_businesses(uuid, integer) TO crm_app;
GRANT EXECUTE ON FUNCTION operation_counts() TO crm_platform;
RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM crm_definer;

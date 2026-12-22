-- CreateTable
CREATE TABLE "DataKey" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "wrappedKey" TEXT NOT NULL,
    "masterKeyId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DataKey_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DataKey_businessId_version_key" ON "DataKey"("businessId", "version");

-- AddForeignKey
ALTER TABLE "DataKey" ADD CONSTRAINT "DataKey_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ---------------------------------------------------------------- security
ALTER TABLE "DataKey" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DataKey" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "DataKey"
  USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- No DELETE: without its key, a secret is lost for ever. Only the wrapping can change.
GRANT SELECT, INSERT, UPDATE ("wrappedKey", "masterKeyId", "updatedAt") ON "DataKey" TO crm_app;

-- For the rotation of the master key: the next businesses with a data key that another master key
-- wrapped. Only their ids. The tool then works on each inside withTenant().
CREATE FUNCTION businesses_to_rewrap(p_master_key_id text, p_after uuid, p_limit integer)
RETURNS TABLE ("businessId" uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT k."businessId"
  FROM public."DataKey" k
  WHERE k."masterKeyId" <> p_master_key_id AND (p_after IS NULL OR k."businessId" > p_after)
  ORDER BY k."businessId"
  LIMIT least(greatest(p_limit, 1), 100)
$$;

GRANT SELECT ("businessId", "masterKeyId") ON "DataKey" TO crm_definer;
REVOKE ALL ON FUNCTION businesses_to_rewrap(text, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION businesses_to_rewrap(text, uuid, integer) TO crm_app;
GRANT CREATE ON SCHEMA public TO crm_definer;
ALTER FUNCTION businesses_to_rewrap(text, uuid, integer) OWNER TO crm_definer;
REVOKE CREATE ON SCHEMA public FROM crm_definer;

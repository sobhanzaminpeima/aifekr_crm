-- CreateTable
CREATE TABLE "SignInCode" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "challengeHash" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "SignInCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateCount" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RateCount_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "userId" UUID NOT NULL,
    "currentBusinessId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rotatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),
    "endReason" TEXT,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SessionToken" (
    "tokenHash" TEXT NOT NULL,
    "sessionId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "firstUsedAt" TIMESTAMPTZ(3),
    "replacedAt" TIMESTAMPTZ(3),

    CONSTRAINT "SessionToken_pkey" PRIMARY KEY ("tokenHash")
);

-- CreateIndex
CREATE UNIQUE INDEX "SignInCode_challengeHash_key" ON "SignInCode"("challengeHash");

-- CreateIndex
CREATE INDEX "SignInCode_expiresAt_idx" ON "SignInCode"("expiresAt");

-- CreateIndex
CREATE INDEX "RateCount_expiresAt_idx" ON "RateCount"("expiresAt");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Session_currentBusinessId_userId_idx" ON "Session"("currentBusinessId", "userId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "SessionToken_sessionId_idx" ON "SessionToken"("sessionId");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_currentBusinessId_userId_fkey" FOREIGN KEY ("currentBusinessId", "userId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SessionToken" ADD CONSTRAINT "SessionToken_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- ---------------------------------------------------------------- rights
-- These tables belong to no business and hold only hashes of codes and tokens. The application needs
-- them before it knows who is there, so row-level security has nothing to compare with.
GRANT SELECT, INSERT, UPDATE ("attempts", "endedAt") ON "SignInCode" TO crm_app;
GRANT SELECT, INSERT, UPDATE ON "RateCount" TO crm_app;
GRANT SELECT, INSERT, UPDATE ("currentBusinessId", "lastSeenAt", "rotatedAt", "endedAt", "endReason")
  ON "Session" TO crm_app;
GRANT SELECT, INSERT, UPDATE ("firstUsedAt", "replacedAt") ON "SessionToken" TO crm_app;

-- Listed exceptions, as own_memberships: before a business is chosen, a person reads the own row in
-- "User" and the names of the businesses of the own active memberships.
CREATE POLICY own_user ON "User" FOR SELECT TO crm_app
  USING (
    "id" = nullif(current_setting('app.user_id', true), '')::uuid
    AND nullif(current_setting('app.tenant_id', true), '') IS NULL
  );
CREATE POLICY own_businesses ON "Business" FOR SELECT TO crm_app
  USING (
    nullif(current_setting('app.tenant_id', true), '') IS NULL
    AND EXISTS (
      SELECT 1 FROM "Membership" m
      WHERE m."businessId" = "Business"."id" AND m."status" = 'active'
        AND m."userId" = nullif(current_setting('app.user_id', true), '')::uuid
    )
  );

-- ---------------------------------------------------------------- crm_definer
-- The person with this phone number, who is added when new. Call it only after the code was right:
-- it is the one place where the application can find a person by number.
CREATE FUNCTION sign_in_user(p_phone text)
RETURNS TABLE ("userId" uuid, "status" public."UserStatus", "isNew" boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  added boolean;
BEGIN
  INSERT INTO public."User" ("phone") VALUES (p_phone) ON CONFLICT ("phone") DO NOTHING;
  added := FOUND;
  RETURN QUERY SELECT u."id", u."status", added FROM public."User" u WHERE u."phone" = p_phone;
END $$;

-- One small batch of rows that nobody needs any more. The time limits are fixed here. Sessions stay
-- for 30 days after their end, for questions about a stolen one. Their tokens go with them.
CREATE FUNCTION delete_old_sign_in_rows(p_limit integer) RETURNS integer
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH codes AS (
    DELETE FROM public."SignInCode" WHERE "id" IN (
      SELECT c."id" FROM public."SignInCode" c WHERE c."expiresAt" < now() - interval '1 day'
      LIMIT least(greatest(p_limit, 1), 1000)
    ) RETURNING 1
  ), counts AS (
    DELETE FROM public."RateCount" r WHERE r."key" IN (
      SELECT k."key" FROM public."RateCount" k WHERE k."expiresAt" < now() - interval '1 hour'
      LIMIT least(greatest(p_limit, 1), 1000)
    ) AND r."expiresAt" < now() - interval '1 hour' RETURNING 1
  ), sessions AS (
    DELETE FROM public."Session" WHERE "id" IN (
      SELECT s."id" FROM public."Session" s
      WHERE least(s."expiresAt", s."endedAt") < now() - interval '30 days'
      LIMIT least(greatest(p_limit, 1), 1000)
    ) RETURNING 1
  )
  SELECT greatest(
    (SELECT count(*) FROM codes), (SELECT count(*) FROM counts), (SELECT count(*) FROM sessions)
  )::integer
$$;

GRANT SELECT ("id", "phone", "status"), INSERT ("phone") ON "User" TO crm_definer;
GRANT SELECT ("id", "expiresAt"), DELETE ON "SignInCode" TO crm_definer;
GRANT SELECT ("key", "expiresAt"), DELETE ON "RateCount" TO crm_definer;
GRANT SELECT ("id", "expiresAt", "endedAt"), DELETE ON "Session" TO crm_definer;

REVOKE ALL ON FUNCTION sign_in_user(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION delete_old_sign_in_rows(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sign_in_user(text) TO crm_app;
GRANT EXECUTE ON FUNCTION delete_old_sign_in_rows(integer) TO crm_app;
GRANT CREATE ON SCHEMA public TO crm_definer;
ALTER FUNCTION sign_in_user(text) OWNER TO crm_definer;
ALTER FUNCTION delete_old_sign_in_rows(integer) OWNER TO crm_definer;
REVOKE CREATE ON SCHEMA public FROM crm_definer;

-- The people and the work of /admin, support access, and what stage 02 left open for this migration.
-- How to go back: rollback.sql beside this file. It says what is lost.
-- On existing data: only adds tables, columns of rights and stricter functions. No row is changed.

-- CreateEnum
CREATE TYPE "PlatformRole" AS ENUM ('owner', 'support', 'finance', 'technical');

-- CreateEnum
CREATE TYPE "PlatformStaffStatus" AS ENUM ('active', 'disabled');

-- CreateEnum
CREATE TYPE "PlatformStepPurpose" AS ENUM ('passkey_sign_in', 'passkey_add', 'second_factor', 'prove_again', 'setup');

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('waiting', 'approved', 'refused', 'withdrawn', 'used');

-- CreateEnum
CREATE TYPE "SupportStatus" AS ENUM ('requested', 'open', 'refused', 'withdrawn', 'ended');

-- CreateEnum
CREATE TYPE "SupportScope" AS ENUM ('read', 'write');

-- CreateEnum
CREATE TYPE "AnnouncementKind" AS ENUM ('news', 'maintenance', 'important');

-- CreateEnum
CREATE TYPE "MassActionStatus" AS ENUM ('running', 'stopped', 'done');

-- CreateEnum
CREATE TYPE "MassItemStatus" AS ENUM ('waiting', 'done', 'failed', 'skipped');

-- DropIndex
DROP INDEX "Invitation_businessId_phone_key";

-- CreateTable
CREATE TABLE "PlatformStaff" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "login" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "role" "PlatformRole" NOT NULL,
    "status" "PlatformStaffStatus" NOT NULL DEFAULT 'active',
    "isEmergency" BOOLEAN NOT NULL DEFAULT false,
    "passwordHash" TEXT,
    "createdById" UUID,
    "disabledAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformStaff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformAuthenticator" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "staffId" UUID NOT NULL,
    "secret" TEXT NOT NULL,
    "lastUsedStep" BIGINT,
    "confirmedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformAuthenticator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformRecoveryCode" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "staffId" UUID NOT NULL,
    "hash" TEXT NOT NULL,
    "usedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformRecoveryCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformPasskey" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "staffId" UUID NOT NULL,
    "credentialId" TEXT NOT NULL,
    "publicKey" BYTEA NOT NULL,
    "webauthnUserId" TEXT NOT NULL,
    "counter" BIGINT NOT NULL,
    "deviceType" TEXT NOT NULL,
    "backedUp" BOOLEAN NOT NULL,
    "transports" TEXT[],
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMPTZ(3),

    CONSTRAINT "PlatformPasskey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformDevice" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "staffId" UUID NOT NULL,
    "deviceHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformStep" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "tokenHash" TEXT NOT NULL,
    "purpose" "PlatformStepPurpose" NOT NULL,
    "staffId" UUID,
    "challenge" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "PlatformStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformSession" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "staffId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "deviceId" UUID,
    "name" TEXT,
    "address" TEXT,
    "provedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "provedWith" "ProofMeans" NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),
    "endReason" TEXT,

    CONSTRAINT "PlatformSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformRateCount" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PlatformRateCount_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "PlatformAlert" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "staffId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMPTZ(3),

    CONSTRAINT "PlatformAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformApproval" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'waiting',
    "requestedById" UUID NOT NULL,
    "decidedById" UUID,
    "decidedAt" TIMESTAMPTZ(3),
    "usedAt" TIMESTAMPTZ(3),
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportAccess" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "status" "SupportStatus" NOT NULL,
    "scope" "SupportScope" NOT NULL DEFAULT 'read',
    "hours" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "staffId" UUID,
    "staffName" TEXT,
    "decidedById" UUID,
    "decidedAt" TIMESTAMPTZ(3),
    "endsAt" TIMESTAMPTZ(3),
    "endedAt" TIMESTAMPTZ(3),
    "endedByType" "ActorType",
    "endedById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportLog" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "accessId" UUID NOT NULL,
    "staffId" UUID NOT NULL,
    "staffName" TEXT NOT NULL,
    "sessionId" UUID NOT NULL,
    "what" TEXT NOT NULL,
    "txid" BIGINT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessNote" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,

    CONSTRAINT "BusinessNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Announcement" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "kind" "AnnouncementKind" NOT NULL,
    "titleFa" TEXT NOT NULL,
    "titleEn" TEXT NOT NULL,
    "textFa" TEXT NOT NULL,
    "textEn" TEXT NOT NULL,
    "regions" "Region"[] DEFAULT ARRAY[]::"Region"[],
    "planIds" UUID[] DEFAULT ARRAY[]::UUID[],
    "ownersOnly" BOOLEAN NOT NULL DEFAULT false,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3),
    "publishedAt" TIMESTAMPTZ(3),
    "withdrawnAt" TIMESTAMPTZ(3),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnnouncementRead" (
    "businessId" UUID NOT NULL,
    "announcementId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "readAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnnouncementRead_pkey" PRIMARY KEY ("businessId","announcementId","userId")
);

-- CreateTable
CREATE TABLE "FeatureFlag" (
    "name" TEXT NOT NULL,
    "percent" INTEGER NOT NULL,
    "updatedById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeatureFlag_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "FeatureFlagChoice" (
    "businessId" UUID NOT NULL,
    "flag" TEXT NOT NULL,
    "isOn" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeatureFlagChoice_pkey" PRIMARY KEY ("businessId","flag")
);

-- CreateTable
CREATE TABLE "PlatformSetting" (
    "name" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformSetting_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "MassAction" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "action" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "total" INTEGER NOT NULL,
    "status" "MassActionStatus" NOT NULL DEFAULT 'running',
    "approvalId" UUID,
    "createdById" UUID NOT NULL,
    "stoppedById" UUID,
    "endedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MassAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MassActionItem" (
    "massActionId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "targetId" UUID NOT NULL,
    "status" "MassItemStatus" NOT NULL DEFAULT 'waiting',
    "problem" TEXT,
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "MassActionItem_pkey" PRIMARY KEY ("massActionId","position")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlatformStaff_login_key" ON "PlatformStaff"("login");

-- CreateIndex
CREATE INDEX "PlatformAuthenticator_staffId_idx" ON "PlatformAuthenticator"("staffId");

-- CreateIndex
CREATE INDEX "PlatformRecoveryCode_staffId_idx" ON "PlatformRecoveryCode"("staffId");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformPasskey_credentialId_key" ON "PlatformPasskey"("credentialId");

-- CreateIndex
CREATE INDEX "PlatformPasskey_staffId_idx" ON "PlatformPasskey"("staffId");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformDevice_staffId_deviceHash_key" ON "PlatformDevice"("staffId", "deviceHash");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformStep_tokenHash_key" ON "PlatformStep"("tokenHash");

-- CreateIndex
CREATE INDEX "PlatformStep_staffId_idx" ON "PlatformStep"("staffId");

-- CreateIndex
CREATE INDEX "PlatformStep_expiresAt_idx" ON "PlatformStep"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformSession_tokenHash_key" ON "PlatformSession"("tokenHash");

-- CreateIndex
CREATE INDEX "PlatformSession_staffId_idx" ON "PlatformSession"("staffId");

-- CreateIndex
CREATE INDEX "PlatformSession_deviceId_idx" ON "PlatformSession"("deviceId");

-- CreateIndex
CREATE INDEX "PlatformSession_expiresAt_idx" ON "PlatformSession"("expiresAt");

-- CreateIndex
CREATE INDEX "PlatformRateCount_expiresAt_idx" ON "PlatformRateCount"("expiresAt");

-- CreateIndex
CREATE INDEX "PlatformAlert_staffId_createdAt_idx" ON "PlatformAlert"("staffId", "createdAt");

-- CreateIndex
CREATE INDEX "PlatformApproval_status_expiresAt_idx" ON "PlatformApproval"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "PlatformApproval_requestedById_idx" ON "PlatformApproval"("requestedById");

-- CreateIndex
CREATE INDEX "PlatformApproval_decidedById_idx" ON "PlatformApproval"("decidedById");

-- CreateIndex
CREATE INDEX "SupportAccess_businessId_status_idx" ON "SupportAccess"("businessId", "status");

-- CreateIndex
CREATE INDEX "SupportAccess_staffId_status_idx" ON "SupportAccess"("staffId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "SupportAccess_businessId_id_key" ON "SupportAccess"("businessId", "id");

-- CreateIndex
CREATE INDEX "SupportLog_businessId_createdAt_idx" ON "SupportLog"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "SupportLog_businessId_txid_idx" ON "SupportLog"("businessId", "txid");

-- CreateIndex
CREATE INDEX "SupportLog_businessId_accessId_idx" ON "SupportLog"("businessId", "accessId");

-- CreateIndex
CREATE INDEX "BusinessNote_businessId_createdAt_idx" ON "BusinessNote"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "Announcement_startsAt_idx" ON "Announcement"("startsAt");

-- CreateIndex
CREATE INDEX "AnnouncementRead_announcementId_idx" ON "AnnouncementRead"("announcementId");

-- CreateIndex
CREATE INDEX "MassAction_createdAt_idx" ON "MassAction"("createdAt");

-- CreateIndex
CREATE INDEX "MassAction_createdById_idx" ON "MassAction"("createdById");

-- CreateIndex
CREATE INDEX "MassAction_approvalId_idx" ON "MassAction"("approvalId");

-- CreateIndex
CREATE INDEX "MassActionItem_massActionId_status_position_idx" ON "MassActionItem"("massActionId", "status", "position");

-- CreateIndex
CREATE UNIQUE INDEX "MassActionItem_massActionId_targetId_key" ON "MassActionItem"("massActionId", "targetId");

-- CreateIndex
CREATE INDEX "Invitation_businessId_phone_idx" ON "Invitation"("businessId", "phone");

-- CreateIndex
CREATE INDEX "PlatformAuditLog_actorId_createdAt_idx" ON "PlatformAuditLog"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "PlatformAuditLog_targetType_targetId_createdAt_idx" ON "PlatformAuditLog"("targetType", "targetId", "createdAt");

-- AddForeignKey
ALTER TABLE "PlatformAuthenticator" ADD CONSTRAINT "PlatformAuthenticator_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "PlatformStaff"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PlatformRecoveryCode" ADD CONSTRAINT "PlatformRecoveryCode_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "PlatformStaff"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PlatformPasskey" ADD CONSTRAINT "PlatformPasskey_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "PlatformStaff"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PlatformDevice" ADD CONSTRAINT "PlatformDevice_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "PlatformStaff"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PlatformStep" ADD CONSTRAINT "PlatformStep_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "PlatformStaff"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PlatformSession" ADD CONSTRAINT "PlatformSession_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "PlatformStaff"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PlatformSession" ADD CONSTRAINT "PlatformSession_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "PlatformDevice"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PlatformAlert" ADD CONSTRAINT "PlatformAlert_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "PlatformStaff"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PlatformApproval" ADD CONSTRAINT "PlatformApproval_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "PlatformStaff"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PlatformApproval" ADD CONSTRAINT "PlatformApproval_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "PlatformStaff"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SupportAccess" ADD CONSTRAINT "SupportAccess_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SupportAccess" ADD CONSTRAINT "SupportAccess_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "PlatformStaff"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SupportLog" ADD CONSTRAINT "SupportLog_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SupportLog" ADD CONSTRAINT "SupportLog_businessId_accessId_fkey" FOREIGN KEY ("businessId", "accessId") REFERENCES "SupportAccess"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BusinessNote" ADD CONSTRAINT "BusinessNote_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BusinessNote" ADD CONSTRAINT "BusinessNote_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "PlatformStaff"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AnnouncementRead" ADD CONSTRAINT "AnnouncementRead_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AnnouncementRead" ADD CONSTRAINT "AnnouncementRead_businessId_userId_fkey" FOREIGN KEY ("businessId", "userId") REFERENCES "Membership"("businessId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "FeatureFlagChoice" ADD CONSTRAINT "FeatureFlagChoice_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MassAction" ADD CONSTRAINT "MassAction_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "PlatformStaff"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MassAction" ADD CONSTRAINT "MassAction_approvalId_fkey" FOREIGN KEY ("approvalId") REFERENCES "PlatformApproval"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MassActionItem" ADD CONSTRAINT "MassActionItem_massActionId_fkey" FOREIGN KEY ("massActionId") REFERENCES "MassAction"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- ---------------------------------------------------------------- checks
-- One waiting invitation for each number. The older ones stay as they were.
CREATE UNIQUE INDEX "Invitation_one_waiting" ON "Invitation" ("businessId", "phone")
  WHERE "status" = 'waiting';

ALTER TABLE "PlatformStaff"
  ADD CONSTRAINT "PlatformStaff_login" CHECK ("login" ~ '^[a-z][a-z0-9.-]{2,39}$'),
  ADD CONSTRAINT "PlatformStaff_phone_is_e164" CHECK ("phone" ~ '^\+[1-9][0-9]{6,14}$'),
  ADD CONSTRAINT "PlatformStaff_disabled" CHECK (("status" = 'disabled') = ("disabledAt" IS NOT NULL)),
  -- Nobody can sign in to it by the usual way, and it is worth something only as an owner.
  ADD CONSTRAINT "PlatformStaff_emergency"
    CHECK (NOT "isEmergency" OR ("role" = 'owner' AND "passwordHash" IS NULL));
CREATE UNIQUE INDEX "PlatformStaff_one_emergency" ON "PlatformStaff" ("isEmergency")
  WHERE "isEmergency" AND "status" = 'active';
CREATE UNIQUE INDEX "PlatformAuthenticator_one_confirmed" ON "PlatformAuthenticator" ("staffId")
  WHERE "confirmedAt" IS NOT NULL;
-- SMS is never enough here, and a password alone neither: a session names the stronger proof.
ALTER TABLE "PlatformSession"
  ADD CONSTRAINT "PlatformSession_proof"
    CHECK ("provedWith" IN ('passkey', 'authenticator', 'recovery_code')),
  ADD CONSTRAINT "PlatformSession_is_short"
    CHECK ("expiresAt" <= "createdAt" + interval '12 hours 1 minute');
ALTER TABLE "PlatformStep" ADD CONSTRAINT "PlatformStep_person"
  CHECK ("purpose" = 'passkey_sign_in' OR "staffId" IS NOT NULL);
ALTER TABLE "PlatformApproval"
  ADD CONSTRAINT "PlatformApproval_second_person" CHECK ("decidedById" <> "requestedById"),
  ADD CONSTRAINT "PlatformApproval_decided" CHECK (
    ("status" NOT IN ('approved', 'refused', 'used')) OR ("decidedById" IS NOT NULL AND "decidedAt" IS NOT NULL)
  ),
  ADD CONSTRAINT "PlatformApproval_used" CHECK (("status" = 'used') = ("usedAt" IS NOT NULL)),
  ADD CONSTRAINT "PlatformApproval_reason" CHECK (length("reason") BETWEEN 3 AND 500);

ALTER TABLE "SupportAccess"
  ADD CONSTRAINT "SupportAccess_hours" CHECK ("hours" BETWEEN 1 AND 72),
  ADD CONSTRAINT "SupportAccess_reason" CHECK (length("reason") BETWEEN 3 AND 500),
  ADD CONSTRAINT "SupportAccess_person" CHECK (("staffId" IS NULL) = ("staffName" IS NULL)),
  ADD CONSTRAINT "SupportAccess_open" CHECK (
    ("status" IN ('open', 'ended')) = ("endsAt" IS NOT NULL)
    AND ("status" NOT IN ('open', 'ended', 'refused') OR ("decidedById" IS NOT NULL AND "decidedAt" IS NOT NULL))
  ),
  ADD CONSTRAINT "SupportAccess_ended" CHECK (
    ("status" IN ('ended', 'withdrawn', 'refused')) = ("endedAt" IS NOT NULL)
  );
ALTER TABLE "SupportLog" ADD CONSTRAINT "SupportLog_what" CHECK (length("what") BETWEEN 1 AND 200);
ALTER TABLE "BusinessNote" ADD CONSTRAINT "BusinessNote_text" CHECK (length("text") BETWEEN 1 AND 4000);
ALTER TABLE "Announcement"
  -- An empty audience is everybody, an unknown one would be nobody.
  ADD CONSTRAINT "Announcement_audience" CHECK ("regions" IS NOT NULL AND "planIds" IS NOT NULL),
  ADD CONSTRAINT "Announcement_time" CHECK ("endsAt" > "startsAt"),
  ADD CONSTRAINT "Announcement_withdrawn" CHECK ("withdrawnAt" IS NULL OR "publishedAt" IS NOT NULL);
ALTER TABLE "FeatureFlag"
  ADD CONSTRAINT "FeatureFlag_name" CHECK ("name" ~ '^[a-z][a-z_.]{1,59}$'),
  ADD CONSTRAINT "FeatureFlag_percent" CHECK ("percent" BETWEEN 0 AND 100);
ALTER TABLE "FeatureFlagChoice" ADD CONSTRAINT "FeatureFlagChoice_flag" CHECK ("flag" ~ '^[a-z][a-z_.]{1,59}$');
ALTER TABLE "PlatformSetting" ADD CONSTRAINT "PlatformSetting_name" CHECK ("name" ~ '^[a-z][a-z_.]{1,59}$');
ALTER TABLE "MassAction"
  ADD CONSTRAINT "MassAction_total" CHECK ("total" > 0),
  ADD CONSTRAINT "MassAction_ended" CHECK (("status" = 'running') = ("endedAt" IS NULL)),
  ADD CONSTRAINT "MassAction_stopped" CHECK (("status" = 'stopped') = ("stoppedById" IS NOT NULL));
ALTER TABLE "MassActionItem" ADD CONSTRAINT "MassActionItem_ended"
  CHECK (("status" = 'waiting') = ("endedAt" IS NULL));

-- ---------------------------------------------------------------- row-level security
-- tenant_isolation, as everywhere. `platform_reads` lets crm_platform see the rows of all businesses in
-- the few tables of account and usage information.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['SupportAccess', 'SupportLog', 'BusinessNote', 'AnnouncementRead',
    'FeatureFlagChoice'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($policy$CREATE POLICY tenant_isolation ON %I
      USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)$policy$, t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['Business', 'Subscription', 'SubscriptionLimit', 'ModuleSwitch',
    'SupportAccess', 'SupportLog', 'BusinessNote', 'AnnouncementRead', 'FeatureFlagChoice'] LOOP
    EXECUTE format('CREATE POLICY platform_reads ON %I FOR SELECT TO crm_platform USING (true)', t);
  END LOOP;
END $$;

ALTER TABLE "Announcement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Announcement" FORCE ROW LEVEL SECURITY;
CREATE POLICY platform_works ON "Announcement" TO crm_platform USING (true) WITH CHECK (true);
-- "Business" and "Subscription" show here only the row of the context.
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

-- ---------------------------------------------------------------- rights
-- The application: its own side of support access, announcements, and what is switched on.
GRANT SELECT, INSERT ("businessId", "status", "scope", "hours", "reason", "decidedById",
  "createdAt", "updatedAt"),
  UPDATE ("status", "scope", "hours", "decidedById", "endedAt", "endedByType", "endedById", "updatedAt")
  ON "SupportAccess" TO crm_app;
GRANT SELECT ON "SupportLog", "FeatureFlag", "FeatureFlagChoice", "PlatformSetting", "Announcement"
  TO crm_app;
GRANT SELECT, INSERT ON "AnnouncementRead" TO crm_app;

-- The platform about its own people.
GRANT SELECT, INSERT,
  UPDATE ("name", "phone", "role", "status", "passwordHash", "disabledAt", "updatedAt")
  ON "PlatformStaff" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("lastUsedStep", "confirmedAt"), DELETE ON "PlatformAuthenticator" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("usedAt"), DELETE ON "PlatformRecoveryCode" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("counter", "backedUp", "name", "lastUsedAt"), DELETE
  ON "PlatformPasskey" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("name", "lastSeenAt") ON "PlatformDevice" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("staffId", "attempts", "endedAt") ON "PlatformStep" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("provedAt", "provedWith", "lastSeenAt", "endedAt", "endReason")
  ON "PlatformSession" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("count", "expiresAt") ON "PlatformRateCount" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("readAt") ON "PlatformAlert" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("status", "decidedById", "decidedAt", "usedAt")
  ON "PlatformApproval" TO crm_platform;
-- For the secret of an authenticator app. A key alone opens nothing: it is wrapped with the master key,
-- and crm_platform cannot read the secrets of a person.
GRANT SELECT, INSERT ON "PlatformDataKey" TO crm_platform;

-- The platform about businesses: account and usage. Nothing a business wrote or keeps.
GRANT SELECT, UPDATE ("status", "updatedAt") ON "Business" TO crm_platform;
GRANT SELECT, UPDATE ("planId", "planPriceId", "status", "startedAt", "endsAt", "updatedAt")
  ON "Subscription" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("value", "updatedAt"), DELETE ON "SubscriptionLimit" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("isOn", "updatedAt") ON "ModuleSwitch" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("isOn", "updatedAt"), DELETE ON "FeatureFlagChoice" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("deletedAt", "deletedById") ON "BusinessNote" TO crm_platform;
GRANT SELECT ON "SupportAccess", "SupportLog", "AnnouncementRead" TO crm_platform;
-- What the platform does to a business is also in the log of that business. It cannot read it.
GRANT INSERT ON "AuditLog" TO crm_platform;

GRANT SELECT, INSERT, UPDATE ("kind", "titleFa", "titleEn", "textFa", "textEn", "regions", "planIds",
  "ownersOnly", "startsAt", "endsAt", "publishedAt", "withdrawnAt", "updatedAt")
  ON "Announcement" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("percent", "updatedById", "updatedAt") ON "FeatureFlag" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("value", "updatedById", "updatedAt") ON "PlatformSetting" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("status", "stoppedById", "endedAt", "updatedAt") ON "MassAction" TO crm_platform;
GRANT SELECT, INSERT, UPDATE ("status", "problem", "endedAt") ON "MassActionItem" TO crm_platform;

-- ---------------------------------------------------------------- crm_definer
GRANT SELECT ("name", "region", "industry", "createdAt"), UPDATE ("updatedAt") ON "Business" TO crm_definer;
GRANT SELECT ("createdAt"), UPDATE ("status") ON "User" TO crm_definer;
GRANT SELECT ("role") ON "Membership" TO crm_definer;
GRANT SELECT ("userId", "currentBusinessId", "lastSeenAt"), UPDATE ("endedAt", "endReason")
  ON "Session" TO crm_definer;
GRANT SELECT ("businessId", "planId", "status", "endsAt") ON "Subscription" TO crm_definer;
GRANT SELECT ("code") ON "Plan" TO crm_definer;
GRANT UPDATE ("readyAt") ON "PhoneChange" TO crm_definer;
GRANT INSERT ("businessId", "actorType", "actorId", "action", "targetType", "targetId", "after")
  ON "AuditLog" TO crm_definer;
GRANT SELECT ("id", "name", "role", "status", "isEmergency") ON "PlatformStaff" TO crm_definer;
GRANT SELECT ("id", "staffId", "endedAt", "expiresAt"), DELETE ON "PlatformSession" TO crm_definer;
GRANT SELECT ("id", "expiresAt"), DELETE ON "PlatformStep" TO crm_definer;
GRANT SELECT ("key", "expiresAt"), DELETE ON "PlatformRateCount" TO crm_definer;
GRANT SELECT, INSERT, UPDATE ("status", "staffId", "staffName", "endedAt", "endedByType", "endedById",
  "updatedAt") ON "SupportAccess" TO crm_definer;
GRANT SELECT, INSERT ON "SupportLog" TO crm_definer;
GRANT INSERT ("staffId", "kind", "data") ON "PlatformAlert" TO crm_definer;

-- ---------------------------------------------------------------- the people of the platform
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON "SupportLog"
  FOR EACH STATEMENT EXECUTE FUNCTION refuse_change();

-- Who of the platform acts in this transaction. Only somebody whose account is open.
CREATE FUNCTION acting_staff() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s."id" FROM public."PlatformStaff" s
  WHERE s."id" = nullif(current_setting('app.staff_id', true), '')::uuid AND s."status" = 'active'
$$;

-- Only an active owner adds somebody, changes a role, or opens and closes an account. The very first
-- person is the exception: an owner, while the table is empty. Every such change waits for the one
-- before it, so two first owners at once are not possible, and one active owner always stays.
CREATE FUNCTION platform_staff_rules() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Staff change only in read committed transactions';
  END IF;
  PERFORM pg_advisory_xact_lock(727001);
  IF TG_OP = 'INSERT' AND NOT EXISTS (SELECT FROM public."PlatformStaff") THEN
    IF NEW."role" <> 'owner' OR NEW."isEmergency" OR NEW."status" <> 'active' THEN
      RAISE EXCEPTION 'The first person of the platform is an owner'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT FROM public."PlatformStaff" s
    WHERE s."id" = public.acting_staff() AND s."role" = 'owner')
  THEN
    RAISE EXCEPTION 'Only an owner of the platform changes its people'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD."role" = 'owner' AND OLD."status" = 'active' AND NOT OLD."isEmergency"
    AND (NEW."role" <> 'owner' OR NEW."status" <> 'active')
    AND NOT EXISTS (SELECT FROM public."PlatformStaff" s WHERE s."id" <> OLD."id"
      AND s."role" = 'owner' AND s."status" = 'active' AND NOT s."isEmergency")
  THEN
    RAISE EXCEPTION 'last_platform_owner: the platform needs an active owner' USING ERRCODE = 'CRM03';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER staff_is_added BEFORE INSERT ON "PlatformStaff"
  FOR EACH ROW EXECUTE FUNCTION platform_staff_rules();
CREATE TRIGGER staff_changes BEFORE UPDATE OF "role", "status" ON "PlatformStaff"
  FOR EACH ROW WHEN (OLD."role" <> NEW."role" OR OLD."status" <> NEW."status")
  EXECUTE FUNCTION platform_staff_rules();

-- Is there somebody else who could look at a dangerous action? The emergency account does not count.
CREATE FUNCTION second_person_exists() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM public."PlatformStaff" s
    WHERE s."status" = 'active' AND NOT s."isEmergency"
      AND s."id" IS DISTINCT FROM nullif(current_setting('app.staff_id', true), '')::uuid)
$$;

-- waiting -> approved, refused or withdrawn; approved -> used or withdrawn. Nothing goes back. The one
-- who decides is the person of the transaction, never a name that the program gives.
CREATE FUNCTION platform_approval_rules() RETURNS trigger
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
      me = OLD."requestedById"
    WHEN OLD."status" = 'approved' AND NEW."status" = 'used' THEN
      me = OLD."requestedById" AND OLD."expiresAt" > clock_timestamp()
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
CREATE TRIGGER approval_rules BEFORE INSERT OR UPDATE ON "PlatformApproval"
  FOR EACH ROW EXECUTE FUNCTION platform_approval_rules();

-- For the worker. Counters and steps after a day, ended sessions after 90 days.
CREATE FUNCTION delete_old_platform_rows(p_limit integer) RETURNS integer
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH steps AS (
    DELETE FROM public."PlatformStep" WHERE "id" IN (
      SELECT s."id" FROM public."PlatformStep" s WHERE s."expiresAt" < now() - interval '1 day'
      LIMIT least(greatest(p_limit, 1), 1000)
    ) RETURNING 1
  ), counts AS (
    DELETE FROM public."PlatformRateCount" WHERE "key" IN (
      SELECT c."key" FROM public."PlatformRateCount" c WHERE c."expiresAt" < now() - interval '1 day'
      LIMIT least(greatest(p_limit, 1), 1000)
    ) RETURNING 1
  ), sessions AS (
    DELETE FROM public."PlatformSession" WHERE "id" IN (
      SELECT s."id" FROM public."PlatformSession" s WHERE s."expiresAt" < now() - interval '90 days'
      LIMIT least(greatest(p_limit, 1), 1000)
    ) RETURNING 1
  )
  SELECT greatest(
    (SELECT count(*) FROM steps), (SELECT count(*) FROM counts), (SELECT count(*) FROM sessions)
  )::integer
$$;

-- ---------------------------------------------------------------- businesses and accounts
-- After the usual lock of the business (see keep_active_owner): somebody who owns it can still sign in.
-- A business that never had an owner is not the matter of this check.
CREATE FUNCTION require_active_owner(p_business uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Owners change only in read committed transactions';
  END IF;
  PERFORM 1 FROM public."Business" b WHERE b."id" = p_business FOR NO KEY UPDATE;
  IF EXISTS (SELECT FROM public."Membership" m
      WHERE m."businessId" = p_business AND m."role" = 'owner' AND m."status" = 'active')
    AND NOT EXISTS (SELECT FROM public."Membership" m JOIN public."User" u ON u."id" = m."userId"
      WHERE m."businessId" = p_business AND m."role" = 'owner' AND m."status" = 'active'
        AND u."status" = 'active')
  THEN
    RAISE EXCEPTION 'last_owner: a business needs an active owner' USING ERRCODE = 'CRM01';
  END IF;
END $$;

-- The account of the last owner of an active business does not close. First another owner, or the
-- business is suspended. Such a business opens again only when an owner can sign in.
CREATE FUNCTION account_closes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  b uuid;
BEGIN
  FOR b IN SELECT x."id" FROM public."Business" x JOIN public."Membership" m ON m."businessId" = x."id"
    WHERE m."userId" = NEW."id" AND m."role" = 'owner' AND m."status" = 'active'
    ORDER BY x."id" FOR NO KEY UPDATE OF x
  LOOP
    -- The status as it is after the lock.
    IF EXISTS (SELECT FROM public."Business" x WHERE x."id" = b AND x."status" = 'active') THEN
      PERFORM public.require_active_owner(b);
    END IF;
  END LOOP;
  RETURN NULL;
END $$;
CREATE TRIGGER account_closes AFTER UPDATE OF "status" ON "User"
  FOR EACH ROW WHEN (OLD."status" = 'active' AND NEW."status" <> 'active')
  EXECUTE FUNCTION account_closes();

CREATE FUNCTION business_opens() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM public.require_active_owner(NEW."id");
  RETURN NULL;
END $$;
CREATE TRIGGER business_opens AFTER UPDATE OF "status" ON "Business"
  FOR EACH ROW WHEN (OLD."status" <> 'active' AND NEW."status" = 'active')
  EXECUTE FUNCTION business_opens();

-- Closes or opens the account of a person. A closed one loses every session in the same moment, and the
-- sessions stay ended when it opens again. False: it was so already, or there is nobody.
CREATE FUNCTION set_account_status(p_user uuid, p_status public."UserStatus") RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public.acting_staff() IS NULL THEN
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
  RETURN true;
END $$;

-- The list of /admin, newest first: account and usage only. The search looks at the name of the
-- business, its id, and the name and number of an owner. p_before: the last id of the page before.
CREATE FUNCTION platform_businesses(
  p_search text, p_status public."BusinessStatus", p_plan uuid, p_before uuid, p_limit integer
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

-- Whom to call about a business: its active owners, and nobody else of it.
CREATE FUNCTION business_owners(p_business uuid)
RETURNS TABLE ("userId" uuid, "name" text, "phone" text, "status" public."UserStatus")
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT u."id", u."name", u."phone", u."status"
  FROM public."Membership" m JOIN public."User" u ON u."id" = m."userId"
  WHERE m."businessId" = p_business AND m."role" = 'owner' AND m."status" = 'active'
  ORDER BY m."id"
$$;

-- One person by the exact number, for closing and opening an account.
CREATE FUNCTION platform_account(p_phone text)
RETURNS TABLE ("userId" uuid, "name" text, "status" public."UserStatus", "createdAt" timestamptz,
  "businesses" integer, "owns" integer, "lastSeenAt" timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT u."id", u."name", u."status", u."createdAt", count(m."id")::int,
    (count(m."id") FILTER (WHERE m."role" = 'owner'))::int,
    (SELECT max(x."lastSeenAt") FROM public."Session" x WHERE x."userId" = u."id")
  FROM public."User" u
  LEFT JOIN public."Membership" m ON m."userId" = u."id" AND m."status" = 'active'
  WHERE u."phone" = p_phone
  GROUP BY u."id"
$$;

-- The rows of a new business. No right for anybody: only the two functions below use it.
CREATE FUNCTION add_business(
  p_user uuid, p_name text, p_region public."Region", p_industry text, p_branch text,
  p_actor public."ActorType", p_actor_id text
) RETURNS TABLE ("membershipId" uuid, "branchId" uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE
  tenant uuid := nullif(current_setting('app.tenant_id', true), '')::uuid;
  member uuid;
  branch uuid;
BEGIN
  IF tenant IS NULL
    OR NOT EXISTS (SELECT FROM public."User" u WHERE u."id" = p_user AND u."status" = 'active')
  THEN
    RAISE EXCEPTION 'A business needs a context and an active person'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO public."Business" ("id", "name", "region", "industry")
    VALUES (tenant, p_name, p_region, p_industry);
  INSERT INTO public."Membership" ("businessId", "userId", "role")
    VALUES (tenant, p_user, 'owner') RETURNING "id" INTO member;
  INSERT INTO public."Branch" ("businessId", "name", "createdByType", "createdById")
    VALUES (tenant, p_branch, p_actor, p_actor_id) RETURNING "id" INTO branch;
  INSERT INTO public."Subscription" ("businessId", "planId")
    SELECT tenant, p."id" FROM public."Plan" p WHERE p."isDefault";
  IF NOT FOUND THEN
    RAISE EXCEPTION 'There is no default plan';
  END IF;
  RETURN QUERY SELECT member, branch;
END $$;

-- /admin makes a business for the person with this number, who then finds it after the sign-in. The
-- person is added when nobody has the number. Without the limit of create_business().
CREATE FUNCTION platform_create_business(
  p_phone text, p_owner text, p_name text, p_region public."Region", p_industry text, p_branch text
) RETURNS TABLE ("userId" uuid, "membershipId" uuid, "branchId" uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE
  me uuid := public.acting_staff();
  person uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Only the platform does this' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT x."userId" INTO person FROM public.sign_in_user(p_phone) x;
  UPDATE public."User" SET "name" = p_owner, "updatedAt" = clock_timestamp()
  WHERE "id" = person AND "name" IS NULL;
  RETURN QUERY SELECT person, a."membershipId", a."branchId" FROM public.add_business(
    person, p_name, p_region, p_industry, p_branch, 'support', me::text) a;
END $$;

-- Tells the owners of a business what the platform did or wants, in the transaction of it.
CREATE FUNCTION alert_owners(p_business uuid, p_kind text, p_data jsonb) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  told integer;
BEGIN
  IF public.acting_staff() IS NULL
    OR p_kind NOT IN ('support_requested', 'support_ended', 'business_suspended', 'business_opened',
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

-- ---------------------------------------------------------------- support access
-- What may happen to a row, whoever asks. The time and the end come from here.
CREATE FUNCTION support_access_rules() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD."status" = 'open' AND NEW."status" = 'open' THEN
      -- Only somebody takes one that nobody has yet.
      IF OLD."staffId" IS NOT NULL OR (NEW."scope", NEW."hours", NEW."reason", NEW."decidedById",
        NEW."endedAt") IS DISTINCT FROM (OLD."scope", OLD."hours", OLD."reason", OLD."decidedById",
        OLD."endedAt")
      THEN
        RAISE EXCEPTION 'An open support access does not change' USING ERRCODE = 'insufficient_privilege';
      END IF;
      RETURN NEW;
    ELSIF OLD."status" = 'open' AND NEW."status" = 'ended' THEN
      NEW."scope" := OLD."scope";
      NEW."hours" := OLD."hours";
      NEW."decidedById" := OLD."decidedById";
      NEW."endedAt" := clock_timestamp();
      RETURN NEW;
    ELSIF OLD."status" = 'requested' AND NEW."status" = 'withdrawn' THEN
      NEW."endedAt" := clock_timestamp();
      RETURN NEW;
    ELSIF NOT (OLD."status" = 'requested' AND NEW."status" IN ('open', 'refused')) THEN
      RAISE EXCEPTION 'This support access cannot change like that'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSIF NEW."status" = 'requested' THEN
    RETURN NEW;
  ELSIF NEW."status" <> 'open' THEN
    RAISE EXCEPTION 'A support access begins open or as a request' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Opened or refused: by an active owner of this active business.
  IF NOT EXISTS (SELECT FROM public."Membership" m
    JOIN public."User" u ON u."id" = m."userId" JOIN public."Business" b ON b."id" = m."businessId"
    WHERE m."businessId" = NEW."businessId" AND m."userId" = NEW."decidedById" AND m."role" = 'owner'
      AND m."status" = 'active' AND u."status" = 'active' AND b."status" = 'active')
  THEN
    RAISE EXCEPTION 'Only an active owner opens or refuses support access'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  NEW."decidedAt" := clock_timestamp();
  IF NEW."status" = 'open' THEN
    NEW."endsAt" := NEW."decidedAt" + make_interval(hours => NEW."hours");
  ELSE
    NEW."endedAt" := NEW."decidedAt";
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER support_access_rules BEFORE INSERT OR UPDATE ON "SupportAccess"
  FOR EACH ROW EXECUTE FUNCTION support_access_rules();

-- Tells our people that an owner opened it: who asked, or everybody who may take it. The application
-- cannot write to them itself.
CREATE FUNCTION support_access_opened() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO public."PlatformAlert" ("staffId", "kind", "data")
    SELECT s."id", 'support_opened', jsonb_build_object('business', b."name")
    FROM public."PlatformStaff" s, public."Business" b
    WHERE b."id" = NEW."businessId" AND s."status" = 'active' AND NOT s."isEmergency"
      AND CASE WHEN NEW."staffId" IS NULL THEN s."role" IN ('owner', 'support')
        ELSE s."id" = NEW."staffId" END;
  RETURN NULL;
END $$;
CREATE TRIGGER support_access_begins_open AFTER INSERT ON "SupportAccess"
  FOR EACH ROW WHEN (NEW."status" = 'open') EXECUTE FUNCTION support_access_opened();
CREATE TRIGGER support_access_opens AFTER UPDATE ON "SupportAccess"
  FOR EACH ROW WHEN (OLD."status" <> 'open' AND NEW."status" = 'open')
  EXECUTE FUNCTION support_access_opened();

-- The person of the transaction asks the owners. Not twice while one waits.
CREATE FUNCTION request_support(
  p_business uuid, p_scope public."SupportScope", p_hours integer, p_reason text
) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  me uuid := public.acting_staff();
  my_name text;
  made uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Only the platform asks for support access' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM 1 FROM public."Business" b WHERE b."id" = p_business AND b."status" = 'active'
  FOR NO KEY UPDATE;
  IF NOT FOUND OR EXISTS (SELECT FROM public."SupportAccess" a
    WHERE a."businessId" = p_business AND a."staffId" = me AND a."status" = 'requested')
  THEN
    RETURN NULL;
  END IF;
  SELECT s."name" INTO my_name FROM public."PlatformStaff" s WHERE s."id" = me;
  INSERT INTO public."SupportAccess"
    ("businessId", "status", "scope", "hours", "reason", "staffId", "staffName")
  VALUES (p_business, 'requested', p_scope, p_hours, p_reason, me, my_name) RETURNING "id" INTO made;
  INSERT INTO public."AuditLog"
    ("businessId", "actorType", "actorId", "action", "targetType", "targetId", "after")
  VALUES (p_business, 'support', me::text, 'support_access.request', 'SupportAccess', made::text,
    jsonb_build_object('person', my_name, 'scope', p_scope, 'hours', p_hours, 'reason', p_reason));
  PERFORM public.alert_owners(p_business, 'support_requested', jsonb_build_object('person', my_name));
  RETURN made;
END $$;

-- The person of the transaction takes an access that an owner opened for whoever helps. Only one can.
CREATE FUNCTION take_support(p_access uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  me uuid := public.acting_staff();
  my_name text;
  business uuid;
BEGIN
  SELECT s."name" INTO my_name FROM public."PlatformStaff" s WHERE s."id" = me;
  UPDATE public."SupportAccess" SET "staffId" = me, "staffName" = my_name, "updatedAt" = clock_timestamp()
  WHERE "id" = p_access AND me IS NOT NULL AND "status" = 'open' AND "staffId" IS NULL
    AND "endsAt" > clock_timestamp()
  RETURNING "businessId" INTO business;
  IF business IS NULL THEN
    RETURN false;
  END IF;
  INSERT INTO public."AuditLog"
    ("businessId", "actorType", "actorId", "action", "targetType", "targetId", "after")
  VALUES (business, 'support', me::text, 'support_access.take', 'SupportAccess', p_access::text,
    jsonb_build_object('person', my_name));
  RETURN true;
END $$;

-- The platform gives an access back early, or takes a request back. Whose it is, the caller checks.
CREATE FUNCTION end_support(p_access uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  me uuid := public.acting_staff();
  business uuid;
  result public."SupportStatus";
BEGIN
  UPDATE public."SupportAccess" SET
    "status" = CASE "status" WHEN 'open' THEN 'ended' ELSE 'withdrawn' END::public."SupportStatus",
    "endedByType" = 'support', "endedById" = me::text, "updatedAt" = clock_timestamp()
  WHERE "id" = p_access AND me IS NOT NULL AND "status" IN ('open', 'requested')
  RETURNING "businessId", "status" INTO business, result;
  IF business IS NULL THEN
    RETURN false;
  END IF;
  INSERT INTO public."AuditLog"
    ("businessId", "actorType", "actorId", "action", "targetType", "targetId", "after")
  VALUES (business, 'support', me::text, 'support_access.end', 'SupportAccess', p_access::text,
    jsonb_build_object('status', result));
  RETURN true;
END $$;

-- Opens the business of this access for the rest of this transaction, and writes that into its log.
-- No row: not open, over, of somebody else, or the session of /admin has ended.
CREATE FUNCTION enter_support(p_access uuid, p_session uuid, p_what text)
RETURNS TABLE ("businessId" uuid, "businessName" text, "scope" public."SupportScope", "endsAt" timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE
  a public."SupportAccess"%ROWTYPE;
BEGIN
  SELECT x.* INTO a FROM public."SupportAccess" x
  JOIN public."PlatformSession" s ON s."id" = p_session AND s."staffId" = x."staffId"
  WHERE x."id" = p_access AND x."staffId" = public.acting_staff() AND x."status" = 'open'
    AND x."endsAt" > clock_timestamp() AND s."endedAt" IS NULL AND s."expiresAt" > clock_timestamp();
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
CREATE FUNCTION support_open(p_write boolean) RETURNS boolean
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
  )
$$;

-- For later migrations, one line for each new table of a business that support may see:
--   SELECT allow_support('"Contact"');
-- crm_platform then reads the table, but only inside enter_support(). The policy is restrictive: it can
-- only take away from tenant_isolation, never add. A table without this line stays closed. A table that
-- support may also change, with a grant of the scope "write", gets its INSERT and UPDATE rights beside it.
CREATE FUNCTION allow_support(p_table regclass) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  EXECUTE format('CREATE POLICY support_only ON %s AS RESTRICTIVE TO crm_platform '
    'USING ((SELECT public.support_open(false))) WITH CHECK ((SELECT public.support_open(true)))', p_table);
  EXECUTE format('GRANT SELECT ON %s TO crm_platform', p_table);
END $$;
REVOKE ALL ON FUNCTION allow_support(regclass) FROM PUBLIC;

-- ---------------------------------------------------------------- a new phone number of an owner
-- 24 hours for everybody (PhoneChange_waits), and 72 for somebody who owns an active business. In the
-- same words for the insert and for the moment of the change, because one can become an owner between.
CREATE FUNCTION owns_a_business(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM public."Membership" m
    WHERE m."userId" = p_user AND m."role" = 'owner' AND m."status" = 'active')
$$;
CREATE FUNCTION waits_for_owner() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW."readyAt" < NEW."createdAt" + interval '72 hours' AND public.owns_a_business(NEW."userId") THEN
    RAISE EXCEPTION 'PhoneChange_waits_for_owner: an owner waits 72 hours'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'PhoneChange_waits_for_owner';
  END IF;
  RETURN NEW;
END $$;
-- After starts_now: triggers of one kind run in the order of their names.
CREATE TRIGGER waits_for_owner BEFORE INSERT ON "PhoneChange"
  FOR EACH ROW EXECUTE FUNCTION waits_for_owner();

-- Tells the other owners of all businesses of the person of the transaction that a new number waits, in
-- the transaction that saved it: both or neither. p_phone: the masked number of now.
CREATE FUNCTION alert_co_owners(p_phone text) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  me uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  told integer;
BEGIN
  IF nullif(current_setting('app.tenant_id', true), '') IS NOT NULL
    OR NOT EXISTS (SELECT FROM public."PhoneChange" c
      WHERE c."userId" = me AND c."status" = 'waiting' AND c."createdAt" >= transaction_timestamp())
  THEN
    RAISE EXCEPTION 'Only together with a new waiting number' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO public."Alert" ("userId", "kind", "data")
    SELECT o."userId", 'owner_phone_change_started',
      jsonb_build_object('business', b."name", 'person', coalesce(u."name", ''), 'phone', p_phone)
    FROM public."Membership" m
    JOIN public."User" u ON u."id" = m."userId"
    JOIN public."Business" b ON b."id" = m."businessId"
    JOIN public."Membership" o ON o."businessId" = m."businessId" AND o."userId" <> me
      AND o."role" = 'owner' AND o."status" = 'active'
    WHERE m."userId" = me AND m."role" = 'owner' AND m."status" = 'active'
    ORDER BY o."id";
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $$;

-- ---------------------------------------------------------------- owners and rights of the functions
GRANT CREATE ON SCHEMA public TO crm_definer;
DO $$
DECLARE
  f record;
BEGIN
  FOR f IN SELECT * FROM (VALUES
    ('crm_app', 'delete_old_platform_rows(integer)'), ('crm_app', 'alert_co_owners(text)'),
    ('crm_platform', 'acting_staff()'), ('crm_platform', 'second_person_exists()'),
    ('crm_platform', 'set_account_status(uuid, "UserStatus")'),
    ('crm_platform', 'platform_businesses(text, "BusinessStatus", uuid, uuid, integer)'),
    ('crm_platform', 'business_owners(uuid)'), ('crm_platform', 'platform_account(text)'),
    ('crm_platform', 'platform_create_business(text, text, text, "Region", text, text)'),
    ('crm_platform', 'alert_owners(uuid, text, jsonb)'),
    ('crm_platform', 'request_support(uuid, "SupportScope", integer, text)'),
    ('crm_platform', 'take_support(uuid)'), ('crm_platform', 'end_support(uuid)'),
    ('crm_platform', 'enter_support(uuid, uuid, text)'), ('crm_platform', 'support_open(boolean)'),
    (NULL, 'platform_staff_rules()'), (NULL, 'platform_approval_rules()'),
    (NULL, 'require_active_owner(uuid)'), (NULL, 'account_closes()'), (NULL, 'business_opens()'),
    (NULL, 'support_access_rules()'), (NULL, 'support_access_opened()'),
    (NULL, 'owns_a_business(uuid)'), (NULL, 'waits_for_owner()'),
    (NULL, 'add_business(uuid, text, "Region", text, text, "ActorType", text)')
  ) x (role, name) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f.name::regprocedure);
    IF f.role IS NOT NULL THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %I', f.name::regprocedure, f.role);
    END IF;
    EXECUTE format('ALTER FUNCTION %s OWNER TO crm_definer', f.name::regprocedure);
  END LOOP;
END $$;

-- Two older functions with a stricter body. Only their owner may replace them.
SET ROLE crm_definer;
-- As before, and now with the limit: a person makes a business only while owning fewer than five that
-- are not closed. Two requests at once wait for each other at the row of the person.
CREATE OR REPLACE FUNCTION create_business(
  p_user uuid, p_name text, p_region public."Region", p_industry text, p_branch text
) RETURNS TABLE ("membershipId" uuid, "branchId" uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
BEGIN
  PERFORM 1 FROM public."User" u WHERE u."id" = p_user FOR NO KEY UPDATE;
  IF (SELECT count(*) FROM public."Membership" m JOIN public."Business" b ON b."id" = m."businessId"
    WHERE m."userId" = p_user AND m."role" = 'owner' AND m."status" = 'active'
      AND b."status" <> 'closed') >= 5
  THEN
    RAISE EXCEPTION 'too_many_businesses: this person owns enough of them' USING ERRCODE = 'CRM02';
  END IF;
  RETURN QUERY SELECT * FROM public.add_business(
    p_user, p_name, p_region, p_industry, p_branch, 'user', p_user::text);
END $$;

CREATE OR REPLACE FUNCTION apply_phone_change(p_change uuid) RETURNS public."PhoneChangeStatus"
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  c public."PhoneChange"%ROWTYPE;
  result public."PhoneChangeStatus" := 'done';
BEGIN
  SELECT x.* INTO c FROM public."PhoneChange" x
  WHERE x."id" = p_change AND x."status" = 'waiting' AND x."readyAt" <= clock_timestamp()
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  -- Became an owner while it waited: the longer time counts, and the person sees the new date.
  IF c."createdAt" + interval '72 hours' > clock_timestamp() AND public.owns_a_business(c."userId") THEN
    UPDATE public."PhoneChange" SET "readyAt" = c."createdAt" + interval '72 hours' WHERE "id" = c."id";
    RETURN NULL;
  END IF;
  BEGIN
    UPDATE public."User" SET "phone" = c."newPhone", "updatedAt" = clock_timestamp()
    WHERE "id" = c."userId" AND "status" = 'active';
    IF NOT FOUND THEN
      result := 'cancelled';
    END IF;
  EXCEPTION WHEN unique_violation THEN
    result := 'taken';
  END;
  UPDATE public."PhoneChange" SET "status" = result, "endedAt" = clock_timestamp()
  WHERE "id" = c."id";
  RETURN result;
END $$;
RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM crm_definer;

-- Plans and subscriptions, module switches, invitations, changes of staff, and everything that a
-- person has for the own security. To go back: run rollback.sql in this folder as crm_owner. It
-- drops the new tables with their rows, so make a backup first.

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('waiting', 'accepted', 'withdrawn', 'declined');

-- CreateEnum
CREATE TYPE "BillingPeriod" AS ENUM ('month', 'year');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('trial', 'active', 'past_due', 'ended');

-- CreateEnum
CREATE TYPE "CodePurpose" AS ENUM ('sign_in', 'prove_again', 'new_phone');

-- CreateEnum
CREATE TYPE "ProofMeans" AS ENUM ('phone_code', 'password', 'passkey', 'authenticator', 'recovery_code');

-- CreateEnum
CREATE TYPE "PhoneChangeReason" AS ENUM ('change', 'recovery');

-- CreateEnum
CREATE TYPE "PhoneChangeStatus" AS ENUM ('waiting', 'done', 'cancelled', 'taken');

-- CreateEnum
CREATE TYPE "StepPurpose" AS ENUM ('passkey_sign_in', 'passkey_add', 'second_factor', 'prove_again', 'recovery');

-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "industry" TEXT;

-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "deactivatedAt" TIMESTAMPTZ(3),
ADD COLUMN     "recordsToId" UUID;

-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "deviceId" UUID,
ADD COLUMN     "name" TEXT,
ADD COLUMN     "provedAt" TIMESTAMPTZ(3),
ADD COLUMN     "provedWith" "ProofMeans";

-- AlterTable
ALTER TABLE "SignInCode" ADD COLUMN     "purpose" "CodePurpose" NOT NULL DEFAULT 'sign_in',
ADD COLUMN     "userId" UUID;

-- CreateTable
CREATE TABLE "Invitation" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "MemberRole" NOT NULL,
    "customRoleId" UUID,
    "branchScope" "BranchScope" NOT NULL DEFAULT 'all',
    "recordScope" "RecordScope" NOT NULL DEFAULT 'all',
    "status" "InvitationStatus" NOT NULL DEFAULT 'waiting',
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),
    "createdByType" "ActorType" NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvitationBranch" (
    "businessId" UUID NOT NULL,
    "invitationId" UUID NOT NULL,
    "branchId" UUID NOT NULL,

    CONSTRAINT "InvitationBranch_pkey" PRIMARY KEY ("businessId","invitationId","branchId")
);

-- CreateTable
CREATE TABLE "Plan" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "code" TEXT NOT NULL,
    "nameFa" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "retiredAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlanPrice" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "planId" UUID NOT NULL,
    "region" "Region" NOT NULL,
    "period" "BillingPeriod" NOT NULL,
    "amount" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "validFrom" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanPrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlanLimit" (
    "planId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "value" INTEGER,

    CONSTRAINT "PlanLimit_pkey" PRIMARY KEY ("planId","name")
);

-- CreateTable
CREATE TABLE "PlanModule" (
    "planId" UUID NOT NULL,
    "module" TEXT NOT NULL,

    CONSTRAINT "PlanModule_pkey" PRIMARY KEY ("planId","module")
);

-- CreateTable
CREATE TABLE "Subscription" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "planPriceId" UUID,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'active',
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionLimit" (
    "businessId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "value" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionLimit_pkey" PRIMARY KEY ("businessId","name")
);

-- CreateTable
CREATE TABLE "ModuleSwitch" (
    "businessId" UUID NOT NULL,
    "module" TEXT NOT NULL,
    "isOn" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ModuleSwitch_pkey" PRIMARY KEY ("businessId","module")
);

-- CreateTable
CREATE TABLE "UserPassword" (
    "userId" UUID NOT NULL,
    "hash" TEXT NOT NULL,
    "fullyChecked" BOOLEAN NOT NULL,
    "changedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserPassword_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "Authenticator" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "userId" UUID NOT NULL,
    "secret" TEXT NOT NULL,
    "lastUsedStep" BIGINT,
    "confirmedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Authenticator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecoveryCode" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "userId" UUID NOT NULL,
    "hash" TEXT NOT NULL,
    "usedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecoveryCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Passkey" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "userId" UUID NOT NULL,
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

    CONSTRAINT "Passkey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserDevice" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "userId" UUID NOT NULL,
    "deviceHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Alert" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "userId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMPTZ(3),

    CONSTRAINT "Alert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PhoneChange" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "userId" UUID NOT NULL,
    "reason" "PhoneChangeReason" NOT NULL,
    "newPhone" TEXT NOT NULL,
    "readyAt" TIMESTAMPTZ(3) NOT NULL,
    "status" "PhoneChangeStatus" NOT NULL DEFAULT 'waiting',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "PhoneChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityStep" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "tokenHash" TEXT NOT NULL,
    "purpose" "StepPurpose" NOT NULL,
    "userId" UUID,
    "challenge" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "SecurityStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformDataKey" (
    "version" INTEGER NOT NULL,
    "wrappedKey" TEXT NOT NULL,
    "masterKeyId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformDataKey_pkey" PRIMARY KEY ("version")
);

-- CreateIndex
CREATE INDEX "Invitation_phone_idx" ON "Invitation"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_businessId_phone_key" ON "Invitation"("businessId", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_businessId_id_key" ON "Invitation"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Plan_code_key" ON "Plan"("code");

-- CreateIndex
CREATE UNIQUE INDEX "PlanPrice_planId_region_period_currency_validFrom_key" ON "PlanPrice"("planId", "region", "period", "currency", "validFrom");

-- CreateIndex
CREATE UNIQUE INDEX "PlanPrice_planId_id_key" ON "PlanPrice"("planId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_businessId_key" ON "Subscription"("businessId");

-- CreateIndex
CREATE INDEX "Authenticator_userId_idx" ON "Authenticator"("userId");

-- CreateIndex
CREATE INDEX "RecoveryCode_userId_idx" ON "RecoveryCode"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Passkey_credentialId_key" ON "Passkey"("credentialId");

-- CreateIndex
CREATE INDEX "Passkey_userId_idx" ON "Passkey"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "UserDevice_userId_deviceHash_key" ON "UserDevice"("userId", "deviceHash");

-- CreateIndex
CREATE UNIQUE INDEX "UserDevice_userId_id_key" ON "UserDevice"("userId", "id");

-- CreateIndex
CREATE INDEX "Alert_userId_createdAt_idx" ON "Alert"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Alert_createdAt_idx" ON "Alert"("createdAt");

-- CreateIndex
CREATE INDEX "PhoneChange_userId_idx" ON "PhoneChange"("userId");

-- CreateIndex
CREATE INDEX "PhoneChange_status_readyAt_idx" ON "PhoneChange"("status", "readyAt");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityStep_tokenHash_key" ON "SecurityStep"("tokenHash");

-- CreateIndex
CREATE INDEX "SecurityStep_expiresAt_idx" ON "SecurityStep"("expiresAt");

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_businessId_recordsToId_fkey" FOREIGN KEY ("businessId", "recordsToId") REFERENCES "Membership"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_businessId_customRoleId_fkey" FOREIGN KEY ("businessId", "customRoleId") REFERENCES "CustomRole"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "InvitationBranch" ADD CONSTRAINT "InvitationBranch_businessId_invitationId_fkey" FOREIGN KEY ("businessId", "invitationId") REFERENCES "Invitation"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "InvitationBranch" ADD CONSTRAINT "InvitationBranch_businessId_branchId_fkey" FOREIGN KEY ("businessId", "branchId") REFERENCES "Branch"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PlanPrice" ADD CONSTRAINT "PlanPrice_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PlanLimit" ADD CONSTRAINT "PlanLimit_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PlanModule" ADD CONSTRAINT "PlanModule_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_planId_planPriceId_fkey" FOREIGN KEY ("planId", "planPriceId") REFERENCES "PlanPrice"("planId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SubscriptionLimit" ADD CONSTRAINT "SubscriptionLimit_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ModuleSwitch" ADD CONSTRAINT "ModuleSwitch_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SignInCode" ADD CONSTRAINT "SignInCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_deviceId_fkey" FOREIGN KEY ("userId", "deviceId") REFERENCES "UserDevice"("userId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "UserPassword" ADD CONSTRAINT "UserPassword_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Authenticator" ADD CONSTRAINT "Authenticator_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RecoveryCode" ADD CONSTRAINT "RecoveryCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Passkey" ADD CONSTRAINT "Passkey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "UserDevice" ADD CONSTRAINT "UserDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PhoneChange" ADD CONSTRAINT "PhoneChange_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SecurityStep" ADD CONSTRAINT "SecurityStep_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;



-- ---------------------------------------------------------------- checks
ALTER TABLE "Business" ADD CONSTRAINT "Business_industry_is_a_name" CHECK ("industry" ~ '^[a-z][a-z_]{1,39}$');
ALTER TABLE "ModuleSwitch" ADD CONSTRAINT "ModuleSwitch_module_is_a_name" CHECK ("module" ~ '^[a-z][a-z_]{1,39}$');
ALTER TABLE "PlanModule" ADD CONSTRAINT "PlanModule_module_is_a_name" CHECK ("module" ~ '^[a-z][a-z_]{1,39}$');
ALTER TABLE "PlanLimit"
  ADD CONSTRAINT "PlanLimit_name_is_a_name" CHECK ("name" ~ '^[a-z][a-z_]{1,39}$'),
  ADD CONSTRAINT "PlanLimit_value_is_positive" CHECK ("value" >= 0);
ALTER TABLE "SubscriptionLimit"
  ADD CONSTRAINT "SubscriptionLimit_name_is_a_name" CHECK ("name" ~ '^[a-z][a-z_]{1,39}$'),
  ADD CONSTRAINT "SubscriptionLimit_value_is_positive" CHECK ("value" >= 0);
-- IRR is stored in rials. A price for Iran in another currency, or the other way round, is a mistake.
ALTER TABLE "PlanPrice"
  ADD CONSTRAINT "PlanPrice_amount_is_positive" CHECK ("amount" >= 0),
  ADD CONSTRAINT "PlanPrice_currency_is_a_code" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "PlanPrice_currency_of_region" CHECK (("region" = 'iran') = ("currency" = 'IRR'));

-- The same limits as in "Membership", because the place is copied there.
ALTER TABLE "Invitation"
  ADD CONSTRAINT "Invitation_phone_is_e164" CHECK ("phone" ~ '^\+[1-9][0-9]{6,14}$'),
  ADD CONSTRAINT "Invitation_ended" CHECK (("status" = 'waiting') = ("endedAt" IS NULL)),
  ADD CONSTRAINT "Invitation_custom_role" CHECK (("role" = 'custom') = ("customRoleId" IS NOT NULL)),
  ADD CONSTRAINT "Invitation_owner_scope"
    CHECK ("role" <> 'owner' OR ("branchScope" = 'all' AND "recordScope" = 'all')),
  ADD CONSTRAINT "Invitation_branch_manager_scope"
    CHECK ("role" <> 'branch_manager' OR "branchScope" = 'chosen'),
  ADD CONSTRAINT "Invitation_seller_scope" CHECK ("role" <> 'seller' OR "recordScope" = 'own');
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_deactivated" CHECK (
  "status" = 'inactive' OR ("deactivatedAt" IS NULL AND "recordsToId" IS NULL)
);
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_records_to_another" CHECK ("recordsToId" <> "id");

ALTER TABLE "PhoneChange"
  ADD CONSTRAINT "PhoneChange_phone_is_e164" CHECK ("newPhone" ~ '^\+[1-9][0-9]{6,14}$'),
  ADD CONSTRAINT "PhoneChange_ended" CHECK (("status" = 'waiting') = ("endedAt" IS NULL)),
  ADD CONSTRAINT "PhoneChange_waits" CHECK ("readyAt" >= "createdAt" + interval '24 hours');
ALTER TABLE "SignInCode" ADD CONSTRAINT "SignInCode_person" CHECK (("purpose" = 'sign_in') = ("userId" IS NULL));
ALTER TABLE "Session" ADD CONSTRAINT "Session_proof" CHECK (("provedAt" IS NULL) = ("provedWith" IS NULL));

-- ---------------------------------------------------------------- row-level security: business
ALTER TABLE "Invitation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Invitation" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Invitation"
  USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "InvitationBranch" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "InvitationBranch" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "InvitationBranch"
  USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "Subscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Subscription" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Subscription"
  USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "SubscriptionLimit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SubscriptionLimit" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "SubscriptionLimit"
  USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "ModuleSwitch" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ModuleSwitch" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ModuleSwitch"
  USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------- row-level security: person
-- Found before anybody is known, like the other tables of the sign-in.
ALTER TABLE "SecurityStep" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SecurityStep" FORCE ROW LEVEL SECURITY;
CREATE POLICY no_tenant ON "SecurityStep"
  USING (nullif(current_setting('app.tenant_id', true), '') IS NULL)
  WITH CHECK (nullif(current_setting('app.tenant_id', true), '') IS NULL);
ALTER TABLE "PlatformDataKey" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PlatformDataKey" FORCE ROW LEVEL SECURITY;
CREATE POLICY no_tenant ON "PlatformDataKey"
  USING (nullif(current_setting('app.tenant_id', true), '') IS NULL)
  WITH CHECK (nullif(current_setting('app.tenant_id', true), '') IS NULL);

-- Only the rows of the one person of this transaction, and none at all while a business is set.
DO $$
DECLARE
  name text;
  own CONSTANT text := $own$(
    "userId" = nullif(current_setting('app.user_id', true), '')::uuid
    AND nullif(current_setting('app.tenant_id', true), '') IS NULL
  )$own$;
BEGIN
  FOREACH name IN ARRAY ARRAY['UserPassword', 'Authenticator', 'RecoveryCode', 'Passkey',
                              'UserDevice', 'Alert', 'PhoneChange'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', name);
    EXECUTE format('CREATE POLICY own_rows ON %I USING %s WITH CHECK %s', name, own, own);
  END LOOP;
END $$;

-- A person may change the own name, before a business is chosen. The grant below names the column.
CREATE POLICY own_name ON "User" FOR UPDATE TO crm_app
  USING (
    "id" = nullif(current_setting('app.user_id', true), '')::uuid
    AND nullif(current_setting('app.tenant_id', true), '') IS NULL
  );

-- ---------------------------------------------------------------- rights of the application
-- A business and its first owner come only from create_business(), a later member only from
-- accept_invitation(). Suspending a business is for the platform.
REVOKE INSERT ON "Business", "Membership" FROM crm_app;
REVOKE UPDATE ("status") ON "Business" FROM crm_app;
GRANT UPDATE ("industry") ON "Business" TO crm_app;
GRANT UPDATE ("role", "customRoleId", "status", "branchScope", "recordScope", "deactivatedAt",
  "recordsToId", "updatedAt") ON "Membership" TO crm_app;
GRANT DELETE ON "MembershipBranch" TO crm_app;
GRANT UPDATE ("name", "deletedAt", "updatedAt") ON "Branch" TO crm_app;
GRANT INSERT, UPDATE ("name", "actions", "deletedAt", "updatedAt") ON "CustomRole" TO crm_app;
GRANT SELECT, INSERT, UPDATE ("name", "role", "customRoleId", "branchScope", "recordScope",
  "status", "expiresAt", "endedAt", "createdByType", "createdById", "updatedAt")
  ON "Invitation" TO crm_app;
GRANT SELECT, INSERT, DELETE ON "InvitationBranch" TO crm_app;
GRANT SELECT, INSERT, UPDATE ("isOn", "updatedAt") ON "ModuleSwitch" TO crm_app;

-- Plans: everybody reads, the platform writes. Prices are only added.
GRANT SELECT ON "Plan", "PlanPrice", "PlanLimit", "PlanModule" TO crm_app, crm_platform;
GRANT INSERT, UPDATE ("nameFa", "nameEn", "position", "isDefault", "retiredAt", "updatedAt")
  ON "Plan" TO crm_platform;
GRANT INSERT ON "PlanPrice" TO crm_platform;
GRANT INSERT, UPDATE ("value"), DELETE ON "PlanLimit" TO crm_platform;
GRANT INSERT, DELETE ON "PlanModule" TO crm_platform;
GRANT SELECT ON "Subscription", "SubscriptionLimit" TO crm_app;

GRANT UPDATE ("name", "updatedAt") ON "User" TO crm_app;
GRANT UPDATE ("provedAt", "provedWith", "name", "deviceId") ON "Session" TO crm_app;
GRANT SELECT, INSERT, UPDATE ("userId", "attempts", "endedAt") ON "SecurityStep" TO crm_app;
GRANT SELECT, INSERT, UPDATE ("hash", "fullyChecked", "changedAt", "updatedAt"), DELETE
  ON "UserPassword" TO crm_app;
GRANT SELECT, INSERT, UPDATE ("lastUsedStep", "confirmedAt"), DELETE ON "Authenticator" TO crm_app;
GRANT SELECT, INSERT, UPDATE ("usedAt"), DELETE ON "RecoveryCode" TO crm_app;
GRANT SELECT, INSERT, UPDATE ("counter", "backedUp", "name", "lastUsedAt"), DELETE
  ON "Passkey" TO crm_app;
GRANT SELECT, INSERT, UPDATE ("name", "lastSeenAt"), DELETE ON "UserDevice" TO crm_app;
GRANT SELECT, UPDATE ("readAt") ON "Alert" TO crm_app;
GRANT SELECT, INSERT, UPDATE ("status", "endedAt") ON "PhoneChange" TO crm_app;
-- No DELETE: without its key, a secret is lost for ever.
GRANT SELECT, INSERT, UPDATE ("wrappedKey", "masterKeyId", "updatedAt")
  ON "PlatformDataKey" TO crm_app;

-- ---------------------------------------------------------------- triggers
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON "PlanPrice"
  FOR EACH STATEMENT EXECUTE FUNCTION refuse_change();

-- The waiting time counts from now, whatever the application says.
CREATE FUNCTION starts_now() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  NEW."createdAt" := clock_timestamp();
  RETURN NEW;
END $$;
CREATE TRIGGER starts_now BEFORE INSERT ON "PhoneChange"
  FOR EACH ROW EXECUTE FUNCTION starts_now();

-- A business that has an active owner never loses the last one. Two requests at the same moment
-- cannot see each other's change, so each locks the row of the business first and looks after that.
-- An owner whose account is closed does not count. The lock leaves inserts of other rows alone.
CREATE FUNCTION keep_active_owner() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- With one snapshot for the whole transaction the look after the lock would show the old rows.
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Owners change only in read committed transactions';
  END IF;
  PERFORM 1 FROM public."Business" b WHERE b."id" = OLD."businessId" FOR NO KEY UPDATE;
  PERFORM 1 FROM public."Membership" m JOIN public."User" u ON u."id" = m."userId"
  WHERE m."businessId" = OLD."businessId" AND m."role" = 'owner' AND m."status" = 'active'
    AND u."status" = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'last_owner: a business needs an active owner' USING ERRCODE = 'CRM01';
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER owner_changes AFTER UPDATE ON "Membership"
  FOR EACH ROW WHEN (
    OLD."role" = 'owner' AND OLD."status" = 'active'
    AND (NEW."role" <> 'owner' OR NEW."status" <> 'active' OR NEW."businessId" <> OLD."businessId"
      OR NEW."userId" <> OLD."userId")
  ) EXECUTE FUNCTION keep_active_owner();
CREATE TRIGGER owner_goes AFTER DELETE ON "Membership"
  FOR EACH ROW WHEN (OLD."role" = 'owner' AND OLD."status" = 'active')
  EXECUTE FUNCTION keep_active_owner();

-- ---------------------------------------------------------------- first rows
-- The four plans with the starting values of SPEC section 7. From here on the platform changes them.
-- A year costs ten months. Enterprise has no price, because it is agreed with the customer.
CREATE UNIQUE INDEX "Plan_one_default" ON "Plan" ("isDefault") WHERE "isDefault";
INSERT INTO "Plan" ("id", "code", "nameFa", "nameEn", "position", "isDefault") VALUES
  ('01900000-0000-7000-8000-000000000101', 'free', 'رایگان', 'Free', 1, true),
  ('01900000-0000-7000-8000-000000000102', 'basic', 'پایه', 'Basic', 2, false),
  ('01900000-0000-7000-8000-000000000103', 'professional', 'حرفه‌ای', 'Professional', 3, false),
  ('01900000-0000-7000-8000-000000000104', 'enterprise', 'سازمانی', 'Enterprise', 4, false);
INSERT INTO "PlanLimit" ("planId", "name", "value")
SELECT p."id", 'users', v.value FROM "Plan" p
JOIN (VALUES ('free', 1), ('basic', 3), ('professional', 10), ('enterprise', NULL)) v (code, value)
  ON v.code = p."code";
INSERT INTO "PlanPrice" ("planId", "region", "period", "amount", "currency", "validFrom")
SELECT p."id", v.region::"Region", x.period::"BillingPeriod", v.amount * x.months, v.currency, now()
FROM "Plan" p
JOIN (VALUES
  ('free', 'iran', 0, 'IRR'), ('free', 'international', 0, 'USD'),
  ('basic', 'iran', 9900000, 'IRR'), ('basic', 'international', 2900, 'USD'),
  ('professional', 'iran', 24900000, 'IRR'), ('professional', 'international', 7900, 'USD')
) v (code, region, amount, currency) ON v.code = p."code"
CROSS JOIN (VALUES ('month', 1), ('year', 10)) x (period, months);
INSERT INTO "PlanModule" ("planId", "module")
SELECT p."id", m.module FROM "Plan" p
JOIN (VALUES ('basic', 1), ('professional', 2), ('enterprise', 3)) v (code, level) ON v.code = p."code"
JOIN (VALUES
  ('invoices', 1), ('support', 2), ('loyalty', 2), ('campaigns', 2), ('projects', 2), ('shop', 2),
  ('point_of_sale', 2), ('branches', 2), ('telephony', 2),
  ('inventory', 3), ('accounting', 3), ('hr', 3), ('production', 3)
) m (module, level) ON m.level <= v.level;

-- ---------------------------------------------------------------- crm_definer
GRANT SELECT ("id", "status"), INSERT ("id", "name", "region", "industry") ON "Business" TO crm_definer;
GRANT SELECT ("id", "businessId", "userId", "status"),
  INSERT ("businessId", "userId", "role", "customRoleId", "branchScope", "recordScope"),
  UPDATE ("role", "customRoleId", "status", "branchScope", "recordScope", "deactivatedAt",
    "recordsToId", "updatedAt") ON "Membership" TO crm_definer;
GRANT SELECT ("businessId", "id", "deletedAt"),
  INSERT ("businessId", "name", "createdByType", "createdById") ON "Branch" TO crm_definer;
GRANT SELECT ("businessId", "membershipId"), INSERT ("businessId", "membershipId", "branchId"), DELETE
  ON "MembershipBranch" TO crm_definer;
GRANT SELECT ("businessId", "id", "deletedAt") ON "CustomRole" TO crm_definer;
GRANT SELECT, UPDATE ("status", "endedAt", "updatedAt") ON "Invitation" TO crm_definer;
GRANT SELECT ON "InvitationBranch" TO crm_definer;
GRANT SELECT ("id", "isDefault") ON "Plan" TO crm_definer;
GRANT INSERT ("businessId", "planId") ON "Subscription" TO crm_definer;
GRANT SELECT ("name"), UPDATE ("name", "phone", "updatedAt") ON "User" TO crm_definer;
GRANT SELECT ("credentialId", "userId") ON "Passkey" TO crm_definer;
GRANT SELECT ("id", "createdAt"), INSERT ("userId", "kind", "data"), DELETE ON "Alert" TO crm_definer;
GRANT SELECT, UPDATE ("status", "endedAt"), DELETE ON "PhoneChange" TO crm_definer;
GRANT SELECT ("id", "expiresAt"), DELETE ON "SecurityStep" TO crm_definer;

-- Every business from before the plans gets the default one.
SET ROLE crm_definer;
INSERT INTO "Subscription" ("businessId", "planId")
SELECT b."id", p."id" FROM "Business" b CROSS JOIN "Plan" p WHERE p."isDefault";
RESET ROLE;

-- A new business with its first owner, first branch and the default plan: all of it or nothing. Its id
-- is the one of the context, so the caller writes the audit in the same transaction. The region is
-- given here and never again.
CREATE FUNCTION create_business(
  p_user uuid, p_name text, p_region public."Region", p_industry text, p_branch text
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
    VALUES (tenant, p_branch, 'user', p_user::text) RETURNING "id" INTO branch;
  INSERT INTO public."Subscription" ("businessId", "planId")
    SELECT tenant, p."id" FROM public."Plan" p WHERE p."isDefault";
  IF NOT FOUND THEN
    RAISE EXCEPTION 'There is no default plan';
  END IF;
  RETURN QUERY SELECT member, branch;
END $$;

-- The invitations that wait for this person, found by the number. Only ids.
CREATE FUNCTION invitations_of(p_user uuid)
RETURNS TABLE ("invitationId" uuid, "businessId" uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT i."id", i."businessId"
  FROM public."User" u
  JOIN public."Invitation" i ON i."phone" = u."phone"
  JOIN public."Business" b ON b."id" = i."businessId"
  WHERE u."id" = p_user AND u."status" = 'active' AND b."status" = 'active'
    AND i."status" = 'waiting' AND i."expiresAt" > clock_timestamp()
  ORDER BY i."id" DESC
  LIMIT 50
$$;

-- Makes the invited person a member of the business of the context, with exactly the invited place.
-- No row: the invitation is not for this person, or not good any more. joined = false: was an active
-- member already, and nothing about the membership changes.
CREATE FUNCTION accept_invitation(p_invitation uuid, p_user uuid)
RETURNS TABLE ("membershipId" uuid, "joined" boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE
  i public."Invitation"%ROWTYPE;
  member uuid;
  was public."MemberStatus";
BEGIN
  SELECT x.* INTO i FROM public."Invitation" x
  WHERE x."id" = p_invitation
    AND x."businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid
  FOR UPDATE;
  IF NOT FOUND OR i."status" <> 'waiting' OR i."expiresAt" <= clock_timestamp()
    OR NOT EXISTS (SELECT FROM public."User" u
      WHERE u."id" = p_user AND u."phone" = i."phone" AND u."status" = 'active')
    OR NOT EXISTS (SELECT FROM public."Business" b
      WHERE b."id" = i."businessId" AND b."status" = 'active')
    OR (i."customRoleId" IS NOT NULL AND NOT EXISTS (SELECT FROM public."CustomRole" r
      WHERE r."businessId" = i."businessId" AND r."id" = i."customRoleId" AND r."deletedAt" IS NULL))
  THEN
    RETURN;
  END IF;

  UPDATE public."Invitation" SET "status" = 'accepted', "endedAt" = clock_timestamp(),
    "updatedAt" = clock_timestamp() WHERE "id" = i."id";
  SELECT m."id", m."status" INTO member, was FROM public."Membership" m
  WHERE m."businessId" = i."businessId" AND m."userId" = p_user FOR UPDATE;
  IF was = 'active' THEN
    RETURN QUERY SELECT member, false;
    RETURN;
  END IF;

  IF member IS NULL THEN
    INSERT INTO public."Membership"
      ("businessId", "userId", "role", "customRoleId", "branchScope", "recordScope")
    VALUES (i."businessId", p_user, i."role", i."customRoleId", i."branchScope", i."recordScope")
    RETURNING "id" INTO member;
  ELSE
    UPDATE public."Membership" SET "role" = i."role", "customRoleId" = i."customRoleId",
      "branchScope" = i."branchScope", "recordScope" = i."recordScope", "status" = 'active',
      "deactivatedAt" = NULL, "recordsToId" = NULL, "updatedAt" = clock_timestamp()
    WHERE "id" = member;
    DELETE FROM public."MembershipBranch" x
    WHERE x."businessId" = i."businessId" AND x."membershipId" = member;
  END IF;
  INSERT INTO public."MembershipBranch" ("businessId", "membershipId", "branchId")
    SELECT i."businessId", member, x."branchId" FROM public."InvitationBranch" x
    JOIN public."Branch" b ON b."businessId" = x."businessId" AND b."id" = x."branchId"
    WHERE x."businessId" = i."businessId" AND x."invitationId" = i."id" AND b."deletedAt" IS NULL;
  UPDATE public."User" SET "name" = i."name", "updatedAt" = clock_timestamp()
  WHERE "id" = p_user AND "name" IS NULL;
  RETURN QUERY SELECT member, true;
END $$;

-- For a sign-in with a password or a recovery: who has this number. Adds nobody. The answer to the
-- visitor must be the same for a number that nobody has.
CREATE FUNCTION user_with_phone(p_phone text)
RETURNS TABLE ("userId" uuid, "status" public."UserStatus")
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT u."id", u."status" FROM public."User" u WHERE u."phone" = p_phone
$$;

-- For a sign-in with a passkey: whose it is. The signature is checked after that.
CREATE FUNCTION user_with_passkey(p_credential text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT k."userId" FROM public."Passkey" k WHERE k."credentialId" = p_credential
$$;

-- The only way to add an alert, in the transaction of the change it tells about. While a business is
-- set, only for its members; otherwise only for the person of the transaction.
CREATE FUNCTION raise_alert(p_user uuid, p_kind text, p_data jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  tenant uuid := nullif(current_setting('app.tenant_id', true), '')::uuid;
BEGIN
  IF (CASE WHEN tenant IS NULL
    THEN p_user = nullif(current_setting('app.user_id', true), '')::uuid
    ELSE EXISTS (SELECT FROM public."Membership" m
      WHERE m."businessId" = tenant AND m."userId" = p_user) END) IS NOT TRUE
  THEN
    RAISE EXCEPTION 'This person cannot get an alert from here'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO public."Alert" ("userId", "kind", "data") VALUES (p_user, p_kind, p_data);
END $$;

-- For the worker: waiting changes of a phone number whose time has come. Only ids.
CREATE FUNCTION due_phone_changes(p_limit integer)
RETURNS TABLE ("changeId" uuid, "userId" uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT c."id", c."userId" FROM public."PhoneChange" c
  WHERE c."status" = 'waiting' AND c."readyAt" <= clock_timestamp()
  ORDER BY c."readyAt", c."id"
  LIMIT least(greatest(p_limit, 1), 100)
$$;

-- The only way to change the number of a person. Returns the new status, or NULL when this change does
-- not wait any more or its time has not come.
CREATE FUNCTION apply_phone_change(p_change uuid) RETURNS public."PhoneChangeStatus"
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

-- One small batch of each: unfinished steps after a day, finished changes of a number after 90 days,
-- alerts after a year.
CREATE FUNCTION delete_old_security_rows(p_limit integer) RETURNS integer
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH steps AS (
    DELETE FROM public."SecurityStep" WHERE "id" IN (
      SELECT s."id" FROM public."SecurityStep" s WHERE s."expiresAt" < now() - interval '1 day'
      LIMIT least(greatest(p_limit, 1), 1000)
    ) RETURNING 1
  ), changes AS (
    DELETE FROM public."PhoneChange" WHERE "id" IN (
      SELECT c."id" FROM public."PhoneChange" c
      WHERE c."status" <> 'waiting' AND c."endedAt" < now() - interval '90 days'
      LIMIT least(greatest(p_limit, 1), 1000)
    ) RETURNING 1
  ), alerts AS (
    DELETE FROM public."Alert" WHERE "id" IN (
      SELECT a."id" FROM public."Alert" a WHERE a."createdAt" < now() - interval '365 days'
      LIMIT least(greatest(p_limit, 1), 1000)
    ) RETURNING 1
  )
  SELECT greatest(
    (SELECT count(*) FROM steps), (SELECT count(*) FROM changes), (SELECT count(*) FROM alerts)
  )::integer
$$;

GRANT CREATE ON SCHEMA public TO crm_definer;
DO $$
DECLARE
  f regprocedure;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'create_business(uuid, text, "Region", text, text)', 'invitations_of(uuid)',
    'accept_invitation(uuid, uuid)', 'user_with_phone(text)', 'user_with_passkey(text)',
    'raise_alert(uuid, text, jsonb)', 'due_phone_changes(integer)', 'apply_phone_change(uuid)',
    'delete_old_security_rows(integer)'
  ]::regprocedure[] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO crm_app', f);
    EXECUTE format('ALTER FUNCTION %s OWNER TO crm_definer', f);
  END LOOP;
END $$;
REVOKE CREATE ON SCHEMA public FROM crm_definer;

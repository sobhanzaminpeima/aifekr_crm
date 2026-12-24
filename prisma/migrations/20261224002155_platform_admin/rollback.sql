-- Takes 20261224002155_platform_admin back. Prisma does not run this file. Make a backup, stop the
-- application, then run it as crm_owner in one transaction:
--   psql "$CRM_DATABASE_OWNER_URL" -v ON_ERROR_STOP=1 -1 -f rollback.sql
-- The last line also removes it from the list of Prisma Migrate.
-- Lost: the people of the platform and their sessions, support access with its log, notes about
-- businesses, announcements, flags, settings, mass actions, and of several invitations of one number in
-- one business all but the newest. A later migration that calls allow_support() must go back first.

DROP TRIGGER account_closes ON "User";
DROP TRIGGER business_opens ON "Business";
DROP TRIGGER waits_for_owner ON "PhoneChange";

DROP TABLE "SupportLog", "SupportAccess", "BusinessNote", "AnnouncementRead", "Announcement",
  "FeatureFlag", "FeatureFlagChoice", "PlatformSetting", "MassActionItem", "MassAction",
  "PlatformApproval", "PlatformAlert", "PlatformRateCount", "PlatformSession", "PlatformStep",
  "PlatformDevice", "PlatformPasskey", "PlatformRecoveryCode", "PlatformAuthenticator", "PlatformStaff";

-- The two older functions with the body of 20261223200000_plans_staff_security.
GRANT CREATE ON SCHEMA public TO crm_definer;
SET ROLE crm_definer;
CREATE OR REPLACE FUNCTION create_business(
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
DROP FUNCTION delete_old_platform_rows(integer), alert_co_owners(text), acting_staff(),
  second_person_exists(), set_account_status(uuid, "UserStatus"),
  platform_businesses(text, "BusinessStatus", uuid, uuid, integer), business_owners(uuid),
  platform_account(text), platform_create_business(text, text, text, "Region", text, text),
  alert_owners(uuid, text, jsonb), request_support(uuid, "SupportScope", integer, text),
  take_support(uuid), end_support(uuid), enter_support(uuid, uuid, text), support_open(boolean),
  platform_staff_rules(), platform_approval_rules(), require_active_owner(uuid), account_closes(),
  business_opens(), support_access_rules(), support_access_opened(),
  owns_a_business(uuid), waits_for_owner(),
  add_business(uuid, text, "Region", text, text, "ActorType", text);
RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM crm_definer;
DROP FUNCTION allow_support(regclass);
DROP TYPE "SupportStatus", "SupportScope", "AnnouncementKind", "MassActionStatus", "MassItemStatus",
  "ApprovalStatus", "PlatformStepPurpose", "PlatformStaffStatus", "PlatformRole";

DROP POLICY platform_reads ON "Business";
DROP POLICY platform_reads ON "Subscription";
DROP POLICY platform_reads ON "SubscriptionLimit";
DROP POLICY platform_reads ON "ModuleSwitch";
REVOKE ALL ON "Business", "Subscription", "SubscriptionLimit", "ModuleSwitch", "AuditLog",
  "PlatformDataKey" FROM crm_platform;
REVOKE ALL ("status", "updatedAt") ON "Business" FROM crm_platform;
REVOKE ALL ("planId", "planPriceId", "status", "startedAt", "endsAt", "updatedAt")
  ON "Subscription" FROM crm_platform;
REVOKE ALL ("value", "updatedAt") ON "SubscriptionLimit" FROM crm_platform;
REVOKE ALL ("isOn", "updatedAt") ON "ModuleSwitch" FROM crm_platform;

REVOKE SELECT ("name", "region", "industry", "createdAt"), UPDATE ("updatedAt") ON "Business" FROM crm_definer;
REVOKE SELECT ("createdAt"), UPDATE ("status") ON "User" FROM crm_definer;
REVOKE SELECT ("role") ON "Membership" FROM crm_definer;
REVOKE SELECT ("userId", "currentBusinessId", "lastSeenAt"), UPDATE ("endedAt", "endReason")
  ON "Session" FROM crm_definer;
REVOKE SELECT ("businessId", "planId", "status", "endsAt") ON "Subscription" FROM crm_definer;
REVOKE SELECT ("code") ON "Plan" FROM crm_definer;
REVOKE UPDATE ("readyAt") ON "PhoneChange" FROM crm_definer;
REVOKE INSERT ("businessId", "actorType", "actorId", "action", "targetType", "targetId", "after")
  ON "AuditLog" FROM crm_definer;

-- One invitation for each number again. The owner of the tables sees rows only without FORCE.
DROP INDEX "PlatformAuditLog_actorId_createdAt_idx", "PlatformAuditLog_targetType_targetId_createdAt_idx",
  "Invitation_one_waiting", "Invitation_businessId_phone_idx";
ALTER TABLE "Invitation" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "InvitationBranch" NO FORCE ROW LEVEL SECURITY;
CREATE TEMPORARY TABLE older_invitations ON COMMIT DROP AS
  SELECT i."id" FROM "Invitation" i WHERE EXISTS (
    SELECT FROM "Invitation" n WHERE n."businessId" = i."businessId" AND n."phone" = i."phone"
      AND n."id" <> i."id"
      AND (n."status" = 'waiting', n."id") > (i."status" = 'waiting', i."id"));
DELETE FROM "InvitationBranch" WHERE "invitationId" IN (SELECT "id" FROM older_invitations);
DELETE FROM "Invitation" WHERE "id" IN (SELECT "id" FROM older_invitations);
ALTER TABLE "InvitationBranch" FORCE ROW LEVEL SECURITY;
ALTER TABLE "Invitation" FORCE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX "Invitation_businessId_phone_key" ON "Invitation" ("businessId", "phone");

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261224002155_platform_admin';

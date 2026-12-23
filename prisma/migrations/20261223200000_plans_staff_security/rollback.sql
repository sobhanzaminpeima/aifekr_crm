-- Takes 20261223200000_plans_staff_security back. Prisma does not run this file. Make a backup, stop
-- the application, then run it as crm_owner in one transaction:
--   psql "$CRM_DATABASE_OWNER_URL" -v ON_ERROR_STOP=1 -1 -f rollback.sql
-- The last line also removes it from the list of Prisma Migrate.
-- Lost: plans, subscriptions, invitations, and passwords, passkeys, devices and alerts of people.

DROP FUNCTION create_business(uuid, text, "Region", text, text), invitations_of(uuid),
  accept_invitation(uuid, uuid), user_with_phone(text), user_with_passkey(text),
  raise_alert(uuid, text, jsonb), due_phone_changes(integer), apply_phone_change(uuid),
  delete_old_security_rows(integer);
DROP TRIGGER owner_changes ON "Membership";
DROP TRIGGER owner_goes ON "Membership";
DROP FUNCTION keep_active_owner();

-- The older program knows only codes for a sign-in.
ALTER TABLE "SignInCode" DISABLE ROW LEVEL SECURITY, NO FORCE ROW LEVEL SECURITY;
DELETE FROM "SignInCode" WHERE "purpose" <> 'sign_in';
ALTER TABLE "SignInCode" ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE "SignInCode" DROP COLUMN "purpose", DROP COLUMN "userId";
ALTER TABLE "Session" DROP COLUMN "deviceId", DROP COLUMN "name", DROP COLUMN "provedAt",
  DROP COLUMN "provedWith";
ALTER TABLE "Membership" DROP COLUMN "recordsToId", DROP COLUMN "deactivatedAt";
ALTER TABLE "Business" DROP COLUMN "industry";

DROP TABLE "InvitationBranch", "Invitation", "Subscription", "SubscriptionLimit", "ModuleSwitch",
  "PlanPrice", "PlanLimit", "PlanModule", "Plan", "UserPassword", "Authenticator", "RecoveryCode",
  "Passkey", "UserDevice", "Alert", "PhoneChange", "SecurityStep", "PlatformDataKey";
DROP FUNCTION starts_now();
DROP TYPE "InvitationStatus", "BillingPeriod", "SubscriptionStatus", "CodePurpose", "ProofMeans",
  "PhoneChangeReason", "PhoneChangeStatus", "StepPurpose";
DROP POLICY own_name ON "User";

REVOKE UPDATE ("role", "customRoleId", "status", "branchScope", "recordScope", "updatedAt")
  ON "Membership" FROM crm_app;
REVOKE DELETE ON "MembershipBranch" FROM crm_app;
REVOKE UPDATE ("name", "deletedAt", "updatedAt") ON "Branch" FROM crm_app;
REVOKE INSERT, UPDATE ("name", "actions", "deletedAt", "updatedAt") ON "CustomRole" FROM crm_app;
REVOKE UPDATE ("name", "updatedAt") ON "User" FROM crm_app;
GRANT INSERT ON "Business", "Membership" TO crm_app;
GRANT UPDATE ("status") ON "Business" TO crm_app;

REVOKE ALL ON "Business", "Membership", "Branch", "MembershipBranch", "CustomRole" FROM crm_definer;
REVOKE SELECT ("name"), UPDATE ("name", "phone", "updatedAt") ON "User" FROM crm_definer;

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261223200000_plans_staff_security';

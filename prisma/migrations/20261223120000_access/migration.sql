-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('active', 'disabled');

-- CreateEnum
CREATE TYPE "MemberRole" AS ENUM ('owner', 'manager', 'branch_manager', 'seller', 'support', 'cashier', 'accountant', 'storekeeper', 'custom');

-- CreateEnum
CREATE TYPE "MemberStatus" AS ENUM ('active', 'inactive');

-- CreateEnum
CREATE TYPE "BranchScope" AS ENUM ('all', 'chosen');

-- CreateEnum
CREATE TYPE "RecordScope" AS ENUM ('all', 'own');

-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "branchScope" "BranchScope" NOT NULL DEFAULT 'all',
ADD COLUMN     "customRoleId" UUID,
ADD COLUMN     "recordScope" "RecordScope" NOT NULL DEFAULT 'all',
ADD COLUMN     "role" "MemberRole" NOT NULL DEFAULT 'seller',
ADD COLUMN     "status" "MemberStatus" NOT NULL DEFAULT 'active';

-- Memberships from before the roles: the first person of each business becomes its owner. For the
-- others nobody has decided yet, so they are inactive sellers until somebody does. Row-level
-- security also binds crm_owner, so crm_definer does this work, with rights only for this moment.
GRANT SELECT, UPDATE ("role", "status", "recordScope") ON "Membership" TO crm_definer;
SET ROLE crm_definer;
UPDATE "Membership" m SET "status" = 'inactive', "recordScope" = 'own'
WHERE EXISTS (
  SELECT 1 FROM "Membership" o
  WHERE o."businessId" = m."businessId" AND (o."createdAt", o."id") < (m."createdAt", m."id")
);
UPDATE "Membership" SET "role" = 'owner' WHERE "status" = 'active';
RESET ROLE;
REVOKE ALL ON "Membership" FROM crm_definer;
ALTER TABLE "Membership" ALTER COLUMN "role" DROP DEFAULT;

-- The limits of the fixed roles (SPEC section 1). The permission function checks them too.
ALTER TABLE "Membership"
  ADD CONSTRAINT "Membership_custom_role" CHECK (("role" = 'custom') = ("customRoleId" IS NOT NULL)),
  ADD CONSTRAINT "Membership_owner_scope"
    CHECK ("role" <> 'owner' OR ("branchScope" = 'all' AND "recordScope" = 'all')),
  ADD CONSTRAINT "Membership_branch_manager_scope"
    CHECK ("role" <> 'branch_manager' OR "branchScope" = 'chosen'),
  ADD CONSTRAINT "Membership_seller_scope" CHECK ("role" <> 'seller' OR "recordScope" = 'own');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "name" TEXT,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "status" "UserStatus" NOT NULL DEFAULT 'active';

ALTER TABLE "User" ADD CONSTRAINT "User_phone_is_e164" CHECK ("phone" ~ '^\+[1-9][0-9]{6,14}$');

-- CreateTable
CREATE TABLE "Branch" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "createdByType" "ActorType" NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Branch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipBranch" (
    "businessId" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MembershipBranch_pkey" PRIMARY KEY ("businessId","membershipId","branchId")
);

-- CreateTable
CREATE TABLE "CustomRole" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "businessId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "actions" TEXT[],
    "createdByType" "ActorType" NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "CustomRole_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Branch_businessId_id_key" ON "Branch"("businessId", "id");

-- CreateIndex
CREATE INDEX "MembershipBranch_businessId_branchId_idx" ON "MembershipBranch"("businessId", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX "CustomRole_businessId_id_key" ON "CustomRole"("businessId", "id");

-- CreateIndex
CREATE INDEX "Membership_businessId_customRoleId_idx" ON "Membership"("businessId", "customRoleId");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_businessId_id_key" ON "Membership"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_businessId_customRoleId_fkey" FOREIGN KEY ("businessId", "customRoleId") REFERENCES "CustomRole"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Branch" ADD CONSTRAINT "Branch_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MembershipBranch" ADD CONSTRAINT "MembershipBranch_businessId_membershipId_fkey" FOREIGN KEY ("businessId", "membershipId") REFERENCES "Membership"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "MembershipBranch" ADD CONSTRAINT "MembershipBranch_businessId_branchId_fkey" FOREIGN KEY ("businessId", "branchId") REFERENCES "Branch"("businessId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "CustomRole" ADD CONSTRAINT "CustomRole_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ---------------------------------------------------------------- security
ALTER TABLE "Branch" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Branch" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Branch"
  USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "MembershipBranch" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MembershipBranch" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "MembershipBranch"
  USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "CustomRole" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CustomRole" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "CustomRole"
  USING ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- No UPDATE and no DELETE yet: the services that change staff and branches bring their own rights.
GRANT SELECT, INSERT ON "Branch", "MembershipBranch" TO crm_app;
GRANT SELECT ON "CustomRole" TO crm_app;

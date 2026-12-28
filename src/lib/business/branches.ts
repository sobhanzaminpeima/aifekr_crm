import { z } from 'zod';
import { checkProof, type Proof } from '@/lib/accounts/proof';
import { accessOf, allows, authorize } from '@/lib/access';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { searchText } from '@/lib/text/normalize';
import { authorizeAlone } from './lock';
import { requireModule } from './modules';
import { cleanName } from './name';

/** Only against misuse. No plan limits the number of branches. */
export const MAX_BRANCHES = 100;

const openBranches = ({ tx, businessId }: TenantScope) =>
  tx.branch.findMany({
    where: { businessId, deletedAt: null },
    select: { id: true, name: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });

type OnlyPlace = { branchId: string; name: string | null; invited: boolean };

/**
 * Active members and waiting invitations that have exactly one open branch. Without it they could do
 * nothing, so it stays open until they get another one.
 */
const onlyPlaces = ({ tx, businessId }: TenantScope) =>
  tx.$queryRaw<OnlyPlace[]>`
    select min(x."branchId"::text) as "branchId", u."name", false as "invited"
    from "Membership" m
    join "User" u on u."id" = m."userId"
    join "MembershipBranch" x on x."businessId" = m."businessId" and x."membershipId" = m."id"
    join "Branch" b on b."businessId" = x."businessId" and b."id" = x."branchId"
    where m."businessId" = ${businessId}::uuid and m."status" = 'active' and b."deletedAt" is null
      and (m."branchScope" <> 'all' or m."role" = 'branch_manager')
    group by m."id", u."name" having count(*) = 1
    union all
    select min(x."branchId"::text), i."name", true
    from "Invitation" i
    join "InvitationBranch" x on x."businessId" = i."businessId" and x."invitationId" = i."id"
    join "Branch" b on b."businessId" = x."businessId" and b."id" = x."branchId"
    where i."businessId" = ${businessId}::uuid and i."status" = 'waiting'
      and i."expiresAt" > clock_timestamp() and b."deletedAt" is null
      and (i."branchScope" <> 'all' or i."role" = 'branch_manager')
    group by i."id", i."name" having count(*) = 1`;

export type BranchRow = {
  id: string;
  name: string;
  /** How many have only this branch, so that it cannot be closed now. */
  members: number;
  invitations: number;
  /** Their names, for somebody who may see the staff. */
  names: string[];
};

/** The open branches, the oldest first. The people only for somebody who may change branches. */
export async function branchesOf(
  scope: TenantScope,
): Promise<{ canEdit: boolean; branches: BranchRow[] }> {
  await authorize(scope, 'branch.view');
  await requireModule(scope, 'branches');
  const access = await accessOf(scope);
  const canEdit = allows(access, 'branch.edit');
  const seesNames = allows(access, 'staff.view');
  const places = canEdit ? await onlyPlaces(scope) : [];
  const branches = (await openBranches(scope)).map((branch) => {
    const here = places.filter(({ branchId }) => branchId === branch.id);
    const invitations = here.filter(({ invited }) => invited).length;
    return {
      ...branch,
      members: here.length - invitations,
      invitations,
      names: seesNames ? here.flatMap(({ name }) => name ?? []) : [],
    };
  });
  return { canEdit, branches };
}

/** What a change is checked against. The business is locked, so it stays true. */
async function lockedBranches(scope: TenantScope) {
  await requireModule(scope, 'branches');
  return openBranches(scope);
}

type Named = { id?: string; name: string };
function requireFreeName(branches: readonly Named[], { id, name }: Named) {
  const wanted = searchText(name);
  if (branches.some((branch) => branch.id !== id && searchText(branch.name) === wanted)) {
    throw new AppError('branch.name_taken');
  }
}

/** The same answer for an id that is none, of another business, or of a closed branch. */
function find(branches: readonly { id: string; name: string }[], id: string) {
  const wanted = z.uuid().safeParse(id);
  const branch = branches.find((one) => one.id === wanted.data?.toLowerCase());
  if (!branch) throw new AppError('not_found');
  return branch;
}

export async function addBranch(scope: TenantScope, input: { name: string }): Promise<string> {
  await authorizeAlone(scope, 'branch.edit');
  const name = cleanName(input.name);
  const branches = await lockedBranches(scope);
  if (branches.length >= MAX_BRANCHES) throw new AppError('branch.too_many');
  requireFreeName(branches, { name });
  const { businessId, actor, tx } = scope;
  const createdAt = await databaseNow(tx);
  const { id } = await tx.branch.create({
    data: {
      businessId,
      name,
      createdAt,
      updatedAt: createdAt,
      createdByType: actor.type,
      createdById: actor.id,
    },
    select: { id: true },
  });
  await writeAudit(scope, {
    action: 'branch.create',
    targetType: 'Branch',
    targetId: id,
    after: { name },
  });
  return id;
}

export async function renameBranch(
  scope: TenantScope,
  input: { branchId: string; name: string },
): Promise<void> {
  await authorizeAlone(scope, 'branch.edit');
  const name = cleanName(input.name);
  const branches = await lockedBranches(scope);
  const before = find(branches, input.branchId);
  if (before.name === name) return;
  requireFreeName(branches, { id: before.id, name });
  await scope.tx.branch.update({
    where: { id: before.id },
    data: { name },
    select: { id: true },
  });
  await writeAudit(scope, {
    action: 'branch.update',
    targetType: 'Branch',
    targetId: before.id,
    before: { name: before.name },
    after: { name },
  });
}

/**
 * Closes a branch; its records stay. Refused for the last one ("branch.last") and while somebody has
 * no other branch ("branch.only_place"): nobody loses all access as a side effect. Members with
 * several branches lose only this one.
 */
export async function closeBranch(
  scope: TenantScope,
  input: { branchId: string },
  proof: Proof,
): Promise<void> {
  await authorizeAlone(scope, 'branch.edit');
  checkProof(scope, proof);
  const branches = await lockedBranches(scope);
  const { id, name } = find(branches, input.branchId);
  if (branches.length === 1) throw new AppError('branch.last');
  if ((await onlyPlaces(scope)).some(({ branchId }) => branchId === id)) {
    throw new AppError('branch.only_place');
  }
  const pending = { state: { in: ['asked', 'sent'] } };
  const inUse = await scope.tx.warehouse.findFirst({
    where: {
      branchId: id,
      deletedAt: null,
      OR: [
        { items: { some: { OR: [{ onHand: { gt: 0 } }, { held: { gt: 0 } }] } } },
        { rowsStockTransfer_source: { some: pending } },
        { rowsStockTransfer_destination: { some: pending } },
      ],
    },
    select: { id: true },
  });
  if (inUse) throw new AppError('branch.stock');
  const deletedAt = await databaseNow(scope.tx);
  await scope.tx.branch.update({ where: { id }, data: { deletedAt }, select: { id: true } });
  await writeAudit(scope, {
    action: 'branch.close',
    targetType: 'Branch',
    targetId: id,
    before: { name, deletedAt: null },
    after: { name, deletedAt },
  });
}

import { z } from 'zod';
import { accessOf, type Access, type Action } from '@/lib/access';
import { isAction } from '@/lib/access/actions';
import { customRoleActions } from '@/lib/access/giving';
import { canBeInCustomRole } from '@/lib/access/roles';
import { checkProof, type Proof } from '@/lib/accounts/proof';
import { raiseAlert } from '@/lib/alerts';
import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { cleanLine, searchText } from '@/lib/text/normalize';
import { withdrawTooWide } from './invitations';
import { startReading, startWork } from './work';

const MAX_NAME = 60;
export const MAX_ROLES = 50;
/** An acceptance that began just before the end of an invitation may still be on its way. */
const ON_THE_WAY_MS = 60_000;

const usable = (actions: readonly string[]): Action[] =>
  actions.filter(isAction).filter(canBeInCustomRole);

/** Only a role that holds nothing beyond the own rights may be changed or deleted. */
const coversAll = (access: Access, actions: readonly string[]) =>
  usable(actions).every((name) => access.actions.has(name));

/** How many people have this role now, and how many invitations could still bring somebody in. */
async function usesOf({ tx }: TenantScope, customRoleId: string) {
  const members = await tx.membership.count({ where: { customRoleId, status: 'active' } });
  const invitations = await tx.invitation.count({
    where: {
      customRoleId,
      status: 'waiting',
      expiresAt: { gt: new Date(Date.now() - ON_THE_WAY_MS) },
    },
  });
  return { members, invitations };
}

export type RoleRow = {
  id: string;
  name: string;
  actions: Action[];
  members: number;
  invitations: number;
  canEdit: boolean;
};

export async function listRoles(scope: TenantScope): Promise<RoleRow[]> {
  const { access } = await startReading(scope, 'role.edit');
  const rows = await scope.tx.customRole.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true, actions: true },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });
  const list: RoleRow[] = [];
  for (const { id, name, actions } of rows) {
    const uses = await usesOf(scope, id);
    list.push({
      id,
      name,
      actions: usable(actions),
      ...uses,
      canEdit: coversAll(access, actions),
    });
  }
  return list;
}

/** One role for its page, and what the reader could put into a role. Without an id: a new one. */
export async function readRole(scope: TenantScope, roleId?: string) {
  const { access } = await startReading(scope, 'role.edit');
  const offered = usable([...access.actions]);
  if (roleId === undefined) return { role: null, offered };
  const row = await findRole(scope, roleId);
  return {
    role: {
      id: row.id,
      name: row.name,
      actions: usable(row.actions),
      ...(await usesOf(scope, row.id)),
      canEdit: coversAll(access, row.actions),
    } satisfies RoleRow,
    offered,
  };
}

async function findRole({ tx }: TenantScope, id: string) {
  const row = z.uuid().safeParse(id).success
    ? await tx.customRole.findFirst({
        where: { id, deletedAt: null },
        select: { id: true, name: true, actions: true },
      })
    : null;
  if (!row) throw new AppError('not_found');
  return row;
}

type Wanted = { name: string; actions: readonly string[]; proof?: Proof };

/** The name and the actions, both checked. Two roles with the same name could not be told apart. */
async function check(scope: TenantScope, access: Access, wanted: Wanted, ownId?: string) {
  const name = cleanLine(wanted.name);
  if (!name || name.length > MAX_NAME) throw new AppError('staff.role_name');
  const actions = customRoleActions(access, wanted.actions);
  if (actions.length === 0) throw new AppError('staff.actions');
  const others = await scope.tx.customRole.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true },
  });
  const taken = others.some(
    (role) => role.id !== ownId && searchText(role.name) === searchText(name),
  );
  if (taken) throw new AppError('staff.role_name_taken');
  if (!ownId && others.length >= MAX_ROLES) throw new AppError('staff.too_many_roles');
  if (!wanted.proof) throw new AppError('proof.needed');
  checkProof(scope, wanted.proof);
  return { name, actions };
}

export async function makeRole(scope: TenantScope, wanted: Wanted): Promise<{ id: string }> {
  const { access } = await startWork(scope, 'role.edit');
  const { tx, businessId, actor } = scope;
  const { name, actions } = await check(scope, access, wanted);
  const { id } = await tx.customRole.create({
    data: { businessId, name, actions, createdByType: actor.type, createdById: actor.id },
    select: { id: true },
  });
  await writeAudit(scope, {
    action: 'role.make',
    targetType: 'CustomRole',
    targetId: id,
    after: { name, actions },
  });
  return { id };
}

/** Counts from the next request of everybody who has this role. */
export async function changeRole(
  scope: TenantScope,
  { roleId, ...wanted }: Wanted & { roleId: string },
): Promise<void> {
  const { access } = await startWork(scope, 'role.edit');
  const { tx, businessId } = scope;
  const old = await findRole(scope, roleId);
  if (!coversAll(access, old.actions)) throw new AppError('access.more_than_own');
  const { name, actions } = await check(scope, access, wanted, old.id);
  const before = usable(old.actions).toSorted();
  const isSame = JSON.stringify(before) === JSON.stringify(actions.toSorted());
  if (isSame && name === old.name) return;
  await tx.customRole.update({
    where: { businessId_id: { businessId, id: old.id } },
    data: { name, actions },
    select: { id: true },
  });
  await writeAudit(scope, {
    action: 'role.change',
    targetType: 'CustomRole',
    targetId: old.id,
    before: { name: old.name, actions: old.actions },
    after: { name, actions },
  });
  if (isSame) return;

  const business = await tx.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { name: true },
  });
  const members = await tx.membership.findMany({
    where: { customRoleId: old.id, status: 'active' },
    select: { userId: true },
  });
  for (const { userId } of members) {
    await raiseAlert(scope, userId, 'role_changed', { business: business.name });
    const now = await accessOf({ ...scope, actor: { type: 'user', id: userId } });
    await withdrawTooWide(scope, userId, now);
  }
}

/** Only a role that nobody has. People whose access is closed get another one when they come back. */
export async function deleteRole(
  scope: TenantScope,
  { roleId }: { roleId: string },
): Promise<void> {
  const { access } = await startWork(scope, 'role.edit');
  const { tx, businessId } = scope;
  const role = await findRole(scope, roleId);
  if (!coversAll(access, role.actions)) throw new AppError('access.more_than_own');
  const { members, invitations } = await usesOf(scope, role.id);
  if (members + invitations > 0) throw new AppError('staff.role_in_use');
  await tx.customRole.update({
    where: { businessId_id: { businessId, id: role.id } },
    data: { deletedAt: new Date() },
    select: { id: true },
  });
  await writeAudit(scope, {
    action: 'role.delete',
    targetType: 'CustomRole',
    targetId: role.id,
    before: { name: role.name, actions: role.actions },
  });
}

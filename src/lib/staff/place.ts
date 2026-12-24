import { z } from 'zod';
import { canGive, type Place } from '@/lib/access/giving';
import { infoOf, isAction } from '@/lib/access/actions';
import { canBeInCustomRole, ROLE_ACTIONS } from '@/lib/access/roles';
import type { Access } from '@/lib/access';
import type { MemberRole, TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';

/** What a form asks for. Nothing in it is checked yet. */
export type WantedPlace = {
  /** A fixed role, or `custom:` with the id of a role of this business. */
  role: string;
  branches: 'all' | readonly string[];
  ownOnly: boolean;
};
/** A place that exists in this business: role, branches and records of one member. */
export type FullPlace = Place & { customRoleId: string | null };

/** For a query of "Membership" or "Invitation": everything that placeOf() needs. */
export const PLACE = {
  role: true,
  customRoleId: true,
  branchScope: true,
  recordScope: true,
  customRole: { select: { name: true, actions: true, deletedAt: true } },
  branches: { select: { branch: { select: { id: true, name: true, deletedAt: true } } } },
} as const;

export type PlaceRow = {
  role: MemberRole;
  customRoleId: string | null;
  branchScope: 'all' | 'chosen';
  recordScope: 'all' | 'own';
  customRole: { name: string; actions: string[]; deletedAt: Date | null } | null;
  branches: { branch: { id: string; name: string; deletedAt: Date | null } }[];
};

/** Closed branches do not count, and a deleted role holds nothing: the same as in accessOf(). */
export function placeOf(row: PlaceRow): FullPlace {
  const { role, customRoleId, customRole } = row;
  const actions = customRole && !customRole.deletedAt ? customRole.actions : [];
  return {
    role,
    customRoleId,
    customActions:
      role === 'custom' ? actions.filter(isAction).filter(canBeInCustomRole) : undefined,
    branches: row.branchScope === 'all' ? 'all' : openBranches(row).map(({ id }) => id),
    ownOnly: row.recordScope === 'own',
  };
}

export const openBranches = ({ branches }: Pick<PlaceRow, 'branches'>) =>
  branches.map(({ branch }) => branch).filter(({ deletedAt }) => !deletedAt);

/** The columns of "Membership" and "Invitation" for this place. */
export const columnsOf = ({ role, customRoleId, branches, ownOnly }: FullPlace) => ({
  role,
  customRoleId,
  branchScope: branches === 'all' ? ('all' as const) : ('chosen' as const),
  recordScope: ownOnly ? ('own' as const) : ('all' as const),
});

/** For the audit log. */
export const placeForAudit = ({ role, customRoleId, branches, ownOnly }: FullPlace) => ({
  role,
  customRoleId,
  branches,
  ownOnly,
});

const sorted = ({ branches }: FullPlace) => (branches === 'all' ? 'all' : branches.toSorted());
export const samePlace = (one: FullPlace, other: FullPlace): boolean =>
  JSON.stringify(placeForAudit({ ...one, branches: sorted(one) })) ===
  JSON.stringify(placeForAudit({ ...other, branches: sorted(other) }));

const isFixed = (role: string): role is Exclude<MemberRole, 'custom'> =>
  Object.hasOwn(ROLE_ACTIONS, role);

/**
 * Turns a wish into a place of this business. The limits that belong to a fixed role are set here,
 * whatever the form says: an owner sees everything, a seller only the own records.
 */
export async function resolvePlace(
  { tx }: TenantScope,
  { role: wanted, branches: wantedBranches, ownOnly }: WantedPlace,
): Promise<FullPlace> {
  const customRoleId = wanted.startsWith('custom:') ? wanted.slice('custom:'.length) : null;
  let customActions: string[] | undefined;
  let role: MemberRole;
  if (customRoleId !== null) {
    if (!z.uuid().safeParse(customRoleId).success) throw new AppError('staff.role');
    const found = await tx.customRole.findFirst({
      where: { id: customRoleId, deletedAt: null },
      select: { actions: true },
    });
    if (!found) throw new AppError('staff.role');
    role = 'custom';
    customActions = found.actions;
  } else {
    if (!isFixed(wanted)) throw new AppError('staff.role');
    role = wanted;
  }

  if (role === 'owner') {
    return { role, customRoleId, customActions, branches: 'all', ownOnly: false };
  }
  let branches: FullPlace['branches'] = 'all';
  if (wantedBranches !== 'all') {
    const ids = [...new Set(wantedBranches)];
    if (!ids.every((id) => z.uuid().safeParse(id).success)) throw new AppError('staff.branches');
    const open = await tx.branch.count({ where: { id: { in: ids }, deletedAt: null } });
    if (ids.length === 0 || open !== ids.length) throw new AppError('staff.branches');
    branches = ids;
  }
  if (role === 'branch_manager' && branches === 'all') throw new AppError('staff.branches');
  const isManager = role === 'manager' || role === 'branch_manager';
  return {
    role,
    customRoleId,
    customActions,
    branches,
    ownOnly: role === 'seller' || (!isManager && ownOnly),
  };
}

export function requireGiving(giver: Access, place: FullPlace): void {
  if (!canGive(giver, place)) throw new AppError('access.more_than_own');
}

/**
 * Whether this place has power over other people or over the whole business. Giving it to somebody
 * asks for a proof of identity: owner, manager, manager of a branch, and custom roles like them.
 */
export function isPowerful({ role, customActions }: Place): boolean {
  const actions = role === 'custom' ? (customActions ?? []) : ROLE_ACTIONS[role];
  return actions.some((name) => {
    if (!isAction(name)) return false;
    const { records, open } = infoOf(name);
    return name === 'staff.edit' || (records === 'business' && !open);
  });
}

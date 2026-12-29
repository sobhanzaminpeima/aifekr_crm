import { z } from 'zod';
import type { MemberRole, TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { logRefusal } from '@/lib/log/refused';
import { infoOf, isAction, type Action } from './actions';
import { canBeInCustomRole, ROLE_ACTIONS } from './roles';

export type { Action } from './actions';

/** What one member may do now. Made only by accessOf(), from the rows of the database. */
export type Access = Readonly<{
  userId: string;
  membershipId: string;
  role: MemberRole;
  actions: ReadonlySet<Action>;
  /** Only these branches, or all. */
  branches: 'all' | readonly string[];
  /** Only records that belong to this person. */
  ownOnly: boolean;
  /** The plan has fewer places than people: this one looks and changes nothing. */
  viewOnly?: boolean;
}>;

/** The permission for one action, and the records it is good for. */
export type Grant = Readonly<{
  action: Action;
  branches: 'all' | readonly string[];
  /** Only records of this person. */
  owner: string | null;
}>;

type MemberRow = {
  id: string;
  role: MemberRole;
  branchScope: string;
  recordScope: string;
  customActions: string[];
  branchIds: string[];
  viewOnly: boolean;
};

/**
 * Reads what the acting person may do in this business. It asks the database every time and trusts
 * nothing from the session: a changed role or a suspended business counts from the next call.
 *
 * null means nothing at all: no member, inactive, closed account, business not active. It is also
 * null for an actor that is no person. An agent acts for a member and gets its own rule in stage 05.
 */
export async function accessOf({ tx, businessId, actor }: TenantScope): Promise<Access | null> {
  if (actor.type !== 'user' || !z.uuid().safeParse(actor.id).success) return null;
  // One statement, so that all of it is from the same moment.
  const [member] = await tx.$queryRaw<MemberRow[]>`
    select m."id"::text, m."role"::text, m."branchScope"::text, m."recordScope"::text, m."viewOnly",
      coalesce(r."actions", '{}') as "customActions",
      array(
        select x."branchId"::text
        from "MembershipBranch" x join "Branch" b on b."id" = x."branchId"
        where x."membershipId" = m."id" and b."deletedAt" is null
      ) as "branchIds"
    from "Membership" m
    join "User" u on u."id" = m."userId"
    join "Business" t on t."id" = m."businessId"
    left join "CustomRole" r on r."id" = m."customRoleId" and r."deletedAt" is null
    where m."businessId" = ${businessId}::uuid and m."userId" = ${actor.id}::uuid
      and m."status" = 'active' and u."status" = 'active' and t."status" = 'active'`;
  if (!member) return null;

  const { role } = member;
  const viewOnly = member.viewOnly && role !== 'owner';
  const actions =
    role === 'custom'
      ? member.customActions.filter(isAction).filter(canBeInCustomRole)
      : // A role that this version of the program does not know has no actions.
        (ROLE_ACTIONS[role] ?? []);
  // The database checks the same limits of the fixed roles. Here the strict side wins.
  const isLimited = member.branchScope !== 'all' || role === 'branch_manager';
  return Object.freeze({
    userId: actor.id,
    membershipId: member.id,
    role,
    actions: new Set(viewOnly ? actions.filter(onlyLooks) : actions),
    viewOnly,
    branches: isLimited ? member.branchIds : 'all',
    ownOnly: member.recordScope !== 'all' || role === 'seller',
  });
}

const onlyLooks = (action: Action) =>
  action.endsWith('.view') || action.startsWith('report.') || action === 'customer.contact_details';

/** The one place that decides. Everything it does not know is refused. */
export function grantOf(access: Access | null, action: string): Grant | null {
  if (!access || !isAction(action) || !access.actions.has(action)) return null;
  const { records, open } = infoOf(action);
  if (records === 'business') {
    if (!open && (access.branches !== 'all' || access.ownOnly)) return null;
    return { action, branches: 'all', owner: null };
  }
  return {
    action,
    branches: access.branches,
    owner: records === 'person' && access.ownOnly ? access.userId : null,
  };
}

/** For menus and buttons. The service behind them asks again with authorize(). */
export const allows = (access: Access | null, action: Action): boolean =>
  grantOf(access, action) !== null;

/**
 * Every service calls this first, in the transaction of its work: for a page, the API, a job or a
 * tool of an agent. It gives the permission, or throws "access.denied". For an action on records,
 * use the permission with limitTo() or onlyAllowed(); without them it says nothing about a record.
 */
export async function authorize(scope: TenantScope, action: Action): Promise<Grant> {
  const grant = grantOf(await accessOf(scope), action);
  if (!grant) {
    logRefusal({ action, actor: scope.actor, businessId: scope.businessId });
    throw new AppError('access.denied');
  }
  return grant;
}

import { z } from 'zod';
import { authorize } from '@/lib/access';
import { Prisma, type TenantScope } from '@/lib/db';
import { pageSql, toPage, type Marks } from '@/lib/support/marks';
import { redact } from './redact';

export const AUDIT_PAGE = 50;
/** How many people the choice of persons offers. */
const MOST_PEOPLE = 500;

export type AuditRow = {
  id: string;
  actorType: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  before: unknown;
  after: unknown;
  createdAt: Date;
};

/** What a list of either log can be narrowed by. Everything may come from the address of a page. */
export type LogFilter = {
  /** The first words of the wanted actions, for example "branch" for "branch.create". */
  areas?: readonly string[];
  action?: string;
  actorType?: string;
  actorId?: string;
  target?: { type: string; id: string };
  from?: Date;
  /** Not included. */
  until?: Date;
  limit?: number;
} & Marks;

/**
 * One page of a log, in the order of time. `where` holds the condition that must always be there, such
 * as the business.
 */
export function logQuery(table: 'business' | 'platform', where: Prisma.Sql, filter: LogFilter) {
  const { areas, action, actorType, actorId, target, from, until, limit = AUDIT_PAGE } = filter;
  const page = pageSql(filter);
  const parts = [
    where,
    areas &&
      Prisma.sql`split_part("action", '.', 1) in (${Prisma.join(areas.length ? [...areas] : [''])})`,
    // The database takes no zero sign in a text; an action never has one.
    action && Prisma.sql`"action" = ${action.replaceAll('\0', ' ')}`,
    actorType && Prisma.sql`"actorType"::text = ${actorType}`,
    actorId && Prisma.sql`"actorId" = ${actorId}`,
    target && Prisma.sql`"targetType" = ${target.type} and "targetId" = ${target.id}`,
    from && Prisma.sql`"createdAt" >= ${from.toISOString()}::timestamptz`,
    until && Prisma.sql`"createdAt" < ${until.toISOString()}::timestamptz`,
    page.where,
  ].filter((part) => part instanceof Prisma.Sql);
  const source = table === 'business' ? Prisma.sql`"AuditLog"` : Prisma.sql`"PlatformAuditLog"`;
  return Prisma.sql`
    select "id"::text, "actorType"::text, "actorId", "action", "targetType", "targetId", "before",
      "after", "createdAt"
    from ${source} where ${Prisma.join(parts, ' and ')} order by ${page.order} limit ${limit + 1}`;
}

/** Runs logQuery() and says which pages there are around this one. */
export async function readLog(
  { tx }: { tx: Pick<TenantScope['tx'], '$queryRaw'> },
  table: 'business' | 'platform',
  where: Prisma.Sql,
  filter: LogFilter,
) {
  const { limit = AUDIT_PAGE } = filter;
  const found = await tx.$queryRaw<AuditRow[]>(logQuery(table, where, filter));
  const page = toPage(found, limit, filter);
  return {
    ...page,
    // Once more: a line that the database wrote itself did not go through writeAudit().
    rows: page.rows.map((row) => ({
      ...row,
      before: redact(row.before),
      after: redact(row.after),
    })),
  };
}

const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;
/** Every id in these rows, also deep inside of what changed. */
export function idsIn(rows: readonly AuditRow[]): string[] {
  const ids = new Set<string>();
  const look = (value: unknown): void => {
    if (typeof value === 'string') {
      if (UUID.test(value)) ids.add(value);
    } else if (value && typeof value === 'object') Object.values(value).forEach(look);
  };
  for (const { actorId, targetId, before, after } of rows) look([actorId, targetId, before, after]);
  return [...ids];
}

/** The names behind ids of this business: people, branches, own roles, invitations and support. */
async function namesOf({ tx }: TenantScope, ids: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (ids.length === 0) return names;
  const among = { in: ids };
  const named = { where: { id: among }, select: { id: true, name: true } } as const;
  const members = await tx.membership.findMany({
    where: { OR: [{ id: among }, { userId: among }] },
    select: { id: true, userId: true, user: { select: { name: true } } },
  });
  for (const { id, userId, user } of members) {
    if (user.name) names.set(id, user.name).set(userId, user.name);
  }
  for (const { id, name } of [
    ...(await tx.branch.findMany(named)),
    ...(await tx.customRole.findMany(named)),
    ...(await tx.invitation.findMany(named)),
  ]) {
    names.set(id, name);
  }
  const helpers = await tx.supportAccess.findMany({
    where: { OR: [{ id: among }, { staffId: among }] },
    select: { id: true, staffId: true, staffName: true },
    orderBy: { id: 'asc' },
  });
  for (const { id, staffId, staffName } of helpers) {
    if (staffId && staffName) names.set(id, staffName).set(staffId, staffName);
  }
  return names;
}

const PERSON = z.templateLiteral(['user:', z.uuid()]);
/** `user:` with an id, or everybody of one kind. */
export const KINDS_OF_ACTOR = ['agent', 'system', 'support'] as const;

export type AuditFilter = Pick<LogFilter, 'areas' | 'from' | 'until' | 'older' | 'newer'> & {
  /** `user:` with an id, or one of KINDS_OF_ACTOR. Anything else is as if it was not there. */
  who?: string;
};

function actorOf(who: string | undefined): Pick<LogFilter, 'actorType' | 'actorId'> {
  if (PERSON.safeParse(who).success) {
    return { actorType: 'user', actorId: who!.slice('user:'.length) };
  }
  return (KINDS_OF_ACTOR as readonly (string | undefined)[]).includes(who)
    ? { actorType: who }
    : {};
}

export const businessLogQuery = (businessId: string, { who, ...filter }: AuditFilter) =>
  logQuery('business', ofBusiness(businessId), { ...filter, ...actorOf(who) });
const ofBusiness = (businessId: string) => Prisma.sql`"businessId" = ${businessId}::uuid`;

/** One page of what happened in this business, the newest first, with the names that belong to it. */
export async function searchAudit(scope: TenantScope, { who, ...filter }: AuditFilter = {}) {
  await authorize(scope, 'audit.view');
  const page = await readLog(scope, 'business', ofBusiness(scope.businessId), {
    ...filter,
    ...actorOf(who),
  });
  return { ...page, names: await namesOf(scope, idsIn(page.rows)) };
}

/** The people that the list can be narrowed to, also those who have left. */
export async function peopleInAudit(scope: TenantScope) {
  await authorize(scope, 'audit.view');
  const rows = await scope.tx.membership.findMany({
    select: { userId: true, user: { select: { name: true, phone: true } } },
    orderBy: [{ status: 'asc' }, { id: 'asc' }],
    take: MOST_PEOPLE,
  });
  return rows.map(({ userId, user }) => ({ userId, ...user }));
}

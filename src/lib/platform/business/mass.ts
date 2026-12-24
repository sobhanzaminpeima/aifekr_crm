import { z } from 'zod';
import { writePlatformAudit } from '@/lib/audit';
import { Prisma, type Platform, type PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { isLimitName, LIMITS } from '@/lib/plans/limits';
import { mayPlatform } from '@/lib/platform/actions';
import { authorizePlatform } from '@/lib/platform/authorize';
import type { PlatformProof } from '@/lib/platform/proof';
import { isTypedRight } from '@/lib/text/typed';
import { staffNames } from './look';
import { checkReason, isId, type Outcome } from './open';
import { changePlanOne, checkLimitValue, setLimitOne, SUBSCRIPTION_STATUSES } from './plan';
import { suspendOne } from './status';

// One work on many businesses. The list is saved first; the worker then does one business after the
// other, each in a transaction of its own.

export const MASS_KINDS = ['business.plan', 'business.limits', 'business.suspend'] as const;
export type MassKind = (typeof MASS_KINDS)[number];
export const isMassKind = (name: string): name is MassKind =>
  (MASS_KINDS as readonly string[]).includes(name);

const filterSchema = z.strictObject({
  status: z.enum(['active', 'suspended']).optional(),
  region: z.enum(['iran', 'international']).optional(),
  planId: z.uuid().optional(),
  subscription: z.enum(SUBSCRIPTION_STATUSES).optional(),
});
/** Whom it concerns. A closed business is never among them. */
export type MassFilter = z.output<typeof filterSchema>;

const changeSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('business.plan'),
    planId: z.uuid(),
    /** A price that was agreed before belongs to the old plan, so it cannot be kept here. */
    price: z.enum(['month', 'year', 'none']),
  }),
  z.strictObject({
    kind: z.literal('business.limits'),
    name: z.enum(LIMITS),
    /** null: without a limit. Left out: the limit of the plan. */
    value: z.number().nullable().optional(),
  }),
  z.strictObject({ kind: z.literal('business.suspend') }),
]);
export type MassChange = z.output<typeof changeSchema>;

const detailsSchema = z.object({
  filter: filterSchema,
  change: changeSchema,
  reason: z.string(),
});

const matching = ({ status, region, planId, subscription }: MassFilter) => Prisma.sql`
  from "Business" b left join "Subscription" s on s."businessId" = b."id"
  where b."status" <> 'closed'
    ${status ? Prisma.sql`and b."status"::text = ${status}` : Prisma.empty}
    ${region ? Prisma.sql`and b."region"::text = ${region}` : Prisma.empty}
    ${planId ? Prisma.sql`and s."planId" = ${planId}::uuid` : Prisma.empty}
    ${subscription ? Prisma.sql`and s."status"::text = ${subscription}` : Prisma.empty}`;

function checkFilter(filter: unknown): MassFilter {
  const read = filterSchema.safeParse(filter);
  if (!read.success) throw new AppError('mass.filter');
  return read.data;
}

const SAMPLE = 8;
/** How many it would concern now, and some of them. */
export async function massPreview(scope: PlatformScope, wanted: MassFilter) {
  const me = await authorizePlatform(scope, 'mass.stop');
  // Without a proof: looking changes nothing.
  if (!mayPlatform(me.role, 'mass.run')) throw new AppError('access.denied');
  const filter = checkFilter(wanted);
  const { tx } = scope;
  const [{ total } = { total: 0 }] = await tx.$queryRaw<{ total: number }[]>`
    select count(*)::int as total ${matching(filter)}`;
  const sample = await tx.$queryRaw<{ id: string; name: string }[]>`
    select b."id"::text, b."name" ${matching(filter)} order by b."id" desc limit ${SAMPLE}`;
  return { total, sample };
}

export type NewMass = {
  filter: MassFilter;
  change: MassChange;
  reason: string;
  /** The number that was typed. When the list has changed since then, nothing begins. */
  typed: string;
};

/** Saves whom it concerns and lets the worker begin. Returns the id. */
export async function startMass(
  scope: PlatformScope,
  input: NewMass,
  proof?: PlatformProof,
): Promise<string> {
  const me = await authorizePlatform(scope, 'mass.run', proof);
  const filter = checkFilter(input.filter);
  const read = changeSchema.safeParse(input.change);
  if (!read.success) throw new AppError('mass.change');
  const change = read.data;
  await authorizePlatform(scope, change.kind, proof);
  if (change.kind === 'business.limits') checkLimitValue(change.value);
  const { tx } = scope;
  if (change.kind === 'business.plan') {
    const plan = await tx.plan.findUnique({ where: { id: change.planId } });
    if (!plan || plan.retiredAt) throw new AppError('plan.retired');
  }
  const reason = checkReason(input.reason);
  const rows = await tx.$queryRaw<{ id: string }[]>`
    select b."id"::text as "id" ${matching(filter)} order by b."id"`;
  if (rows.length === 0) throw new AppError('mass.nobody');
  if (!isTypedRight(input.typed, String(rows.length))) throw new AppError('mass.typed');

  const { id } = await tx.massAction.create({
    data: {
      action: change.kind,
      details: { filter, change, reason },
      total: rows.length,
      createdById: me.staffId,
    },
    select: { id: true },
  });
  await tx.$executeRaw`
    insert into "MassActionItem" ("massActionId", "position", "targetId")
    select ${id}::uuid, t."position"::int, t."id"
    from unnest(${rows.map((row) => row.id)}::uuid[]) with ordinality as t("id", "position")`;
  await writePlatformAudit(scope, {
    action: 'mass.run',
    targetType: 'MassAction',
    targetId: id,
    after: { filter, change, reason, total: rows.length },
  });
  return id;
}

/** Nothing more is begun. What is done stays done. */
export async function stopMass(scope: PlatformScope, id: string): Promise<void> {
  const me = await authorizePlatform(scope, 'mass.stop');
  if (!isId(id)) throw new AppError('not_found');
  // Waits for the business in work: its transaction holds this row.
  const { count } = await scope.tx.massAction.updateMany({
    where: { id, status: 'running' },
    data: { status: 'stopped', stoppedById: me.staffId, endedAt: new Date() },
  });
  if (count === 0) throw new AppError('mass.over');
  await writePlatformAudit(scope, {
    action: 'mass.stop',
    targetType: 'MassAction',
    targetId: id,
  });
}

const countsOf = async ({ tx }: PlatformScope, ids: string[]) => {
  const rows = await tx.massActionItem.groupBy({
    by: ['massActionId', 'status'],
    where: { massActionId: { in: ids } },
    _count: true,
  });
  return (id: string) => {
    const of = (status: string) =>
      rows.find((row) => row.massActionId === id && row.status === status)?._count ?? 0;
    return {
      waiting: of('waiting'),
      done: of('done'),
      failed: of('failed'),
      skipped: of('skipped'),
    };
  };
};

const SHOWN = 30;
export async function listMass(scope: PlatformScope) {
  const me = await authorizePlatform(scope, 'mass.stop');
  const rows = await scope.tx.massAction.findMany({
    orderBy: { createdAt: 'desc' },
    take: SHOWN,
    include: { createdBy: { select: { name: true } } },
  });
  const counts = await countsOf(
    scope,
    rows.map(({ id }) => id),
  );
  return {
    canRun: mayPlatform(me.role, 'mass.run'),
    rows: rows.map(({ id, action, total, status, createdAt, createdBy }) => ({
      id,
      action,
      total,
      status,
      createdAt,
      by: createdBy.name,
      counts: counts(id),
    })),
  };
}
export type MassRow = Awaited<ReturnType<typeof listMass>>['rows'][number];

export const ITEMS = 50;
/** One work with the result of each business. `only`: the results of one kind. */
export async function readMass(
  scope: PlatformScope,
  { id, only = '', after = '' }: { id: string; only?: string; after?: string },
) {
  await authorizePlatform(scope, 'mass.stop');
  const { tx } = scope;
  const row = isId(id)
    ? await tx.massAction.findUnique({
        where: { id },
        include: { createdBy: { select: { name: true } } },
      })
    : null;
  if (!row) throw new AppError('not_found');
  const details = detailsSchema.parse(row.details);
  const status = (['waiting', 'done', 'failed', 'skipped'] as const).find((name) => name === only);
  const from = /^\d{1,9}$/.test(after) ? Number(after) : 0;
  const items = await tx.massActionItem.findMany({
    where: { massActionId: id, status, position: { gt: from } },
    orderBy: { position: 'asc' },
    take: ITEMS + 1,
  });
  const shown = items.slice(0, ITEMS);
  const businesses = await tx.business.findMany({
    where: { id: { in: shown.map(({ targetId }) => targetId) } },
    select: { id: true, name: true },
  });
  const stoppedBy = row.stoppedById && (await staffNames(scope, [row.stoppedById]));
  return {
    id,
    action: row.action,
    status: row.status,
    total: row.total,
    createdAt: row.createdAt,
    endedAt: row.endedAt,
    by: row.createdBy.name,
    stoppedBy: (stoppedBy && stoppedBy.get(row.stoppedById!)) || null,
    details,
    counts: (await countsOf(scope, [id]))(id),
    items: shown.map(({ position, targetId, status: state, problem }) => ({
      position,
      targetId,
      status: state,
      problem,
      name: businesses.find((business) => business.id === targetId)?.name ?? targetId,
    })),
    next: items.length > ITEMS ? shown.at(-1)!.position : null,
  };
}
export type MassPage = Awaited<ReturnType<typeof readMass>>;

// ---------------------------------------------------------------- the worker

const doOne = (
  scope: PlatformScope,
  businessId: string,
  change: MassChange,
  reason: string,
): Promise<Outcome> => {
  if (change.kind === 'business.suspend') return suspendOne(scope, businessId, reason);
  if (change.kind === 'business.plan') {
    const { planId, price } = change;
    return changePlanOne(scope, businessId, { planId, price }, reason);
  }
  if (!isLimitName(change.name)) throw new AppError('plan.limit_unknown');
  return setLimitOne(scope, businessId, change, reason);
};

type Running = { id: string; createdById: string; details: z.output<typeof detailsSchema> };

/** Takes the item for this transaction. False: it is done already, or the work was stopped. */
async function takeItem(
  { tx }: PlatformScope,
  massActionId: string,
  position: number,
  result: { status: 'done' | 'skipped' | 'failed'; problem?: string },
): Promise<boolean> {
  const [open] = await tx.$queryRaw<{ id: string }[]>`
    select "id"::text from "MassAction" where "id" = ${massActionId}::uuid and "status" = 'running'
    for share`;
  if (!open) return false;
  const { count } = await tx.massActionItem.updateMany({
    where: { massActionId, position, status: 'waiting' },
    data: { ...result, endedAt: new Date() },
  });
  return count === 1;
}

/**
 * One business in one transaction, together with the mark that it is done. After a crash either both
 * are saved or neither, so it never happens twice.
 */
async function workOn(
  platform: Platform,
  { id, createdById, details }: Running,
  { position, targetId }: { position: number; targetId: string },
  codeOf: (error: unknown) => string,
): Promise<void> {
  // The one who confirmed it, with the rights of now. The proof was asked at the confirmation.
  const actor = { type: 'support', id: createdById } as const;
  try {
    await platform.withPlatform(actor, async (scope) => {
      const { role } = await authorizePlatform(scope, 'mass.stop');
      if (!mayPlatform(role, 'mass.run') || !mayPlatform(role, details.change.kind)) {
        throw new AppError('access.denied');
      }
      if (!(await takeItem(scope, id, position, { status: 'done' }))) return;
      const outcome = await doOne(scope, targetId, details.change, details.reason);
      if (outcome === 'skipped') {
        await scope.tx.massActionItem.updateMany({
          where: { massActionId: id, position },
          data: { status: 'skipped' },
        });
      }
    });
  } catch (error) {
    // Everything of this business was taken back. When the database is away, this fails too, and the
    // item waits for the next run.
    await platform.withPlatform(actor, (scope) =>
      takeItem(scope, id, position, { status: 'failed', problem: codeOf(error) }),
    );
  }
}

const BATCH = 50;

/** Goes on with every work that runs, until nothing is left, it was stopped, or the time is over. */
export async function runMass(
  platform: Platform,
  { signal, codeOf }: { signal: AbortSignal; codeOf: (error: unknown) => string },
): Promise<number> {
  const system = { type: 'system', id: 'mass-actions' } as const;
  const running = await platform.withPlatform(system, ({ tx }) =>
    tx.massAction.findMany({
      where: { status: 'running' },
      orderBy: { createdAt: 'asc' },
      select: { id: true, createdById: true, details: true },
    }),
  );
  let worked = 0;
  for (const row of running) {
    const mass: Running = { ...row, details: detailsSchema.parse(row.details) };
    while (!signal.aborted) {
      const items = await platform.withPlatform(system, ({ tx }) =>
        tx.massActionItem.findMany({
          where: { massActionId: mass.id, status: 'waiting', massAction: { status: 'running' } },
          orderBy: { position: 'asc' },
          take: BATCH,
          select: { position: true, targetId: true },
        }),
      );
      if (items.length === 0) {
        await finish(platform, mass);
        break;
      }
      for (const item of items) {
        if (signal.aborted) break;
        await workOn(platform, mass, item, codeOf);
        worked += 1;
      }
    }
  }
  return worked;
}

/** Nothing when it was stopped, or another worker was faster. */
const finish = (platform: Platform, { id }: Running) =>
  platform.withPlatform({ type: 'system', id: 'mass-actions' }, async (scope) => {
    const { count } = await scope.tx.massAction.updateMany({
      where: { id, status: 'running', items: { none: { status: 'waiting' } } },
      data: { status: 'done', endedAt: new Date() },
    });
    if (count === 0) return;
    await writePlatformAudit(scope, {
      action: 'mass.done',
      targetType: 'MassAction',
      targetId: id,
      after: (await countsOf(scope, [id]))(id),
    });
  });

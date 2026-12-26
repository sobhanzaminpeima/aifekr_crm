import { z } from 'zod';
import { databaseNow, type Platform, type PlatformScope } from '@/lib/db';
import { addDays, dayIn, periodDays, startOfDay } from '@/lib/time';
import { authorizePlatform } from './authorize';
import { healthSchema } from './operations/retention';

// The adviser of the platform. Every morning it asks the same stored questions and writes down what it
// found. It has no tool: it changes no business, sends nothing, and this file imports nothing that does.

const ZONE = 'Asia/Tehran';
const SHOWN = 10;
const PAGE = 200;
/** From this share of a limit on, the next plan is worth a word. */
const NEAR = 80;

const leaving = z.object({
  id: z.uuid(),
  monthly: z.string(),
  reasons: healthSchema.shape.reasons,
});
const upgrade = z.object({
  id: z.uuid(),
  what: z.enum(['users', 'credits']),
  used: z.number(),
  limit: z.number(),
});
const costly = z.object({ id: z.uuid(), cost: z.string(), monthly: z.string() });
const briefSchema = z.object({
  leaving: z.array(leaving),
  upgrade: z.array(upgrade),
  costly: z.array(costly),
  failing: z.array(z.object({ key: z.string(), since: z.string() })),
});
export type Brief = z.infer<typeof briefSchema>;

async function* everyBusiness(scope: PlatformScope) {
  let before: string | undefined;
  do {
    const rows = await scope.businesses({ status: 'active', before, limit: PAGE });
    yield* rows;
    before = rows.length === PAGE ? rows.at(-1)!.id : undefined;
  } while (before);
}

/** The four questions. The platform reads numbers of a business here, and nothing of its customers. */
export async function questions(scope: PlatformScope): Promise<Brief> {
  const { tx } = scope;
  const now = await databaseNow(tx);
  const day = dayIn(now, ZONE);

  // What a business brings us in a month now is in the last line of its subscription.
  const signals = await tx.$queryRaw<{ id: string; data: unknown; monthly: bigint }[]>`
    select h."businessId"::text as "id", h."data", coalesce(w."monthly", 0)::bigint as "monthly"
    from (select distinct on ("businessId") "businessId", "data" from "BusinessSignal"
        where "kind" = 'health' and "createdAt" > now() - interval '3 days'
        order by "businessId", "day" desc) h
      join "Business" b on b."id" = h."businessId" and b."status" = 'active'
      left join (select distinct on ("businessId") "businessId", "monthly"
           from "SubscriptionEvent" order by "businessId", "createdAt" desc, "id" desc) w
        on w."businessId" = h."businessId"
    where h."data"->>'colour' = 'red'
    -- Each region has its own currency, so the largest of each come in turn.
    order by row_number() over (partition by b."region" order by coalesce(w."monthly", 0) desc, h."businessId"), 1
    limit ${SHOWN}`;

  const month = startOfDay(periodDays(day, 'month', 'jalali').from, ZONE);
  const thisMonth = await scope.costs(month, now);
  const limits = await tx.planLimit.findMany();
  const near: Brief['upgrade'] = [];
  for await (const row of everyBusiness(scope)) {
    const limitOf = async (name: string) => {
      const own = await tx.subscriptionLimit.findUnique({
        where: { businessId_name: { businessId: row.id, name } },
      });
      return own
        ? own.value
        : limits.find((one) => one.planId === row.planId && one.name === name)?.value;
    };
    const credits = thisMonth.find(({ businessId }) => businessId === row.id)?.units ?? 0;
    for (const [what, used] of [
      ['credits', credits],
      ['users', row.members],
    ] as const) {
      const limit = await limitOf(what);
      // One person of one is no sign of growing.
      if (!limit || limit < 2 || used * 100 < limit * NEAR) continue;
      near.push({ id: row.id, what, used, limit });
      break;
    }
  }

  // A whole month of cost beside a month of the price. The assistants are paid in rials.
  const costs = await scope.costs(startOfDay(addDays(day, -30), ZONE), now);
  const worth = await tx.$queryRaw<{ id: string; monthly: bigint }[]>`
    select b."id"::text, coalesce(w."monthly", 0)::bigint as "monthly" from "Business" b
      left join (select distinct on ("businessId") "businessId", "monthly"
           from "SubscriptionEvent" order by "businessId", "createdAt" desc, "id" desc) w
        on w."businessId" = b."id"
    where b."region" = 'iran'`;
  const losses = costs
    .flatMap(({ businessId, cost }) => {
      const found = worth.find(({ id }) => id === businessId);
      return found ? [{ ...found, cost }] : [];
    })
    .filter(({ cost, monthly }) => cost > monthly)
    .toSorted((a, b) => (a.cost - a.monthly > b.cost - b.monthly ? -1 : 1));

  const open = await tx.operationIncident.findMany({
    where: { resolvedAt: null },
    orderBy: { openedAt: 'asc' },
    take: SHOWN,
  });
  return briefSchema.parse({
    leaving: signals.flatMap(({ id, data, monthly }) => {
      const health = healthSchema.safeParse(data);
      return health.success ? [{ id, monthly: String(monthly), reasons: health.data.reasons }] : [];
    }),
    upgrade: near.toSorted((a, b) => b.used / b.limit - a.used / a.limit).slice(0, SHOWN),
    costly: losses
      .slice(0, SHOWN)
      .map(({ id, cost, monthly }) => ({ id, cost: String(cost), monthly: String(monthly) })),
    failing: open.map(({ key, openedAt }) => ({ key, since: openedAt.toISOString() })),
  });
}

const MORNING = 6;
/** For the worker: the brief of this morning, once. */
export async function adviserDay(platform: Platform, at?: Date): Promise<boolean> {
  return platform.withPlatform({ type: 'system', id: 'worker' }, async (scope) => {
    const now = at ?? (await databaseNow(scope.tx));
    const day = dayIn(now, ZONE);
    if (now < new Date(startOfDay(day, ZONE).getTime() + MORNING * 3_600_000)) return false;
    const where = { kind_day: { kind: 'adviser', day: new Date(day) } };
    if (await scope.tx.platformBrief.findUnique({ where })) return false;
    const { count } = await scope.tx.platformBrief.createMany({
      data: [{ kind: 'adviser', day: new Date(day), data: await questions(scope) }],
      skipDuplicates: true,
    });
    return count === 1;
  });
}

/** The last briefs, the newest first, with the names as they are now. */
export async function readBriefs(scope: PlatformScope) {
  await authorizePlatform(scope, 'adviser.view');
  const rows = await scope.tx.platformBrief.findMany({
    where: { kind: 'adviser' },
    orderBy: { day: 'desc' },
    take: 7,
  });
  const briefs = rows.flatMap(({ id, day, data }) => {
    const read = briefSchema.safeParse(data);
    return read.success ? [{ id, day: day.toISOString().slice(0, 10), ...read.data }] : [];
  });
  const ids = briefs.flatMap(({ leaving, upgrade, costly }) =>
    [...leaving, ...upgrade, ...costly].map(({ id }) => id),
  );
  const names = await scope.tx.business.findMany({
    where: { id: { in: [...new Set(ids)] } },
    select: { id: true, name: true, region: true },
  });
  return { briefs, names: new Map(names.map((row) => [row.id, row])) };
}

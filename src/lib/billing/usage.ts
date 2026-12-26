import { databaseNow, type TenantScope } from '@/lib/db';
import { limitOf, type LimitName } from '@/lib/plans/limits';
import { dayIn, instantOf, periodDays } from '@/lib/time';
import { placeOfBusiness } from './rules';
import { openMonth } from './wallet';

export const USES = ['users', 'customers', 'credits', 'automations', 'api_calls'] as const;
export type Use = (typeof USES)[number];

/** How much of each number of the plan is taken now. Credits: what this month has used of its share. */
export async function usesOf(s: TenantScope) {
  const { tx } = s;
  await openMonth(s);
  const { zone, calendar } = await placeOfBusiness(s);
  const today = dayIn(await databaseNow(tx), zone);
  const day = new Date(today);
  const month = instantOf(periodDays(today, 'month', calendar).from, '00:00', zone);
  const used = await tx.walletEntry.aggregate({
    where: {
      kind: { in: ['charge', 'reversal', 'dispute'] },
      bucket: 'included',
      createdAt: { gte: month },
    },
    _sum: { units: true },
  });
  const counts: Record<Use, number> = {
    users: await tx.membership.count({ where: { status: 'active' } }),
    customers: await tx.contact.count({ where: { deletedAt: null, mergedIntoId: null } }),
    credits: Math.max(0, -(used._sum.units ?? 0)),
    automations: await tx.automation.count({ where: { status: 'on', deletedAt: null } }),
    api_calls:
      (await tx.apiUse.aggregate({ where: { day }, _sum: { count: true } }))._sum.count ?? 0,
  };
  const rows = [];
  for (const name of USES)
    rows.push({ name, count: counts[name], limit: await limitOf(s, name satisfies LimitName) });
  return rows;
}

/** For a plan with fewer places than people: who works and who only looks. */
export const seatsOf = ({ tx }: TenantScope) =>
  tx.membership.findMany({
    where: { status: 'active' },
    select: {
      id: true,
      role: true,
      viewOnly: true,
      user: { select: { name: true } },
    },
    orderBy: { createdAt: 'asc' },
  });

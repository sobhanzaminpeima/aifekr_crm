import { z } from 'zod';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { startReading, startWork } from '@/lib/staff/work';
import { limitOf } from '@/lib/plans/limits';
import { cleanText } from '@/lib/text/normalize';
import { creditMonth, placeOfBusiness } from './rules';

// The credits of a business. Included ones come with the plan and end with the month; bought ones
// stay. Every line has a key, so a repeat does nothing, and no line is ever changed.

/** The credits of this month are there. Also when the daily work has not run yet. */
export async function openMonth(s: TenantScope): Promise<string> {
  const month = creditMonth(await databaseNow(s.tx), await placeOfBusiness(s));
  await s.tx.$queryRaw`select wallet_month(${month})::text as done`;
  return month;
}

export type Balance = { included: number; bought: number; isOpen: boolean };
/** `isOpen`: this plan has no limit. */
export async function balanceOf(s: TenantScope): Promise<Balance> {
  const rows = await s.tx.walletEntry.groupBy({ by: ['bucket'], _sum: { units: true } });
  const of = (name: string) => rows.find(({ bucket }) => bucket === name)?._sum.units ?? 0;
  return {
    included: of('included'),
    bought: of('bought'),
    isOpen: (await limitOf(s, 'credits')) === null,
  };
}
export const hasCredit = ({ included, bought, isOpen }: Balance) =>
  isOpen || included > 0 || bought > 0;

/** Takes one unit for a charged event: first what the plan includes, then what was bought. */
export async function takeUnit(s: TenantScope, creditId: string): Promise<void> {
  await openMonth(s);
  const balance = await balanceOf(s);
  if (!hasCredit(balance)) throw new AppError('agent.limit');
  await s.tx.walletEntry.create({
    data: {
      businessId: s.businessId,
      kind: 'charge',
      // Without a limit nothing that was bought is touched.
      bucket: balance.isOpen || balance.included > 0 ? 'included' : 'bought',
      units: -1,
      key: `charge:${creditId}`,
      creditId,
    },
  });
}

/** Gives back what an event took. A second time does nothing. */
export async function giveBack(s: TenantScope, creditId: string): Promise<boolean> {
  const taken = await s.tx.walletEntry.groupBy({
    by: ['bucket'],
    where: { creditId },
    _sum: { units: true },
  });
  const open = taken.find(({ _sum }) => (_sum.units ?? 0) < 0);
  if (!open) return false;
  await s.tx.walletEntry.create({
    data: {
      businessId: s.businessId,
      kind: 'reversal',
      bucket: open.bucket,
      units: -open._sum.units!,
      key: `reversal:${creditId}`,
      creditId,
    },
  });
  return true;
}

const PAGE = 50;
/** Every charged unit with its reason, and every credit that came in. */
export async function walletLines(s: TenantScope, before?: string) {
  await startReading(s, 'subscription.view');
  const rows = await s.tx.walletEntry.findMany({
    where: before && z.uuid().safeParse(before).success ? { id: { lt: before } } : {},
    include: {
      credit: {
        select: { id: true, agent: true, kind: true, issue: true, disputes: true },
      },
      invoice: { select: { number: true } },
    },
    orderBy: { id: 'desc' },
    take: PAGE + 1,
  });
  return { rows: rows.slice(0, PAGE), next: rows.length > PAGE ? rows[PAGE - 1]!.id : null };
}

const disputeInput = z.strictObject({ creditId: z.uuid(), reason: z.string() });
/** The owner says that a unit was charged wrongly. A person of the platform answers. */
export async function dispute(s: TenantScope, raw: z.input<typeof disputeInput>): Promise<void> {
  await startWork(s, 'subscription.change');
  const input = disputeInput.parse(raw);
  const reason = cleanText(input.reason);
  if (reason.length < 3 || reason.length > 500) throw new AppError('billing.reason');
  const charge = await s.tx.walletEntry.findFirst({
    where: { creditId: input.creditId, kind: 'charge' },
  });
  if (!charge) throw new AppError('not_found');
  const was = await s.tx.creditDispute.findFirst({ where: { creditId: input.creditId } });
  if (was) throw new AppError('billing.disputed');
  const { id } = await s.tx.creditDispute.create({
    data: {
      businessId: s.businessId,
      creditId: input.creditId,
      reason,
      actorType: s.actor.type,
      actorId: s.actor.id,
    },
    select: { id: true },
  });
  await writeAudit(s, {
    action: 'billing.dispute',
    targetType: 'CreditDispute',
    targetId: id,
    after: { creditId: input.creditId },
  });
}

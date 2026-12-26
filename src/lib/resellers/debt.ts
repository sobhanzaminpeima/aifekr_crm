import type { Prisma } from '@/lib/db';

// What not paying leads to. Only numbers, no database: /partner, /admin and the worker ask the same.

const DAY = 86_400_000;
export type Stage = 'good' | 'late' | 'blocked' | 'released';
type Bill = { id: string; total: bigint; dueAt: Date };

/**
 * Money pays the oldest invoice first. A later month in which more came back than was sold counts for
 * the months before it. `covered`: payments and corrections together.
 */
export function billStates<Row extends Bill>(
  bills: readonly Row[],
  covered: bigint,
  now: Date,
): (Row & { open: bigint; state: 'paid' | 'open' | 'late' })[] {
  const sums: bigint[] = [];
  bills.reduce((sum, { total }, i) => (sums[i] = sum + total), 0n);
  let least: bigint | undefined;
  const needed = sums
    .toReversed()
    .map((sum) => (least = least === undefined || sum < least ? sum : least))
    .toReversed();
  return bills.map((bill, i) => {
    const before = i === 0 ? 0n : needed[i - 1]!;
    const missing = needed[i]! - (covered > before ? covered : before);
    const open = missing > 0n ? missing : 0n;
    return { ...bill, open, state: open === 0n ? 'paid' : bill.dueAt < now ? 'late' : 'open' };
  });
}

/** From the oldest invoice that is late, by the days of the contract. */
export function stageOf(
  states: readonly { state: string; dueAt: Date }[],
  { blockDays, graceDays }: { blockDays: number; graceDays: number },
  now: Date,
): Stage {
  const late = states.find(({ state }) => state === 'late');
  if (!late) return 'good';
  const days = Math.floor((now.getTime() - late.dueAt.getTime()) / DAY);
  if (days >= blockDays + graceDays) return 'released';
  return days >= blockDays ? 'blocked' : 'late';
}

type Reads = Pick<Prisma.TransactionClient, 'resellerInvoice' | 'resellerEntry'>;
export async function billsOf(tx: Reads, resellerId: string, now: Date) {
  const bills = await tx.resellerInvoice.findMany({
    where: { resellerId },
    orderBy: { fromAt: 'asc' },
  });
  const { _sum } = await tx.resellerEntry.aggregate({
    where: { resellerId, kind: { in: ['payment', 'correction'] } },
    _sum: { amount: true },
  });
  return billStates(bills, _sum.amount ?? 0n, now);
}

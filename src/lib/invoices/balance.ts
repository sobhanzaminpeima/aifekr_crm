import type { Day } from '@/lib/time';

// The one place that says what an invoice still costs. Nothing of it is stored.

export type Sums = { total: bigint; paid: bigint; refunded: bigint; credited: bigint };

/** Positive: the customer owes it. Negative: the business has to give it back. */
export const balanceOf = ({ total, paid, refunded, credited }: Sums): bigint =>
  total - credited - (paid - refunded);
export const openOf = (sums: Sums): bigint => {
  const balance = balanceOf(sums);
  return balance > 0n ? balance : 0n;
};
export const owedOf = (sums: Sums): bigint => {
  const balance = balanceOf(sums);
  return balance < 0n ? -balance : 0n;
};

export const STATES = ['draft', 'open', 'overdue', 'part', 'paid', 'credited', 'refund'] as const;
export type InvoiceState = (typeof STATES)[number];
/** What a person calls the state of an invoice today. */
export function stateOf(
  invoice: Sums & { status: string; dueOn: Day | null },
  today: Day,
): InvoiceState {
  if (invoice.status === 'draft') return 'draft';
  if (owedOf(invoice) > 0n) return 'refund';
  if (openOf(invoice) === 0n)
    return invoice.credited === invoice.total && invoice.total > 0n ? 'credited' : 'paid';
  if (invoice.dueOn !== null && invoice.dueOn < today) return 'overdue';
  return invoice.paid > invoice.refunded ? 'part' : 'open';
}

/**
 * The part of an amount that belongs to `count` more of `quantity` pieces, when `before` have gone
 * already. All parts together are exactly the amount.
 */
export function shareOf(
  amount: bigint,
  quantity: number,
  before: number,
  count: number,
  step: bigint,
): bigint {
  const upTo = (pieces: number) =>
    pieces === quantity ? amount : ((amount * BigInt(pieces)) / (BigInt(quantity) * step)) * step;
  return upTo(before + count) - upTo(before);
}

export type Part = { id: string; dueOn: Day; amount: bigint };
/** Money fills the instalments in the order of their days, so none of them stores what it got. */
export function partsOf<P extends Part>(
  parts: readonly P[],
  settled: bigint,
  today: Day,
): (P & { left: bigint; state: 'paid' | 'overdue' | 'open' })[] {
  let money = settled > 0n ? settled : 0n;
  return [...parts]
    .sort((a, b) => (a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : 0))
    .map((part) => {
      const got = money > part.amount ? part.amount : money;
      money -= got;
      const left = part.amount - got;
      return {
        ...part,
        left,
        state: left === 0n ? 'paid' : part.dueOn < today ? 'overdue' : 'open',
      };
    });
}

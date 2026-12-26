// Who stays and who leaves, from the lines that the database writes at every change of a subscription.

export type Line = {
  businessId: string;
  at: Date;
  /** What it pays in a month from now on, and what it paid before. */
  monthly: bigint;
  before: bigint;
  currency: string | null;
};
export type Renewal = {
  /** Businesses that paid at the first moment. */
  start: number;
  /** Those of them that still pay at the last one. */
  kept: number;
  /** In percent with one digit. null: nobody paid at the start. */
  rate: number | null;
  /** What the ones who left had paid in a month, for each currency. */
  lost: { currency: string; amount: bigint }[];
  /** What the ones who stayed pay at the end. */
  income: { currency: string; amount: bigint }[];
};

/**
 * The rate of renewal of one span: of all who paid at `from`, the part that also pays at `until`.
 * Somebody who left and came back within it has stayed. A new customer counts from the next span on.
 */
export function renewalOf(lines: readonly Line[], from: Date, until: Date): Renewal {
  const states = new Map<string, { atStart?: Line; atEnd?: Line }>();
  for (const line of [...lines].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    const one = states.get(line.businessId) ?? {};
    if (line.at < from) one.atStart = line;
    if (line.at < until) one.atEnd = line;
    states.set(line.businessId, one);
  }
  const lost = new Map<string, bigint>();
  const income = new Map<string, bigint>();
  const add = (sums: Map<string, bigint>, { currency }: Line, amount: bigint) => {
    if (currency) sums.set(currency, (sums.get(currency) ?? 0n) + amount);
  };
  let [start, kept] = [0, 0];
  for (const { atStart, atEnd } of states.values()) {
    if (!atStart || atStart.monthly <= 0n) continue;
    start += 1;
    if (atEnd && atEnd.monthly > 0n) {
      kept += 1;
      add(income, atEnd, atEnd.monthly);
    } else add(lost, atStart, atStart.monthly);
  }
  const list = (sums: Map<string, bigint>) =>
    [...sums].map(([currency, amount]) => ({ currency, amount }));
  return {
    start,
    kept,
    rate: start === 0 ? null : Math.round((kept * 1000) / start) / 10,
    lost: list(lost),
    income: list(income),
  };
}

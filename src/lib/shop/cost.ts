/**
 * The average cost of a piece after goods came in: the rule of AIFekr (`src/lib/inventory/stock.ts`,
 * commit 1e55843), rewritten for whole numbers. An empty stock takes the new cost as it is. Goods
 * that leave go at the average, and goods that come back return at the cost they left at.
 */
export function averageCost(
  onHand: number,
  current: bigint,
  incoming: number,
  unitCost: bigint,
): bigint {
  if (incoming <= 0) return current;
  if (onHand <= 0) return unitCost;
  const all = BigInt(onHand + incoming);
  const value = BigInt(onHand) * current + BigInt(incoming) * unitCost;
  return (2n * value + all) / (2n * all);
}

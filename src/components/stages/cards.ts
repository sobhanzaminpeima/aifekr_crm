import { add, type CurrencyCode, type Money } from '@/lib/money';
import type { ReactNode } from 'react';

export type Stage = { id: string; name: string };
export type StageCard = {
  id: string;
  stage: string;
  /** What it is about; also its name for screen readers. */
  title: string;
  customer?: string;
  amount?: Money;
  /** The next step and its time. */
  next?: ReactNode;
  late?: boolean;
  owner?: string;
  href?: string;
};

/** The cards of one stage. What is late rises by itself; otherwise the given order stays. */
export const cardsIn = (cards: readonly StageCard[], stage: string): StageCard[] =>
  cards
    .filter((card) => card.stage === stage)
    .sort((one, other) => Number(other.late ?? false) - Number(one.late ?? false));

/** The sum of a stage, one for each currency, because currencies are never added together. */
export function sumsOf(cards: readonly StageCard[]): Money[] {
  const sums = new Map<CurrencyCode, Money>();
  for (const { amount } of cards) {
    if (!amount) continue;
    const before = sums.get(amount.currency);
    sums.set(amount.currency, before ? add(before, amount) : amount);
  }
  return [...sums.values()];
}

/** The stage beside this one: 1 is the next, -1 the one before. */
export const stageBeside = (
  stages: readonly Stage[],
  id: string,
  step: 1 | -1,
): Stage | undefined => {
  const at = stages.findIndex((stage) => stage.id === id);
  return at < 0 ? undefined : stages[at + step];
};

import { z } from 'zod';
import { addDays, instantOf, wallClock } from '@/lib/time';

// The rules of a message that nobody has asked for. Ported from the follow-up engine of AIFekr
// (policy.ts): quiet hours over midnight, caps with the moment they open again, and a customer who
// said no is never written to. Pure, so that every rule has a test.

const hour = z.int().min(0).max(23);
export const outreachSettings = z.strictObject({
  on: z.boolean().default(false),
  /** With whose rights it looks and suggests: whoever switched it on. */
  runnerId: z.uuid().nullable().default(null),
  /** So many days without an answer. */
  silentDays: z.int().min(1).max(60).default(4),
  /** From here on nothing arrives, until the other hour. */
  quietFrom: hour.default(21),
  quietUntil: hour.default(9),
  /** To one customer, in seven days. */
  perWeek: z.int().min(1).max(3).default(1),
  text: z.string().max(1000).default(''),
});
export type OutreachSettings = z.output<typeof outreachSettings>;

const DAY = 86_400_000;

/** null: now is a good time. Otherwise the first moment that is. */
export function quietOver(
  now: Date,
  { quietFrom, quietUntil }: Pick<OutreachSettings, 'quietFrom' | 'quietUntil'>,
  zone: string,
): Date | null {
  if (quietFrom === quietUntil) return null;
  const { day, time } = wallClock(now, zone);
  const at = Number(time.slice(0, 2));
  const isQuiet =
    quietFrom < quietUntil
      ? at >= quietFrom && at < quietUntil
      : at >= quietFrom || at < quietUntil;
  if (!isQuiet) return null;
  const over = `${String(quietUntil).padStart(2, '0')}:00`;
  return instantOf(at < quietUntil ? day : addDays(day, 1), over, zone);
}

/** null: one more is fine. Otherwise when the oldest that counts is a week old. */
export function capOpens(sent: readonly Date[], now: Date, perWeek: number): Date | null {
  const week = sent
    .filter((at) => now.getTime() - at.getTime() < 7 * DAY)
    .toSorted((a, b) => a.getTime() - b.getTime());
  return week.length < perWeek ? null : new Date(week[week.length - perWeek]!.getTime() + 7 * DAY);
}

export type LeadFacts = {
  /** Days since the customer wrote. null: never. */
  heard: number | null;
  /** 0 at the first step of the pipeline, 1 at the last open one. */
  progress: number;
  isBig: boolean;
  hasQuote: boolean;
  /** Days without any change. */
  still: number;
};
export const LEAD_REASONS = ['wrote', 'far', 'big', 'quoted', 'cold'] as const;
export type LeadReason = (typeof LEAD_REASONS)[number];
/** From 0 to 100, and why. The same facts always give the same score. */
export function scoreOf(facts: LeadFacts): { score: number; reasons: LeadReason[] } {
  const parts: [LeadReason, number][] = [
    ['wrote', facts.heard === null ? 0 : facts.heard <= 2 ? 35 : facts.heard <= 7 ? 20 : 0],
    ['far', Math.round(30 * Math.min(1, Math.max(0, facts.progress)))],
    ['big', facts.isBig ? 15 : 0],
    ['quoted', facts.hasQuote ? 20 : 0],
    ['cold', facts.still > 30 ? -25 : 0],
  ];
  const sum = parts.reduce((total, [, points]) => total + points, 0);
  return {
    score: Math.min(100, Math.max(0, sum)),
    reasons: parts.filter(([, points]) => points !== 0).map(([name]) => name),
  };
}
/** From here on somebody should speak with them today. */
export const READY_SCORE = 60;

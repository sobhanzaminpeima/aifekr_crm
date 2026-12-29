import { createHash } from 'node:crypto';

// The journeys that keep customers (docs/RETENTION.md, section 2). Only what is fixed stands here.
// On or off, the text and the size of the comparison group are rows that a person of ours changes.

type Info = {
  /** The higher one goes first when only some fit into the week. */
  priority: number;
  /** After so many days the message is no longer true or useful. */
  days: number;
  /** Something the owner has to know. It does not count for the limit of the week. */
  essential?: true;
  /** Needs the consent of the person. */
  marketing?: true;
  /** What stops it: the goal is reached. An answer of the business stops all of these. */
  goal?: 'started' | 'feature' | 'use' | 'solved';
};
export const JOURNEYS = {
  welcome: { priority: 100, days: 7, essential: true, goal: 'started' },
  after_leaving: { priority: 95, days: 7, essential: true },
  bad_experience: { priority: 90, days: 7, goal: 'solved' },
  use_falls: { priority: 80, days: 7, goal: 'use' },
  first_result: { priority: 75, days: 7 },
  first_steps: { priority: 70, days: 4, goal: 'started' },
  year_results: { priority: 65, days: 14 },
  monthly: { priority: 60, days: 10 },
  weekly: { priority: 50, days: 5 },
  unused_feature: { priority: 40, days: 14, goal: 'feature' },
  anniversary: { priority: 30, days: 7 },
  reason_fixed: { priority: 20, days: 30, marketing: true },
} as const satisfies Record<string, Info>;

export type Journey = keyof typeof JOURNEYS;
export const JOURNEY_NAMES = Object.keys(JOURNEYS) as Journey[];
export const isJourney = (name: string): name is Journey => Object.hasOwn(JOURNEYS, name);
export const infoOf = (journey: Journey): Info => JOURNEYS[journey];

/** What an owner may turn off. The welcome and the word about the own data after leaving always come. */
export const OPTIONAL = JOURNEY_NAMES.filter((name) => !infoOf(name).essential);

/** Two in seven days, across all journeys. */
export const WEEK_LIMIT = 2;
/** So long after a message we still look whether its goal was reached. */
export const RESULT_DAYS = 14;

/**
 * Whether this business belongs to the group that gets no message, for the comparison. Always the same
 * answer, so that nobody changes the group. Ported from holdoutVariant() of the follow-up of AIFekr.
 */
export function isHeld(businessId: string, journey: string, percent: number): boolean {
  if (percent <= 0) return false;
  const hash = createHash('sha256').update(`${journey}:${businessId}`).digest('hex');
  return parseInt(hash.slice(0, 8), 16) % 100 < percent;
}

/** Whether `hour` lies in the quiet time, which may go over midnight. The same twice: never quiet. */
export const isQuiet = (hour: number, from: number, to: number): boolean =>
  from <= to ? hour >= from && hour < to : hour >= from || hour < to;

/** Puts the numbers into a text of ours. An unknown name stays as it was written. */
export const fillText = (text: string, data: Record<string, string>): string =>
  text.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.hasOwn(data, name) ? data[name]! : whole,
  );

/** The numbers that a text of a journey may name. */
export const TEXT_NUMBERS: Partial<Record<Journey, readonly string[]>> = {
  weekly: ['answered', 'unanswered', 'approved', 'deals'],
  monthly: ['answered', 'unanswered', 'deals', 'before'],
  year_results: ['answered', 'deals', 'day'],
  anniversary: ['years'],
};

/** Where the day stands on which a reason for leaving was put right, in days since 1970. */
export const fixedName = (reason: string): string => `fixed_${reason}`;

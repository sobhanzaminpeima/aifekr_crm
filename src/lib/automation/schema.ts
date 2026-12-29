import { z } from 'zod';
import type { SubjectKind } from '@/lib/events';
import { cleanLine, cleanText } from '@/lib/text/normalize';

/** What an automation can ask, wait for and do. Pages, tests and the worker all read this. */
const short = z.string().max(400).transform(cleanLine).pipe(z.string().min(1).max(200));
const long = z.string().max(2000).transform(cleanText).pipe(z.string().min(1).max(1000));
/** In the smallest unit of the currency of the subject. */
const amount = z.string().regex(/^\d{1,16}$/);

export const condition = z.discriminatedUnion('field', [
  z.strictObject({ do: z.literal('if'), field: z.literal('amount_from'), value: amount }),
  z.strictObject({ do: z.literal('if'), field: z.literal('amount_to'), value: amount }),
  z.strictObject({ do: z.literal('if'), field: z.literal('tag'), value: short }),
  z.strictObject({ do: z.literal('if'), field: z.literal('no_tag'), value: short }),
  z.strictObject({ do: z.literal('if'), field: z.literal('stage'), value: z.uuid() }),
  /** After a wait: the deal is open, the money is not there, or nobody has answered. */
  z.strictObject({ do: z.literal('if'), field: z.literal('still_open'), value: z.literal('yes') }),
]);
export const FIELDS = ['amount_from', 'amount_to', 'tag', 'no_tag', 'stage', 'still_open'] as const;
export type Field = (typeof FIELDS)[number];

const MAX_WAIT = 60 * 24 * 60;
const wait = z.strictObject({ do: z.literal('wait'), minutes: z.int().min(1).max(MAX_WAIT) });

export const actions = [
  z.strictObject({ do: z.literal('task'), title: short, days: z.int().min(0).max(90) }),
  z.strictObject({ do: z.literal('note'), text: long }),
  z.strictObject({ do: z.literal('tell'), text: short, to: z.enum(['owner', 'runner']) }),
  z.strictObject({ do: z.literal('move'), stageId: z.uuid() }),
  z.strictObject({ do: z.literal('add_tag'), tag: short }),
  /** Never sent by itself: it waits as a slip until somebody says yes. */
  z.strictObject({ do: z.literal('message'), text: long }),
] as const;
export const ACTION_NAMES = ['task', 'note', 'tell', 'move', 'add_tag', 'message'] as const;
export type ActionName = (typeof ACTION_NAMES)[number];

export const step = z.union([condition, wait, ...actions]);
export type Step = z.output<typeof step>;
export type ActionStep = Extract<Step, { do: ActionName }>;
export const isAction = (one: Step): one is ActionStep => one.do !== 'if' && one.do !== 'wait';
export const steps = z.array(step).min(1).max(20);

/** What fits to a subject. Anything else would never be true, or never work. */
const OPENABLE: SubjectKind[] = ['deal', 'order', 'invoice', 'conversation', 'task'];
const PRICED: SubjectKind[] = ['deal', 'order', 'invoice'];
export function fits(one: Step, subject: SubjectKind): boolean {
  if (one.do === 'move') return subject === 'deal';
  if (one.do !== 'if') return true;
  if (one.field === 'stage') return subject === 'deal';
  if (one.field === 'still_open') return OPENABLE.includes(subject);
  if (one.field === 'amount_from' || one.field === 'amount_to') return PRICED.includes(subject);
  return true;
}

export type LogLine = {
  step: number;
  do: Step['do'];
  /** `would`: a test run writes nothing. */
  what: 'yes' | 'no' | 'waits' | 'done' | 'would' | 'refused';
  at: string;
  id?: string;
  reason?: string;
};
export const logOf = (json: unknown) =>
  z.array(z.custom<LogLine>((one) => typeof one === 'object' && one !== null)).parse(json);

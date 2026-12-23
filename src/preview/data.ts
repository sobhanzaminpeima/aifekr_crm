import { money } from '@/lib/money';
import { shop } from '@/messages/preview';
import type { State } from './view';

export const ZONE = 'Asia/Tehran';
/** The prototypes always show the same morning: Wednesday, 2 Dey 1405. */
export const NOW = new Date('2026-12-23T06:50:00Z');

/** Written left to right wherever they appear in a sentence. */
export const codes = {
  order: 'SH-1204',
  invoice: 'INV-1405-0871',
  tracking: 'RX 4821 0937 55 IR',
  coupon: 'TERMEH15',
  model: 'HD-207',
  orderTwo: 'SH-1206',
  file: 'MA-1187',
  fileTwo: 'MA-1202',
  fileOld: 'MA-1093',
} as const;

const toman = (amount: bigint) => money(amount * 10n, 'IRR');
export const amounts = {
  debt: toman(4_850_000n),
  cost: toman(321_000n),
  sales: toman(31_200_000n),
  soldToday: toman(18_500_000n),
  goal: toman(25_000_000n),
  blouse: toman(1_280_000n),
} as const;
export const numbers = { orders: 23, lateDays: 10, goalPercent: 74, people: 214 } as const;

export type AgentId = Exclude<keyof typeof shop.agents, 'lead'>;
/** What each agent did this morning, the latest first. */
export const agents: readonly { id: AgentId; time: string; count: number }[] = [
  { id: 'responder', time: '10:05', count: 14 },
  { id: 'finance', time: '09:50', count: 11 },
  { id: 'retention', time: '09:30', count: 214 },
  { id: 'followup', time: '09:15', count: 3 },
  { id: 'recorder', time: '09:10', count: 9 },
  { id: 'stock', time: '08:20', count: 48 },
];

export type SlipKind = keyof typeof shop.slips;
export type Slip = {
  id: string;
  kind: SlipKind;
  agent: AgentId;
  time: string;
  /** Risky work is asked twice and can never be taken back. */
  risky?: true;
};
const slips: readonly Slip[] = [
  { id: 'debt', kind: 'debt', agent: 'finance', time: '09:50' },
  { id: 'coupon', kind: 'coupon', agent: 'retention', time: '09:30', risky: true },
  { id: 'silent', kind: 'silent', agent: 'followup', time: '09:15' },
  { id: 'stock', kind: 'stock', agent: 'stock', time: '08:20' },
];
/** The purchase that the stock agent suggests. */
export const purchase = { now: 5, count: 40 } as const;

export type TalkKind = keyof typeof shop.talks;
export type Line = { from: 'customer' | 'agent' | 'you'; text: string; time: string };
export type Talk = {
  id: string;
  kind: TalkKind;
  name: string;
  /** Who has to answer now. */
  turn: 'you' | 'agent' | 'done';
  unhappy?: true;
  lines: readonly Line[];
  draft?: string;
  bought: { count: number; total: ReturnType<typeof money> };
};
const say = shop.talks;
const talks: readonly Talk[] = [
  {
    id: 'maryam',
    kind: 'maryam',
    name: say.maryam.name,
    turn: 'you',
    unhappy: true,
    lines: [
      { from: 'customer', text: say.maryam.messages.one, time: '09:31' },
      { from: 'customer', text: say.maryam.messages.two, time: '09:33' },
    ],
    draft: say.maryam.draft,
    bought: { count: 6, total: toman(12_400_000n) },
  },
  {
    id: 'nova',
    kind: 'nova',
    name: say.nova.name,
    turn: 'you',
    lines: [{ from: 'customer', text: say.nova.messages.one, time: '09:12' }],
    bought: { count: 2, total: toman(9_360_000n) },
  },
  {
    id: 'elham',
    kind: 'elham',
    name: say.elham.name,
    turn: 'you',
    lines: [{ from: 'customer', text: say.elham.messages.one, time: '08:47' }],
    draft: say.elham.draft,
    bought: { count: 3, total: toman(5_740_000n) },
  },
  {
    id: 'sara',
    kind: 'sara',
    name: say.sara.name,
    turn: 'agent',
    lines: [
      { from: 'customer', text: say.sara.messages.one, time: '09:58' },
      { from: 'agent', text: say.sara.messages.two, time: '09:58' },
      { from: 'customer', text: say.sara.messages.three, time: '10:04' },
      { from: 'agent', text: say.sara.messages.four, time: '10:05' },
    ],
    bought: { count: 0, total: toman(0n) },
  },
  {
    id: 'tabatabaei',
    kind: 'tabatabaei',
    name: say.tabatabaei.name,
    turn: 'done',
    lines: [
      { from: 'you', text: say.tabatabaei.messages.one, time: '11:20' },
      { from: 'customer', text: say.tabatabaei.messages.two, time: '11:46' },
    ],
    bought: { count: 9, total: toman(68_900_000n) },
  },
  {
    id: 'fatemeh',
    kind: 'fatemeh',
    name: say.fatemeh.name,
    turn: 'done',
    lines: [
      { from: 'customer', text: say.fatemeh.messages.one, time: '18:12' },
      { from: 'agent', text: say.fatemeh.messages.two, time: '18:13' },
    ],
    bought: { count: 4, total: toman(8_150_000n) },
  },
];

export type TaskId = keyof typeof shop.tasks;
const taskIds = Object.keys(shop.tasks) as TaskId[];

/** A busy day: the same kinds of work for many more people. */
const busy = {
  talks: [
    ...talks,
    ...shop.moreNames.flatMap((name, index): Talk[] => {
      const base = talks[2 + (index % 4)]!;
      return [{ ...base, id: `more-${index}`, name }];
    }),
  ],
  slips: [
    ...slips,
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((n): Slip => {
      const base = slips[n % 2 ? 2 : 3]!;
      return { ...base, id: `${base.id}-${n}` };
    }),
  ],
};
const long: readonly Talk[] = talks.map((talk) =>
  talk.id === 'maryam'
    ? {
        ...talk,
        name: shop.long.name,
        lines: [...talk.lines, { from: 'customer', text: shop.long.message, time: '09:34' }],
        bought: { count: 1284, total: toman(987_654_321_000n) },
      }
    : talk,
);

export type Shop = {
  talks: readonly Talk[];
  slips: readonly Slip[];
  tasks: readonly TaskId[];
};
export function shopIn(state: State): Shop {
  if (state === 'empty') return { talks: [], slips: [], tasks: [] };
  if (state === 'many') return { ...busy, tasks: taskIds };
  return { talks: state === 'long' ? long : talks, slips, tasks: taskIds };
}

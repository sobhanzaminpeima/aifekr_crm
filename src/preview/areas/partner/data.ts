import { add, money, percentOf, type Money } from '@/lib/money';
import { partner } from '@/messages/preview';
import { addDays, type Day } from '@/lib/time';
import { fa, TODAY, toman } from '../../business/data';
import { fill } from '../../parts/text';
import { samples } from '../../samples';

const text = partner.home;

export const PARTNER_COLOUR = samples.green;
export type Plan = keyof typeof text.plans;
export type Standing = keyof typeof text.states;
export const PLANS = Object.keys(text.plans) as readonly Plan[];

/** SPEC section 7, and the starting discount of SUPER-ADMIN. */
export const fullPrice: Record<Plan, Money> = { basic: toman(990_000), pro: toman(2_490_000) };
const DISCOUNT = 30;
export const priceOf = (plan: Plan): Money => percentOf(fullPrice[plan], String(100 - DISCOUNT));
export const USERS: Record<Plan, number> = { basic: 3, pro: 10 };
export const CREDIT = toman(30_000_000);

export type Client = {
  id: string;
  name: string;
  plan: Plan;
  standing: Standing;
  renews: Day;
  active: number;
  messages: number;
  fresh?: boolean;
};
const client = (
  id: keyof typeof text.names,
  plan: Plan,
  standing: Standing,
  days: number,
  active: number,
  messages: number,
): Client => ({
  id,
  name: text.names[id],
  plan,
  standing,
  renews: addDays(TODAY, days),
  active,
  messages,
});
/** The names that need something come first. */
export const startClients: readonly Client[] = [
  client('saba', 'basic', 'near', 3, 2, 318),
  client('yalda', 'pro', 'near', 6, 6, 4_120),
  client('golestan', 'basic', 'trial', 9, 1, 74),
  client('nila', 'pro', 'active', 15, 8, 6_904),
  client('sepehr', 'pro', 'active', 19, 5, 2_377),
  client('mahoor', 'pro', 'active', 22, 4, 1_560),
  client('arvand', 'pro', 'active', 26, 9, 5_213),
];
export const manyClients: readonly Client[] = [
  ...startClients,
  ...Array.from({ length: 9 }, (_, index) => {
    const base = startClients[index % startClients.length]!;
    return { ...base, id: `more-${index}`, name: fill(text.long, fa, { n: index + 1 }) };
  }),
];

export type Entry = { id: string; day: string; what: string; amount: Money };
const { days, opening, payment, renewal } = text.account;
export const renewalOf = ({ name, plan }: Pick<Client, 'name' | 'plan'>): string =>
  fill(renewal, fa, { name, plan: text.plans[plan] });
const start = toman(6_972_000);
/** Oldest first. A correction is a new line, never a change of an old one. */
export const startEntries: readonly Entry[] = [
  { id: 'opening', day: days[0], what: opening, amount: start },
  { id: 'payment', day: days[1], what: payment, amount: money(-start.amount, 'IRR') },
  ...(['yalda', 'nila', 'sepehr', 'mahoor', 'arvand'] as const).map((id, index) => ({
    id,
    day: days[index + 2]!,
    what: renewalOf({ name: text.names[id], plan: 'pro' }),
    amount: priceOf('pro'),
  })),
];

/** Every line with what was owed after it. */
export function withBalance(entries: readonly Entry[]) {
  let balance = money(0n, 'IRR');
  return entries.map((entry) => {
    balance = add(balance, entry.amount);
    return { ...entry, balance };
  });
}

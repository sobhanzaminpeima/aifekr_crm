import type { Action } from '@/lib/access/actions';
import type { MessageKey } from '@/lib/i18n/translate';

export type Group = 'business' | 'customers' | 'talk' | 'orders' | 'money' | 'stock' | 'more';

/** The first word of an action decides its place on the page. */
const GROUPS: Record<Group, readonly string[]> = {
  business: [
    'business',
    'module',
    'branch',
    'role',
    'staff',
    'audit',
    'field',
    'automation',
    'channel',
    'api_key',
    'agent',
    'data',
  ],
  customers: ['customer', 'deal', 'task'],
  talk: ['conversation', 'ticket', 'knowledge'],
  orders: ['order', 'quote', 'discount', 'product', 'price', 'pos'],
  money: ['invoice', 'payment', 'contract', 'report', 'accounting'],
  stock: ['stock', 'purchase', 'production'],
  more: ['campaign', 'loyalty', 'project', 'appointment', 'case', 'attendance', 'payroll'],
};

/** The text of an action. A test checks that each one that a role may hold has it. */
export const textKeyOf = (action: Action) =>
  `staff.actions.${action}` as Extract<MessageKey, `staff.actions.${string}`>;

/** The offered actions in groups, in the order of the page, without empty groups. */
export function inGroups(offered: readonly Action[]): { group: Group; actions: Action[] }[] {
  return (Object.keys(GROUPS) as Group[])
    .map((group) => ({
      group,
      actions: offered.filter((name) => GROUPS[group].includes(name.split('.')[0]!)),
    }))
    .filter(({ actions }) => actions.length > 0);
}

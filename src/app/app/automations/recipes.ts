import type { EventType } from '@/lib/events';
import type { Step } from '@/lib/automation/schema';
import type { Translate } from '@/lib/i18n/translate';

export const RECIPES = ['big', 'thanks', 'late', 'hello', 'blank'] as const;
export type Recipe = (typeof RECIPES)[number];
type Content = { trigger: EventType; steps: Step[] };

/** 20 million toman, or 500 dollars. The owner changes it in the builder. */
const BIG = { IRR: '200000000', USD: '50000' } as const;

export function recipe(t: Translate, name: Recipe, currency: 'IRR' | 'USD'): Content {
  const customer = '{customer}';
  switch (name) {
    case 'big':
      return {
        trigger: 'deal.created',
        steps: [
          { do: 'if', field: 'amount_from', value: BIG[currency] },
          { do: 'task', title: t('automation.recipes.big.task', { customer }), days: 0 },
          { do: 'wait', minutes: 3 * 24 * 60 },
          { do: 'if', field: 'still_open', value: 'yes' },
          { do: 'tell', text: t('automation.recipes.big.tell', { customer }), to: 'owner' },
        ],
      };
    case 'thanks':
      return {
        trigger: 'order.paid',
        steps: [
          { do: 'add_tag', tag: t('automation.recipes.thanks.tag') },
          { do: 'message', text: t('automation.recipes.thanks.message', { customer }) },
        ],
      };
    case 'late':
      return {
        trigger: 'invoice.overdue',
        steps: [{ do: 'task', title: t('automation.recipes.late.task', { customer }), days: 1 }],
      };
    case 'hello':
      return {
        trigger: 'customer.created',
        steps: [{ do: 'task', title: t('automation.recipes.hello.task', { customer }), days: 1 }],
      };
    case 'blank':
      return { trigger: 'customer.created', steps: [] };
  }
}

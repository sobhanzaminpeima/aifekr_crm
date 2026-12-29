import { z } from 'zod';
import { FIELDS, ACTION_NAMES, type Step } from '@/lib/automation/schema';
import { AppError } from '@/lib/errors';
import { parseMoney, type CurrencyCode } from '@/lib/money';
import { toLatinDigits } from '@/lib/text/digits';
import { minutesOf } from './draft';

const text = z.string().max(3000);
const typed = z
  .array(
    z.strictObject({
      do: z.enum(['if', 'wait', ...ACTION_NAMES]),
      field: z.enum(FIELDS),
      value: text,
      count: text,
      unit: z.enum(['minutes', 'hours', 'days']),
      text,
      days: text,
      to: z.enum(['owner', 'runner']),
      stageId: text,
    }),
  )
  .max(20);

/** What the builder sends → the steps. The service checks them once more. */
export function readSteps(json: string, currency: CurrencyCode): Step[] {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new AppError('automation.content');
  }
  const read = typed.safeParse(raw);
  if (!read.success) throw new AppError('automation.content');
  const number = (from: string) => {
    const digits = toLatinDigits(from).replace(/[\u066c\u060c,\s]/g, '');
    if (!/^\d{1,6}$/.test(digits)) throw new AppError('automation.content');
    return Number(digits);
  };
  return read.data.map((one): Step => {
    switch (one.do) {
      case 'if': {
        const { field, value } = one;
        if (field === 'still_open') return { do: 'if', field, value: 'yes' };
        if (field === 'stage') return { do: 'if', field, value: one.stageId };
        if (field === 'tag' || field === 'no_tag') return { do: 'if', field, value };
        const amount = parseMoney(value, currency);
        if (!amount.ok) throw new AppError('automation.content');
        return { do: 'if', field, value: String(amount.money.amount) };
      }
      case 'wait':
        return { do: 'wait', minutes: minutesOf(number(one.count), one.unit) };
      case 'task':
        return { do: 'task', title: one.text, days: number(one.days) };
      case 'tell':
        return { do: 'tell', text: one.text, to: one.to };
      case 'move':
        return { do: 'move', stageId: one.stageId };
      case 'add_tag':
        return { do: 'add_tag', tag: one.value };
      case 'note':
      case 'message':
        return { do: one.do, text: one.text };
    }
  });
}

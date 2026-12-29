import type { Field, Step, ActionName } from '@/lib/automation/schema';
import type { Locale } from '@/lib/i18n/locale';
import { localDigits } from '@/lib/text/digits';
import { toDecimalText, type CurrencyCode } from '@/lib/money';

// Also for the browser, so it brings no texts and no checks with it.

export type Stage = { id: string; name: string };
export type Unit = 'minutes' | 'hours' | 'days';
const PER: Record<Unit, number> = { minutes: 1, hours: 60, days: 1440 };
/** 4320 → 3 days, 90 → 90 minutes. */
export function lengthOf(minutes: number): { count: number; unit: Unit } {
  const unit = (['days', 'hours'] as const).find((one) => minutes % PER[one] === 0) ?? 'minutes';
  return { count: minutes / PER[unit], unit };
}
export const minutesOf = (count: number, unit: Unit): number => count * PER[unit];

/** One step as it is typed. Everything is text until the server reads it. */
export type Draft = {
  key: number;
  do: 'if' | 'wait' | ActionName;
  field: Field;
  value: string;
  count: string;
  unit: Unit;
  text: string;
  days: string;
  to: 'owner' | 'runner';
  stageId: string;
};
export const emptyDraft = (key: number, kind: Draft['do'], locale: Locale): Draft => ({
  key,
  do: kind,
  field: 'still_open',
  value: '',
  count: localDigits(1, locale),
  unit: 'days',
  text: '',
  days: localDigits(0, locale),
  to: 'owner',
  stageId: '',
});

export function draftOf(one: Step, key: number, currency: CurrencyCode, locale: Locale): Draft {
  const base = emptyDraft(key, one.do, locale);
  switch (one.do) {
    case 'if':
      if (one.field === 'stage') return { ...base, field: one.field, stageId: one.value };
      if (one.field === 'amount_from' || one.field === 'amount_to')
        return {
          ...base,
          field: one.field,
          value: localDigits(toDecimalText({ amount: BigInt(one.value), currency }), locale),
        };
      return { ...base, field: one.field, value: one.field === 'still_open' ? '' : one.value };
    case 'wait': {
      const { count, unit } = lengthOf(one.minutes);
      return { ...base, count: localDigits(count, locale), unit };
    }
    case 'task':
      return { ...base, text: one.title, days: localDigits(one.days, locale) };
    case 'tell':
      return { ...base, text: one.text, to: one.to };
    case 'move':
      return { ...base, stageId: one.stageId };
    case 'add_tag':
      return { ...base, value: one.tag };
    case 'note':
    case 'message':
      return { ...base, text: one.text };
  }
}

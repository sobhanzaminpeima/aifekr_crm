import { Fragment, type ReactNode } from 'react';
import { Ltr } from '@/components/ui/values';
import { formatMoney } from '@/lib/money/format';
import { formatNumber, localDigits } from '@/lib/text/digits';
import type { UiTranslate } from '@/lib/i18n/translate';
import { amounts, codes } from '../data';

type Values = Record<string, ReactNode>;
const isCode = (name: string): name is keyof typeof codes => name in codes;
const isAmount = (name: string): name is keyof typeof amounts => name in amounts;

/**
 * Fills the {names} of a text. Codes and amounts of the shop are known; codes stay left to right
 * inside the Persian sentence.
 */
export function Rich({ text, values = {}, t }: { text: string; values?: Values; t: UiTranslate }) {
  return text.split(/\{(\w+)\}/).map((part, index) => {
    if (index % 2 === 0) return part;
    const value = values[part];
    if (value !== undefined) {
      const shown = typeof value === 'number' ? formatNumber(value, t.locale) : value;
      return <Fragment key={index}>{shown}</Fragment>;
    }
    if (isCode(part)) return <Ltr key={index}>{codes[part]}</Ltr>;
    if (isAmount(part)) return <bdi key={index}>{formatMoney(amounts[part], t)}</bdi>;
    throw new Error(`No value for {${part}}`);
  });
}

/** The same as plain text: for a field that can be edited, or the name of a control. */
export const fill = (
  text: string,
  t: UiTranslate,
  values: Record<string, string | number> = {},
): string =>
  text.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = values[name];
    if (typeof value === 'number') return formatNumber(value, t.locale);
    if (value !== undefined) return value;
    if (isCode(name)) return codes[name];
    if (isAmount(name)) return formatMoney(amounts[name], t);
    throw new Error(`No value for {${name}}`);
  });

/** An hour written as 09:50 in the data. */
export const Clock = ({ time }: { time: string }) => (
  <time dateTime={time} className="whitespace-nowrap">
    {localDigits(time, 'fa')}
  </time>
);

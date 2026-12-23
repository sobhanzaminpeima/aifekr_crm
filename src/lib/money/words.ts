import type { UiTranslate } from '@/lib/i18n/translate';
import { formatNumber } from '@/lib/text/digits';
import type { Money } from './money';

const SCALES = ['one', 'thousand', 'million', 'billion', 'trillion'] as const;

/**
 * An amount as people say it: ۱ میلیون و ۲۵۰ هزار تومان. It shows a zero too many while typing.
 * Only for toman, and only from one thousand on, where counting zeros becomes hard. Half a toman is
 * left out.
 */
export function amountInWords({ amount, currency }: Money, t: UiTranslate): string | null {
  const toman = amount / 10n;
  if (currency !== 'IRR' || toman < 1000n) return null;
  const parts: string[] = [];
  let left = toman;
  for (const [index, scale] of SCALES.entries()) {
    const last = index === SCALES.length - 1;
    const group = last ? left : left % 1000n;
    left /= 1000n;
    if (group > 0n) {
      parts.unshift(t(`ui.amount.scales.${scale}`, { count: formatNumber(group, t.locale) }));
    }
    if (left === 0n) break;
  }
  return t('ui.money.toman', {
    amount: parts.reduceRight((rest, first) => t('ui.amount.and', { first, rest })),
  });
}

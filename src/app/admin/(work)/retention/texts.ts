import { alertText } from '@/app/app/account/alerts/text';
import { fillText } from '@/lib/care/journeys';
import { createTranslate, type MessageKey, type Translate } from '@/lib/i18n/translate';
import type { CurrencyCode, Money } from '@/lib/money';
import { formatMoney, isCurrency } from '@/lib/money';
import type { todayOf } from '@/lib/platform/care';
import type { Sum } from '@/lib/care/renewal';
import { localDigits } from '@/lib/text/digits';
import { monthName, partsOf, type Day } from '@/lib/time';
import { messagesOf } from '@/messages';

export type Proposal = Awaited<ReturnType<typeof todayOf>>[number];

/** The words that the owner of the business would read, in the language of that business. */
export function suggestedText({ region, own, data }: Proposal): string {
  const { kind = '', ...numbers } = data;
  if (own) return fillText(own, numbers);
  const locale = region === 'iran' ? 'fa' : 'en';
  return alertText(createTranslate<MessageKey>(locale, messagesOf[locale]), kind, numbers);
}

const LEAVE = {
  price: 'billing.leave.reasons.price',
  missing: 'billing.leave.reasons.missing',
  hard: 'billing.leave.reasons.hard',
  closed: 'billing.leave.reasons.closed',
  other: 'billing.leave.reasons.another',
} as const;
export const isLeaveReason = (name: unknown): name is keyof typeof LEAVE =>
  typeof name === 'string' && Object.hasOwn(LEAVE, name);

const WAYS = ['trial_end', 'unpaid', 'pause', 'change', 'refund'] as const;
/** Why somebody left: the own words of our list, or how it ended. */
export function leaveText(t: Translate, kind: string, reason: string | null): string {
  if (isLeaveReason(reason)) return t(LEAVE[reason]);
  const way = WAYS.find((name) => name === kind);
  return t(`platformCare.gone.${way ?? 'silent'}`);
}

const WHYS = ['use_falls', 'tickets_open', 'wrong_answers', 'unused_feature'] as const;
export function whyText(t: Translate, { why, journey }: Proposal): string {
  const reason = why.reason;
  if (isLeaveReason(reason)) return t('platformCare.whys.gone', { reason: t(LEAVE[reason]) });
  const known = WHYS.find((name) => name === reason);
  return known
    ? t(`platformCare.whys.${known}`)
    : t('platformCare.whys.journey', { journey: t(`care.journeys.${journey}`) });
}

export const sumsText = (t: Translate, sums: readonly Sum[]): string => {
  const list = sums
    .filter((one): one is Sum & { currency: CurrencyCode } => isCurrency(one.currency))
    .map((money: Money) => formatMoney(money, t));
  return list.length ? new Intl.ListFormat(t.locale, { type: 'conjunction' }).format(list) : '—';
};

/** «آذر ۱۴۰۵». The books of the platform follow the calendar of Iran in both languages. */
export const monthText = (t: Translate, day: Day): string =>
  `${monthName(day, t.locale, 'jalali')} ${localDigits(partsOf(day, 'jalali').year, t.locale)}`;

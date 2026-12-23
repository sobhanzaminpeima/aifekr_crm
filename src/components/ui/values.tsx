import type { ReactNode } from 'react';
import { directionOf } from '@/lib/i18n/locale';
import type { UiTranslate } from '@/lib/i18n/translate';
import { formatMoney } from '@/lib/money/format';
import type { Money } from '@/lib/money/money';
import { formatNumber } from '@/lib/text/digits';
import type { Calendar } from '@/lib/time/day';
import { formatDay, formatTime, type DayStyle } from '@/lib/time/format';
import { dayIn } from '@/lib/time/zone';

// These need no browser code. Pass `t` from getT() on the server or useT() in the browser.

/** A code, phone number or email: left to right, whatever is around it. */
export const Ltr = ({ children }: { children: ReactNode }) => (
  <bdi dir="ltr" className="whitespace-nowrap">
    {children}
  </bdi>
);

export const NumberText = ({ value, t }: { value: number | bigint; t: UiTranslate }) => (
  <bdi>{formatNumber(value, t.locale)}</bdi>
);

/** The direction is given, because the marks around a minus sign would turn the unit around. */
export const MoneyText = ({ value, t }: { value: Money; t: UiTranslate }) => (
  <bdi dir={directionOf(t.locale)} className="whitespace-nowrap">
    {formatMoney(value, t)}
  </bdi>
);

type DateTextProps = {
  value: Date;
  /** The zone of the business. */
  zone: string;
  t: UiTranslate;
  style?: DayStyle;
  calendar?: Calendar;
  withTime?: boolean;
};

export function DateText({ value, zone, t, style, calendar, withTime }: DateTextProps) {
  const day = formatDay(dayIn(value, zone), t.locale, style, calendar);
  return (
    <time dateTime={value.toISOString()} className="whitespace-nowrap">
      <bdi>{day}</bdi>
      {withTime && (
        <>
          {' '}
          <bdi>{formatTime(value, t.locale, zone)}</bdi>
        </>
      )}
    </time>
  );
}

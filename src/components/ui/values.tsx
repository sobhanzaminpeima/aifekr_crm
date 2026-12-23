import { Fragment, type ReactNode } from 'react';
import { directionOf } from '@/lib/i18n/locale';
import type { UiTranslate } from '@/lib/i18n/translate';
import { formatMoney } from '@/lib/money/format';
import type { Money } from '@/lib/money/money';
import { partsWithCodes } from '@/lib/text/codes';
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

/** Longer than this, a code may break at the edge of its place, for example a long address. */
const LONGEST_IN_ONE_PIECE = 24;

/** A sentence that may hold codes or phone numbers: each stays in one piece, from left to right. */
export const MixedText = ({ children }: { children: string }) =>
  partsWithCodes(children).map(({ text, code }, index) => {
    if (!code) return <Fragment key={index}>{text}</Fragment>;
    if (text.length <= LONGEST_IN_ONE_PIECE) return <Ltr key={index}>{text}</Ltr>;
    return (
      <bdi key={index} dir="ltr">
        {text}
      </bdi>
    );
  });

/** For a place that takes a plain text or finished content. */
export const mixed = (content: ReactNode): ReactNode =>
  typeof content === 'string' ? <MixedText>{content}</MixedText> : content;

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

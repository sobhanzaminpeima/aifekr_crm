import { Badge } from '@/components/ui/badge';
import { TextLink } from '@/components/ui/button';
import { cx } from '@/components/ui/cx';
import { weekStartOf } from '@/components/ui/date/settings';
import { MoneyText } from '@/components/ui/values';
import type { Translate } from '@/lib/i18n/translate';
import type { dues } from '@/lib/invoices/cheques';
import { localDigits } from '@/lib/text/digits';
import { monthGrid, partsOf, weekdayName, type Calendar, type Day } from '@/lib/time';
import { DayText } from '../invoices/parts';

type Due = Awaited<ReturnType<typeof dues>>[number];
const TONES = { paid: 'success', open: 'neutral', overdue: 'danger', bounced: 'danger' } as const;

/** A month with the number of dues on each day, and under it each due in words. */
export function DueMonth(props: {
  month: Day;
  today: Day;
  calendar: Calendar;
  title: string;
  dues: readonly Due[];
  t: Translate;
}) {
  const { month, today, calendar, title, t } = props;
  const weeks = monthGrid(month, calendar, weekStartOf(t.locale));
  const on = new Map<Day, number>();
  for (const { day } of props.dues) on.set(day, (on.get(day) ?? 0) + 1);
  // A week in the middle has all seven days: their names are the heads.
  const heads = weeks[1]!.map((day) => weekdayName(day!, t.locale));
  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <table className="w-full max-w-88 table-fixed border-collapse text-center text-sm">
        <caption className="pb-2 text-start font-medium">
          {t('invoice.cheque.month', { month: title })}
        </caption>
        <thead>
          <tr>
            {heads.map((name) => (
              <th key={name} scope="col" className="py-1 text-xs font-medium text-secondary">
                <abbr title={name} className="no-underline">
                  {[...name][0]}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, index) => (
            <tr key={index}>
              {week.map((day, place) => {
                const count = day ? on.get(day) : undefined;
                return (
                  <td
                    key={place}
                    aria-current={day === today ? 'date' : undefined}
                    className={cx('h-12 border border-border', !!count && 'bg-accent-soft')}
                  >
                    {day && (
                      <>
                        <span className={cx(day === today && 'font-bold underline')}>
                          {localDigits(partsOf(day, calendar).day, t.locale)}
                        </span>
                        {count && (
                          <a
                            href={'#due-' + day}
                            className="mx-auto block w-fit rounded-sm px-1 text-xs font-bold text-accent underline"
                          >
                            {t('invoice.cheque.count', { count })}
                          </a>
                        )}
                      </>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {props.dues.length > 0 ? (
        <ul className="divide-y divide-border self-start border-y border-border">
          {props.dues.map((due, index) => (
            <li
              key={due.id}
              id={props.dues[index - 1]?.day === due.day ? undefined : 'due-' + due.day}
              className="flex scroll-mt-20 flex-wrap items-center gap-x-4 gap-y-1 py-3"
            >
              <DayText day={due.day} t={t} calendar={calendar} />
              <span>{t(`invoice.cheque.${due.kind}`)}</span>
              <MoneyText value={{ amount: due.amount, currency: due.currency }} t={t} />
              <Badge tone={TONES[due.state]}>{t(`invoice.dueStates.${due.state}`)}</Badge>
              {due.kind === 'instalment' && due.invoiceId ? (
                <TextLink
                  href={'/app/invoices/' + due.invoiceId}
                  className="inline-flex min-h-control items-center wrap-anywhere"
                >
                  {due.name}
                </TextLink>
              ) : (
                <span className="wrap-anywhere">{due.name}</span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-secondary">{t('invoice.cheque.none')}</p>
      )}
    </div>
  );
}

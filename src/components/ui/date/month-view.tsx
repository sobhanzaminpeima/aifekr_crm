'use client';

import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { directionOf } from '@/lib/i18n/locale';
import { useT } from '@/lib/i18n/client';
import { localDigits } from '@/lib/text/digits';
import {
  addDays,
  addMonths,
  clampDay,
  dayFrom,
  formatDay,
  limitProblem,
  monthGrid,
  monthName,
  moveToMonth,
  partsOf,
  periodDays,
  weekdayName,
  weekdayOf,
  weekOf,
  yearsOf,
  type Calendar,
  type Day,
  type DayRange,
  type WeekStart,
} from '@/lib/time';
import { Button } from '../button';
import { cx } from '../cx';
import type { DateSettings } from './settings';

type MonthViewProps = {
  settings: DateSettings & { calendar: Calendar; weekStart: WeekStart };
  today: Day;
  /** The day that the arrow keys move. Its month is shown. */
  focused: Day;
  onFocusedChange: (day: Day) => void;
  selected: DayRange | null;
  onPick: (day: Day) => void;
  /** For choosing a first and a last day. */
  range?: boolean;
};

function Choice({ className, ...rest }: ComponentProps<'select'>) {
  return (
    <span className={cx('relative grid', className)}>
      <select
        {...rest}
        className="min-h-control w-full min-w-0 appearance-none rounded-md border border-field-border bg-surface-1 ps-3 pe-8 text-md lg:text-sm"
      />
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute inset-y-0 end-2 my-auto size-4 text-secondary"
      />
    </span>
  );
}

/** Moves the focus into the grid. It has exactly one day that Tab reaches. */
export const focusDay = (grid: HTMLElement | null) =>
  grid?.querySelector<HTMLElement>('[role="grid"] button[tabindex="0"]') ?? null;

/** One month by the date grid pattern of WAI-ARIA. */
export function MonthView(props: MonthViewProps) {
  const { settings, today, focused, onFocusedChange, selected, onPick, range } = props;
  const { calendar, weekStart, min, max, holidays = [] } = settings;
  const t = useT();
  const titleId = useId();
  const grid = useRef<HTMLDivElement>(null);
  const byKey = useRef(false);

  const { year, month } = partsOf(focused, calendar);
  const weeks = monthGrid(focused, calendar, weekStart);
  const title = `${monthName(focused, t.locale, calendar)} ${localDigits(year, t.locale)}`;
  const occasions = weeks
    .flat()
    .flatMap((day) => (day ? holidays.filter((holiday) => holiday.day === day) : []));

  // After a key, the browser focus follows the new day, which may be in a new month.
  useEffect(() => {
    if (byKey.current) focusDay(grid.current)?.focus();
    byKey.current = false;
  }, [focused]);

  const go = (day: Day) => onFocusedChange(clampDay(day, min, max));
  const turn = (months: number) => go(addMonths(focused, months, calendar));

  function onKeyDown(event: KeyboardEvent) {
    const forward = directionOf(t.locale) === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const week = weekOf(focused, weekStart);
    const pages = event.shiftKey ? 12 : 1;
    const moves: Record<string, () => Day> = {
      ArrowLeft: () => addDays(focused, forward === 'ArrowLeft' ? 1 : -1),
      ArrowRight: () => addDays(focused, forward === 'ArrowRight' ? 1 : -1),
      ArrowUp: () => addDays(focused, -7),
      ArrowDown: () => addDays(focused, 7),
      Home: () => week.from,
      End: () => week.to,
      PageUp: () => addMonths(focused, -pages, calendar),
      PageDown: () => addMonths(focused, pages, calendar),
    };
    const move = moves[event.key];
    if (!move || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const next = clampDay(move(), min, max);
    byKey.current = next !== focused;
    onFocusedChange(next);
  }

  const { from: first, next } = periodDays(focused, 'month', calendar);
  const years = yearsOf(calendar, min, max);
  const isPast = clampDay(addDays(first, -1), min, max) >= first;
  const isLast = clampDay(next, min, max) < next;
  const turnButton = (label: string, icon: ReactNode, months: number, atEnd: boolean) => (
    <Button
      variant="quiet"
      className="size-control shrink-0 px-0 aria-disabled:text-muted aria-disabled:opacity-50"
      aria-label={label}
      title={label}
      aria-disabled={atEnd || undefined}
      onClick={() => !atEnd && turn(months)}
    >
      {icon}
    </Button>
  );

  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-1">
        {turnButton(
          t('ui.date.previousMonth'),
          <ChevronLeft aria-hidden className="mirror" />,
          -1,
          isPast,
        )}
        <Choice
          aria-label={t('ui.date.month')}
          className="grow"
          value={month}
          onChange={(event) => go(moveToMonth(focused, year, Number(event.target.value), calendar))}
        >
          {Array.from({ length: 12 }, (_, index) => {
            const start = dayFrom({ year, month: index + 1, day: 1 }, calendar);
            const end = start && addDays(periodDays(start, 'month', calendar).next, -1);
            const out = !start || (min && end! < min) || (max && start > max);
            const sample = dayFrom(
              { year: calendar === 'jalali' ? 1400 : 2000, month: index + 1, day: 1 },
              calendar,
            )!;
            return (
              <option key={index} value={index + 1} disabled={Boolean(out)}>
                {monthName(sample, t.locale, calendar)}
              </option>
            );
          })}
        </Choice>
        <Choice
          aria-label={t('ui.date.year')}
          value={year}
          onChange={(event) =>
            go(moveToMonth(focused, Number(event.target.value), month, calendar))
          }
        >
          {Array.from({ length: years.max - years.min + 1 }, (_, index) => (
            <option key={index} value={years.min + index}>
              {localDigits(years.min + index, t.locale)}
            </option>
          ))}
        </Choice>
        {turnButton(
          t('ui.date.nextMonth'),
          <ChevronRight aria-hidden className="mirror" />,
          1,
          isLast,
        )}
      </div>
      <p id={titleId} aria-live="polite" className="sr-only">
        {title}
      </p>
      <div ref={grid}>
        <table
          role="grid"
          aria-labelledby={titleId}
          aria-multiselectable={range || undefined}
          onKeyDown={onKeyDown}
          className="w-full table-fixed border-separate border-spacing-x-0 border-spacing-y-0.5 text-center text-sm"
        >
          <thead>
            <tr>
              {Array.from({ length: 7 }, (_, index) => {
                const name = weekdayName(addDays(weekOf(today, weekStart).from, index), t.locale);
                return (
                  <th key={index} scope="col" className="py-1 font-normal text-secondary">
                    <span aria-hidden>{name.slice(0, t.locale === 'fa' ? 1 : 2)}</span>
                    <span className="sr-only">{name}</span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week, index) => (
              <tr key={index}>
                {week.map((day, place) =>
                  day ? (
                    <DayCell
                      key={day}
                      day={day}
                      {...{ settings, selected, range, onPick }}
                      isToday={day === today}
                      isFocused={day === focused}
                      onReach={() => onFocusedChange(day)}
                      names={occasions.filter((each) => each.day === day).map(({ name }) => name)}
                    />
                  ) : (
                    <td key={place} />
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {occasions.length > 0 && (
        <ul aria-label={t('ui.date.holidays')} className="grid gap-0.5 text-xs text-secondary">
          {occasions.map(({ day, name }) => (
            <li key={day + name} className="flex gap-2">
              <span className="shrink-0 font-medium text-warning">
                {localDigits(partsOf(day, calendar).day, t.locale)}
              </span>
              {name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type DayCellProps = Pick<MonthViewProps, 'settings' | 'selected' | 'onPick' | 'range'> & {
  day: Day;
  isToday: boolean;
  isFocused: boolean;
  onReach: () => void;
  names: string[];
};

function DayCell({ day, settings, selected, onPick, range, ...props }: DayCellProps) {
  const { isToday, isFocused, onReach, names } = props;
  const { calendar } = settings;
  const t = useT();
  const blocked = limitProblem(day, settings) !== null;
  const isEnd = selected !== null && (day === selected.from || day === selected.to);
  const isInside = selected !== null && day >= selected.from && day <= selected.to;
  // Friday is the weekly day off of the Jalali calendar.
  const isOff = names.length > 0 || (calendar === 'jalali' && weekdayOf(day) === 6);
  return (
    <td
      role="gridcell"
      aria-selected={isInside}
      className={cx(
        'p-0',
        range && isInside && 'bg-accent-soft',
        range && day === selected?.from && 'rounded-s-md',
        range && day === selected?.to && 'rounded-e-md',
      )}
    >
      <button
        type="button"
        tabIndex={isFocused ? 0 : -1}
        aria-label={[formatDay(day, t.locale, 'long', calendar), ...names].join(
          t.locale === 'fa' ? '، ' : ', ',
        )}
        title={names.join(t.locale === 'fa' ? '، ' : ', ') || undefined}
        aria-current={isToday ? 'date' : undefined}
        aria-disabled={blocked || undefined}
        onFocus={() => !isFocused && onReach()}
        onClick={() => {
          onReach();
          if (!blocked) onPick(day);
        }}
        className={cx(
          'relative h-control w-full rounded-md border',
          isToday ? 'border-accent' : 'border-transparent',
          isEnd
            ? 'bg-action font-medium text-on-action'
            : blocked
              ? 'text-muted line-through opacity-60'
              : cx('hover:bg-surface-2', isOff && 'text-warning'),
        )}
      >
        {localDigits(partsOf(day, calendar).day, t.locale)}
        {names.length > 0 && (
          <span
            aria-hidden
            className="absolute inset-x-0 bottom-1.5 mx-auto size-1 rounded-full bg-current"
          />
        )}
      </button>
    </td>
  );
}

import type { UiTranslate } from '@/lib/i18n/translate';
import { formatDay, type Calendar, type Day, type DayLimits, type DayProblem } from '@/lib/time';

const EXAMPLE: Day = '2026-12-23';

/** What is wrong with a typed date and what to write instead. The server can use it too. */
export function dayProblemText(
  t: UiTranslate,
  reason: DayProblem,
  calendar: Calendar,
  { min, max }: Pick<DayLimits, 'min' | 'max'> = {},
): string {
  const show = (day: Day, style: 'short' | 'medium') => formatDay(day, t.locale, style, calendar);
  switch (reason) {
    case 'format':
      return t('ui.date.problems.format', { example: show(EXAMPLE, 'short') });
    case 'year':
      return t(`ui.date.problems.year.${calendar}`, { example: show(EXAMPLE, 'short') });
    case 'too_early':
      return t('ui.date.problems.too_early', { day: show(min!, 'medium') });
    case 'too_late':
      return t('ui.date.problems.too_late', { day: show(max!, 'medium') });
    default:
      return t(`ui.date.problems.${reason}`);
  }
}

'use client';

import { useT } from '@/lib/i18n/client';
import { addDays, formatDay, type Day } from '@/lib/time';

/** The day above a group of a conversation or a history: today, yesterday, or its date. */
export function DayName({ day, today }: { day: Day; today: Day }) {
  const t = useT();
  if (day === today) return t('ui.timeline.today');
  if (day === addDays(today, -1)) return t('ui.timeline.yesterday');
  return <time dateTime={day}>{formatDay(day, t.locale, 'long')}</time>;
}

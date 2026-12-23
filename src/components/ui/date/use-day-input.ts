import { useRef, useState } from 'react';
import { useT } from '@/lib/i18n/client';
import { formatDay, readDay, type Calendar, type Day, type DayProblem } from '@/lib/time';
import { dayProblemText } from './problem-text';
import type { DateSettings } from './settings';

/**
 * One typed date. The text in the input is the value, as in every other field: it is sent as typed,
 * a draft keeps it, and the server reads it again with readDay().
 */
export function useDayInput(
  calendar: Calendar,
  limits: DateSettings,
  onSettle?: (day: Day | null) => void,
) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<DayProblem | null>(null);

  const read = () => readDay(input.current?.value ?? '', calendar, limits);
  const show = (day: Day | null) => (day ? formatDay(day, t.locale, 'short', calendar) : '');
  return {
    input,
    problem: problem ? dayProblemText(t, problem, calendar, limits) : undefined,
    show,
    /** The day in the field, or null when it is empty or wrong. */
    day(): Day | null {
      const result = read();
      return result.ok ? result.day : null;
    },
    /** After typing: say what is wrong, or write the date in its usual form. */
    settle() {
      const result = read();
      setProblem(result.ok ? null : result.reason);
      if (result.ok && input.current) input.current.value = show(result.day);
      onSettle?.(result.ok ? result.day : null);
    },
    /** From the calendar. `more`: another field follows, which reports both. */
    set(day: Day | null, more = false) {
      if (!input.current) return;
      input.current.value = show(day);
      // The form saves its draft on this event, as after typing.
      input.current.dispatchEvent(new Event('input', { bubbles: true }));
      setProblem(null);
      if (!more) onSettle?.(day);
    },
  };
}

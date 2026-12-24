import type { Calendar, Day } from './day';
import { parseDay, type DayResult } from './parse';

export type DayLimits = {
  min?: Day;
  max?: Day;
  /** Days that cannot be chosen, for example full days of a calendar. */
  disabledDays?: readonly Day[];
};
export type LimitProblem = 'too_early' | 'too_late' | 'not_available';
export type DayProblem =
  Exclude<Extract<DayResult, { ok: false }>['reason'], 'empty'> | LimitProblem;

export function limitProblem(day: Day, { min, max, disabledDays }: DayLimits): LimitProblem | null {
  if (min && day < min) return 'too_early';
  if (max && day > max) return 'too_late';
  return disabledDays?.includes(day) ? 'not_available' : null;
}

/**
 * Reads the text of a date field. The browser uses it to help, and the server must use it again with
 * the same limits, because it decides. An empty field is null.
 */
export function readDay(
  input: string,
  calendar: Calendar,
  limits: DayLimits = {},
): { ok: true; day: Day | null } | { ok: false; reason: DayProblem } {
  const result = parseDay(input, calendar);
  if (!result.ok) {
    return result.reason === 'empty'
      ? { ok: true, day: null }
      : { ok: false, reason: result.reason };
  }
  const problem = limitProblem(result.day, limits);
  return problem ? { ok: false, reason: problem } : result;
}

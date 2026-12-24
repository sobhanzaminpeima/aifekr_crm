import type { FormResult } from '@/components/ui/form';
import { dayProblemText } from '@/components/ui/date/problem-text';
import { getT } from '@/lib/i18n/server';
import { toLatinDigits } from '@/lib/text/digits';
import { cleanLine } from '@/lib/text/normalize';
import { calendarOf, instantOf, readDay, type Day } from '@/lib/time';

// Reading of fields for the server actions of these pages.

/** A field that cannot be read. It is no error of a service, so it has its own answer. */
export class FieldProblem extends Error {
  constructor(readonly answer: FormResult) {
    super('a field cannot be read');
  }
}
export const wrongField = (name: string, text: string) =>
  new FieldProblem({ errors: { [name]: text } });

/** A whole number in any digits, or undefined when the field is empty. NaN: something else. */
export function readCount(text: string): number | undefined {
  const digits = toLatinDigits(cleanLine(text)).replace(/[\u066c\u060c, ]/g, '');
  if (!digits) return undefined;
  return /^\d{1,9}$/.test(digits) ? Number(digits) : NaN;
}

/** null: the field is empty. */
export async function readDayField(name: string, text: string): Promise<Day | null> {
  const t = await getT();
  const calendar = calendarOf(t.locale);
  const read = readDay(text, calendar);
  if (!read.ok) throw wrongField(name, dayProblemText(t, read.reason, calendar));
  return read.day;
}

/** "HH:mm" in any digits. Empty: `otherwise`. */
export async function readTime(name: string, text: string, otherwise: string): Promise<string> {
  const time = toLatinDigits(cleanLine(text)).replace(/\s/g, '');
  if (!time) return otherwise;
  const match = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) {
    throw wrongField(name, (await getT())('platformBusiness.problems.time'));
  }
  return `${match[1]!.padStart(2, '0')}:${match[2]}`;
}

/** Until the end of this day: its last minute. */
export const endOf = (day: Day, zone: string): Date => instantOf(day, '23:59', zone);

/** Runs an action whose fields may have a problem of their own. */
export async function reading(work: () => Promise<FormResult>): Promise<FormResult> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof FieldProblem) return error.answer;
    throw error;
  }
}

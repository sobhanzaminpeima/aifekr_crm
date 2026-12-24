import { toLatinDigits } from './digits';
import { cleanLine } from './normalize';

/**
 * Was the name or the number typed that a dangerous action asks for? The same in Persian, Arabic and
 * Latin digits, and with other spaces. The dialog and the server both ask this.
 */
export const isTypedRight = (typed: string, expected: string): boolean =>
  expected !== '' && toLatinDigits(cleanLine(typed)) === toLatinDigits(cleanLine(expected));

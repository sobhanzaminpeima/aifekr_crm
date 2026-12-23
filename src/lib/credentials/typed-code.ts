import { toLatinDigits } from '@/lib/text/digits';

const MAX_TYPED = 100;

/**
 * Exactly `length` digits, or null. Accepts Persian, Arabic and Latin digits, with spaces, dashes
 * and the invisible marks that come with copied Persian text.
 */
export function readDigits(typed: string, length: number): string | null {
  if (typed.length > MAX_TYPED) return null;
  const digits = toLatinDigits(typed).replace(/[\s\p{Cf}\p{Pd}\u2212]/gu, '');
  return digits.length === length && /^[0-9]+$/.test(digits) ? digits : null;
}

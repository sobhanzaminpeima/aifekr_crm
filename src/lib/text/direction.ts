const RTL_LETTER = /[\p{Script=Arabic}\p{Script=Hebrew}]/gu;
const LETTER = /\p{L}/gu;

/**
 * A phone number, also a hidden one, inside a sentence: read from left to right, and it does not
 * touch what is around it. The marks are characters, so this works in a plain text too: a label, an
 * option or a short message. For a number that stands alone there is <Ltr>.
 */
export const isolateLtr = (text: string): string => `\u2066${text}\u2069`;

/**
 * The direction of a text that people wrote. The browser's `dir="auto"` looks only at the first
 * letter, so «Nova Style سلام، قیمتش چند است؟» would be turned around because of one name.
 */
export function directionOfText(text: string): 'rtl' | 'ltr' | undefined {
  const letters = text.match(LETTER)?.length ?? 0;
  if (letters === 0) return undefined;
  return (text.match(RTL_LETTER)?.length ?? 0) * 3 >= letters ? 'rtl' : 'ltr';
}

const RTL_LETTER = /[\p{Script=Arabic}\p{Script=Hebrew}]/gu;
const LETTER = /\p{L}/gu;

/**
 * The direction of a text that people wrote. The browser's `dir="auto"` looks only at the first
 * letter, so «Nova Style سلام، قیمت همکاری؟» would be turned around because of one name.
 */
export function directionOfText(text: string): 'rtl' | 'ltr' | undefined {
  const letters = text.match(LETTER)?.length ?? 0;
  if (letters === 0) return undefined;
  return (text.match(RTL_LETTER)?.length ?? 0) * 3 >= letters ? 'rtl' : 'ltr';
}

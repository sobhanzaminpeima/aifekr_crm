/**
 * What must stay in one piece and be read from left to right inside a Persian sentence: codes with a
 * letter and a digit or with a sign inside (AB-12, SALE15, a@b.com), and phone numbers in
 * any digits (۰۹۱۲ ۱۲۳ ۴۵۶۷). A plain name such as «Nova Style» needs nothing, but a Latin word just
 * before a number does: without it «L، ۱۲ عدد» is shown as «۱۲، L عدد».
 */
const CODE = new RegExp(
  [
    '(?:\\+|[0\u06f0])[\\d\u06f0-\u06f9]{2,4}(?:[ -][\\d\u06f0-\u06f9]{2,4}){2,}',
    '[A-Za-z0-9]+(?:[-_/.@:+][A-Za-z0-9]+)+',
    '[A-Za-z]+\\d[A-Za-z0-9]*',
    '\\d+[A-Za-z][A-Za-z0-9]*',
    '[A-Za-z]+(?=[\u060c,:]? ?[\\d\u06f0-\u06f9])',
  ].join('|'),
  'g',
);

export type TextPart = { text: string; code: boolean };

/** Cuts a text into sentences and codes. Put together again, the parts are the same text. */
export function partsWithCodes(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let from = 0;
  for (const { 0: code, index } of text.matchAll(CODE)) {
    if (index > from) parts.push({ text: text.slice(from, index), code: false });
    parts.push({ text: code, code: true });
    from = index + code.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from), code: false });
  return parts;
}

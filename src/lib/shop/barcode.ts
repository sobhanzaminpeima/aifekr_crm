// Barcodes for labels: EAN-13 for goods that have such a number, Code 128 for every other code.
// The result is a row of modules, 1 for black; a page draws them as one path in SVG.

/** ISO/IEC 15417: the widths of bars and spaces of the values 0 to 105, and the stop sign. */
const WIDTHS =
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(
    ' ',
  );
const START = { B: 104, C: 105 } as const;
const TO_B = 100;
const STOP = 106;

/** The values of a text with the check sign, without start and stop. Pairs of digits take one sign. */
export function code128Values(text: string): number[] {
  if (!/^[\x20-\x7e]+$/.test(text)) throw new RangeError('Code 128 needs plain letters');
  const values: number[] = [];
  let rest = text;
  const digits = /^(?:\d\d)+/.exec(text)?.[0] ?? '';
  if (digits.length >= 4) {
    values.push(START.C);
    for (let at = 0; at < digits.length; at += 2) values.push(Number(digits.slice(at, at + 2)));
    rest = text.slice(digits.length);
    if (rest) values.push(TO_B);
  } else values.push(START.B);
  for (const letter of rest) values.push(letter.charCodeAt(0) - 32);
  const sum = values.reduce((total, value, index) => total + value * Math.max(index, 1), 0);
  return [...values, sum % 103];
}

const modulesOf = (widths: string) =>
  [...widths].map((width, index) => (index % 2 ? '0' : '1').repeat(Number(width))).join('');

export const code128 = (text: string): string =>
  [...code128Values(text), STOP].map((value) => modulesOf(WIDTHS[value]!)).join('');

/** ISO/IEC 15420: the left half of each digit; the other two sets are made from it. */
const LEFT =
  '0001101 0011001 0010011 0111101 0100011 0110001 0101111 0111011 0110111 0001011'.split(' ');
const RIGHT = LEFT.map((bits) => [...bits].map((bit) => (bit === '1' ? '0' : '1')).join(''));
const MIDDLE = RIGHT.map((bits) => [...bits].reverse().join(''));
/** The first digit is not drawn. It says which of the next six come from the second set. */
const FIRST = '000000 001011 001101 001110 010011 011001 011100 010101 010110 011010'.split(' ');

export function isEan13(text: string): boolean {
  if (!/^\d{13}$/.test(text)) return false;
  const sum = [...text].reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 3 : 1), 0);
  return sum % 10 === 0;
}

export function ean13(text: string): string {
  if (!isEan13(text)) throw new RangeError('not an EAN-13');
  const digits = [...text].map(Number);
  const sets = FIRST[digits[0]!]!;
  const left = digits.slice(1, 7).map((digit, i) => (sets[i] === '1' ? MIDDLE : LEFT)[digit]!);
  const right = digits.slice(7).map((digit) => RIGHT[digit]!);
  return ['101', ...left, '01010', ...right, '101'].join('');
}

/** The empty space that a scanner needs on both sides, in modules. */
const QUIET = 11;

/** One path for all bars, one unit for each module, with the empty space around it. */
export function barcodeOf(text: string): { width: number; path: string } {
  const modules = isEan13(text) ? ean13(text) : code128(text);
  const path = Array.from(
    modules.matchAll(/1+/g),
    ({ index, 0: bar }) => `M${QUIET + index} 0h${bar.length}v1h-${bar.length}z`,
  ).join('');
  return { width: modules.length + 2 * QUIET, path };
}

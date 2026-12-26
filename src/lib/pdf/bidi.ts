import bidiFactory from 'bidi-js';

// A PDF holds glyphs at places, not sentences. So this program has to do what a browser does by
// itself: put the parts of a line into the order in which the eye finds them.

const bidi = bidiFactory();
const ARABIC = /\p{Script=Arabic}/u;
const DIGITS = /[۰-۹٠-٩٪٫٬]+/gu;
/** Marks for the direction. They have done their work before anything is drawn. */
const MARKS = /[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g;

export type Direction = 'rtl' | 'ltr';
const reversed = (text: string) => [...text].reverse().join('');

/**
 * The parts of one line from left to right, each written as the shaper of the font wants it. The
 * shaper turns around every part with Arabic letters. It also takes Persian digits for such letters,
 * although they are read from left to right; those go in turned around.
 */
export function visualRuns(text: string, base: Direction): string[] {
  if (!text) return [];
  const { levels } = bidi.getEmbeddingLevels(text, base);
  const runs: { level: number; start: number; end: number }[] = [];
  for (let at = 0; at < text.length; at += 1) {
    const level = levels[at]!;
    const last = runs.at(-1);
    if (last?.level === level) last.end = at + 1;
    else runs.push({ level, start: at, end: at + 1 });
  }
  const top = runs.reduce((most, { level }) => Math.max(most, level), 0);
  for (let level = top; level > 0; level -= 1)
    for (let from = 0; from < runs.length; from += 1) {
      if (runs[from]!.level < level) continue;
      let to = from;
      while (to < runs.length && runs[to]!.level >= level) to += 1;
      runs.splice(from, to - from, ...runs.slice(from, to).reverse());
      from = to;
    }
  return runs.flatMap(({ level, start, end }) => {
    const part = text.slice(start, end).replace(MARKS, '');
    if (!part) return [];
    if (level % 2 === 0) return leftToRight(part);
    const mirrored = [...part].map((sign) => bidi.getMirroredCharacter(sign) ?? sign).join('');
    // Only signs: the shaper sees no Arabic letter and does not turn them, so it is done here.
    return [ARABIC.test(part) ? mirrored : reversed(mirrored)];
  });
}
function leftToRight(part: string): string[] {
  const all: string[] = [];
  let at = 0;
  for (const { 0: digits, index } of part.matchAll(DIGITS)) {
    if (index > at) all.push(part.slice(at, index));
    all.push(reversed(digits));
    at = index + digits.length;
  }
  if (at < part.length) all.push(part.slice(at));
  return all;
}

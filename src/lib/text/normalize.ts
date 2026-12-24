import { toLatinDigits } from './digits';

const ZWNJ = '\u200c'; // the Persian half-space
// Soft hyphen, zero-width space, word joiner, byte order mark, and direction marks that can hide
// or turn around a text. The half-space and the joiner inside emoji stay.
const INVISIBLE = /[\u00ad\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
// Control characters, without tab and line break.
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g;
// A half-space means something only between two letters.
const LOOSE_ZWNJ = /(?<![\p{L}\p{M}\p{N}])\u200c+|\u200c+(?![\p{L}\p{M}\p{N}])/gu;

// Marks and invisible signs. The last two are letters, but become marks in searchText().
const MARKS =
  /([\p{M}\p{Cf}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\uff9e\uff9f]{30})[\p{M}\p{Cf}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\uff9e\uff9f]+/gu;

/**
 * At most 30 marks and invisible signs on one letter, the limit of Unicode for safe streams; no
 * language needs more. normalize() sorts them, and thousands on one letter would take seconds.
 */
export const fewMarks = (text: string): string => text.replace(MARKS, '$1');

function clean(text: string): string {
  const visible = text.toWellFormed().replace(INVISIBLE, '').replace(CONTROL, '');
  return fewMarks(visible)
    .replace(/\u064a/g, '\u06cc') // Arabic yeh
    .replace(/\u0643/g, '\u06a9') // Arabic kaf
    .normalize('NFC')
    .replace(/\u200c+/g, ZWNJ)
    .replace(LOOSE_ZWNJ, '');
}

/**
 * One line of text before saving: a name, a title. Fixes only what nobody sees as a change:
 * keyboard variants of ی and ک, invisible characters, extra spaces. Vowel marks and digits stay.
 */
export const cleanLine = (text: string): string => clean(text).replace(/\s+/g, ' ').trim();

/** The same for a longer text. Line breaks stay, with at most one empty line between two. */
export const cleanText = (text: string): string =>
  clean(text.replace(/\r\n?|[\u2028\u2029]/g, '\n'))
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/**
 * The form for comparing and searching, never for showing. Apply it to the stored text and to the
 * typed words. Half-spaces are removed, so «علی‌رضا» finds «علیرضا»; real spaces stay.
 */
export function searchText(text: string): string {
  const folded = toLatinDigits(clean(text).normalize('NFKC').toLowerCase())
    // Second pass: NFKC can bring back letters that are folded here.
    .normalize('NFD')
    .replace(/[\p{M}\u0640\u200c\u200d]/gu, '') // marks (also of أ إ آ ؤ ئ ۀ), tatweel, joiners
    .replace(/[\u0671-\u0673\u0675]/g, '\u0627') // other forms of alef
    .replace(/[\u0649\u064a\u06d2\u06cd]/g, '\u06cc') // forms of yeh
    .replace(/[\u0643\u06aa]/g, '\u06a9') // forms of kaf
    .replace(/[\u0629\u06c1\u06d5]/g, '\u0647') // teh marbuta and forms of heh
    .replace(/\s+/g, ' ')
    .trim();
  return folded.normalize('NFC');
}

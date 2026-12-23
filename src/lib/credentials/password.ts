import { toLatinDigits } from '@/lib/text/digits';
import { derive, emptyHash, formatHash, isCurrent, parseHash, sameBytes } from './argon2';

/** Counted in characters (code points), not in bytes: Persian letters are not worth less. */
export const MIN_LENGTH = 12;
/** Room for a long sentence or a password manager, and an end to work with huge texts. */
export const MAX_LENGTH = 128;

const ARABIC_YEH = 0x064a;
const PERSIAN_YEH = 0x06cc;
const PERSIAN_KAF = 0x06a9;

/**
 * The form that is counted, looked up and hashed. A person sees only dots, so what differs just by
 * keyboard counts as the same: Persian, Arabic and Latin digits, the two forms of yeh and of kaf,
 * and composed or separate marks (NFC). Everything else stays, also spaces at the ends.
 *
 * Never change this without a plan: every stored hash depends on it.
 */
export const normalizePassword = (typed: string): string =>
  toLatinDigits(typed)
    .replace(/[\u064a\u0643]/g, (letter) =>
      String.fromCharCode(letter.charCodeAt(0) === ARABIC_YEH ? PERSIAN_YEH : PERSIAN_KAF),
    )
    .normalize('NFC');

export type LengthProblem = { kind: 'too_short' } | { kind: 'too_long' };

// Before any other work, so that a text of many megabytes costs nothing. A character has at most
// two units; the rest is room for separate marks that NFC puts together.
const isHuge = (typed: string) => typed.length > MAX_LENGTH * 4;

/** The only rules are about the length. null: it is fine. */
export function lengthProblem(typed: string): LengthProblem | null {
  if (isHuge(typed)) return { kind: 'too_long' };
  const { length } = [...normalizePassword(typed)];
  if (length < MIN_LENGTH) return { kind: 'too_short' };
  return length > MAX_LENGTH ? { kind: 'too_long' } : null;
}

export type HashResult = { kind: 'hashed'; stored: string } | LengthProblem | { kind: 'busy' };

/** For the upgrade after a sign-in. A password that somebody chooses goes through newPassword(). */
export async function hashPassword(typed: string): Promise<HashResult> {
  const problem = lengthProblem(typed);
  if (problem) return problem;
  const hash = emptyHash();
  const result = await derive(normalizePassword(typed), hash);
  if (result.kind === 'busy') return result;
  return { kind: 'hashed', stored: formatHash({ ...hash, tag: result.value }) };
}

export type PasswordCheck =
  /** needsUpgrade: hash the same password again now and store that. */
  | { kind: 'right'; needsUpgrade: boolean }
  | { kind: 'wrong' }
  /** The stored value cannot be used. Tell the visitor "wrong", and tell us. */
  | { kind: 'broken' }
  | { kind: 'busy' };

const NOBODY = emptyHash();

/**
 * `stored` is null when there is no such account or it has no password. Then the same work is done
 * for nothing, so the time does not tell who has an account.
 */
export async function checkPassword(typed: string, stored: string | null): Promise<PasswordCheck> {
  // The same quick answer for everybody. No stored password is this long.
  if (isHuge(typed)) return { kind: 'wrong' };
  const hash = stored === null ? null : parseHash(stored);
  const like = hash ?? NOBODY;
  const result = await derive(normalizePassword(typed), like);
  if (result.kind === 'busy') return result;
  const isRight = sameBytes(result.value, like.tag);
  if (!hash) return { kind: stored === null ? 'wrong' : 'broken' };
  return isRight ? { kind: 'right', needsUpgrade: !isCurrent(hash) } : { kind: 'wrong' };
}

/** Also true for a value that cannot be read. */
export function needsUpgrade(stored: string): boolean {
  const hash = parseHash(stored);
  return !hash || !isCurrent(hash);
}

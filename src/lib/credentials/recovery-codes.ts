import { randomInt } from 'node:crypto';
import { derive, emptyHash, formatHash, newSalt, parseHash, sameBytes } from './argon2';
import { readDigits } from './typed-code';

export const RECOVERY_CODE_COUNT = 10;
// Four groups of five digits, like 01234-56789-01234-56789: about 66 bits. Digits only, because they
// can be read aloud in every language and typed with every keyboard.
const GROUPS = 4;
const GROUP_DIGITS = 5;

const newCode = () =>
  Array.from({ length: GROUPS }, () =>
    String(randomInt(10 ** GROUP_DIGITS)).padStart(GROUP_DIGITS, '0'),
  ).join('-');

export type RecoveryCodes =
  /** Show `code` once and never keep it. Store each `stored` in a row of its own. */
  { kind: 'created'; codes: { code: string; stored: string }[] } | { kind: 'busy' };

/**
 * Codes shorter than 112 bits need salt and a slow hash (NIST SP 800-63B-4, section 3.1.2). The
 * codes of one set share the salt, so that a check costs one hash and not ten.
 */
export async function createRecoveryCodes(): Promise<RecoveryCodes> {
  const salt = newSalt();
  const codes: { code: string; stored: string }[] = [];
  // One after the other: a set must not take all places from people who sign in.
  while (codes.length < RECOVERY_CODE_COUNT) {
    const code = newCode();
    const hash = emptyHash(salt);
    const result = await derive(code.replaceAll('-', ''), hash);
    if (result.kind === 'busy') return result;
    codes.push({ code, stored: formatHash({ ...hash, tag: result.value }) });
  }
  return { kind: 'created', codes };
}

export type RecoveryCheck =
  /** The place in the given list. Mark it as used in one statement that only one request can win. */
  | { kind: 'match'; index: number }
  | { kind: 'no_match' }
  /** Not 20 digits. */
  | { kind: 'not_a_code' }
  /** A stored value is damaged, or they are not all of one set. */
  | { kind: 'broken' }
  | { kind: 'busy' };

/** `stored`: the unused codes of the newest set of this person. An empty list takes as long. */
export async function findRecoveryCode(
  typed: string,
  stored: readonly string[],
): Promise<RecoveryCheck> {
  const code = readDigits(typed, GROUPS * GROUP_DIGITS);
  if (!code) return { kind: 'not_a_code' };

  const hashes = stored.map(parseHash).filter((hash) => hash !== null);
  const like = hashes[0] ?? emptyHash();
  const settings = (value: string) => value.slice(0, value.lastIndexOf('$'));
  const isOneSet = new Set(stored.map(settings)).size <= 1;
  if (hashes.length < stored.length || !isOneSet) return { kind: 'broken' };

  const result = await derive(code, like);
  if (result.kind === 'busy') return result;
  // Every hash is compared, also after a match.
  const index = hashes.map(({ tag }) => sameBytes(tag, result.value)).lastIndexOf(true);
  return index === -1 ? { kind: 'no_match' } : { kind: 'match', index };
}

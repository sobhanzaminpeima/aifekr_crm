import { createHash } from 'node:crypto';
import { COMMON_PASSWORDS } from './common-passwords';
import { normalizePassword } from './password';

/**
 * Gives all known hashes that begin with these 5 characters, as lines "REST_OF_HASH:COUNT". It
 * throws when it cannot. It never learns the password, nor its whole hash.
 */
export type LeakedRanges = (prefix: string, signal: AbortSignal) => Promise<string>;

export type LeakCheck =
  | { kind: 'leaked' }
  /** partial: the service did not answer, so only the small list on this server was used. */
  | { kind: 'not_found'; check: 'full' | 'partial' };

const PREFIX_LENGTH = 5;
const TIME_LIMIT = 2_000;
const LINE = /^([0-9A-F]{35}):(\d+)$/i;

/**
 * Pwned Passwords, https://haveibeenpwned.com/API/v3 (read 2026-12-23): free, without a key. With
 * padding, the size of the answer does not tell which prefix was asked for.
 */
export const pwnedPasswords =
  (request: typeof fetch = fetch): LeakedRanges =>
  async (prefix, signal) => {
    const response = await request(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'Add-Padding': 'true' },
      cache: 'no-store',
      redirect: 'error',
      signal,
    });
    if (!response.ok) throw new Error(`Pwned Passwords answered with ${response.status}`);
    return response.text();
  };

/** undefined: not an answer of the service, for example the page of a filter in the network. */
function readCounts(answer: string): Map<string, number> | undefined {
  const lines = answer.split(/\r?\n/).filter(Boolean);
  const counts = new Map<string, number>();
  for (const line of lines) {
    const [, rest, count] = LINE.exec(line) ?? [];
    if (!rest || !count) return undefined;
    counts.set(rest.toUpperCase(), Number(count));
  }
  return counts.size > 0 ? counts : undefined;
}

/** The limit holds also for a source that does not listen to the signal. */
async function ask(ranges: LeakedRanges, prefix: string, milliseconds: number) {
  const signal = AbortSignal.timeout(milliseconds);
  const late = new Promise<never>((_, reject) =>
    signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
  );
  try {
    return readCounts(await Promise.race([ranges(prefix, signal), late]));
  } catch {
    // Any reason has the same meaning here, and the caller hears it as "partial".
    return undefined;
  }
}

/** `ranges` is null on a server that may not call the service. Nothing is logged here. */
export async function checkLeaked(
  typed: string,
  ranges: LeakedRanges | null,
  milliseconds = TIME_LIMIT,
): Promise<LeakCheck> {
  const password = normalizePassword(typed);
  if (COMMON_PASSWORDS.has(password.toLowerCase())) return { kind: 'leaked' };
  if (!ranges) return { kind: 'not_found', check: 'partial' };

  // SHA-1 only because the service is built on it. It protects nothing here and is not stored.
  const hash = createHash('sha1').update(password).digest('hex').toUpperCase();
  const counts = await ask(ranges, hash.slice(0, PREFIX_LENGTH), milliseconds);
  if (!counts) return { kind: 'not_found', check: 'partial' };
  // Lines with the count 0 are the padding.
  const count = counts.get(hash.slice(PREFIX_LENGTH)) ?? 0;
  return count > 0 ? { kind: 'leaked' } : { kind: 'not_found', check: 'full' };
}

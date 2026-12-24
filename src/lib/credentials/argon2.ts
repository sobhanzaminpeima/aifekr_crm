import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { createSlots, type SlotResult } from './slots';

/**
 * Argon2id with 19 MiB, 2 passes, 1 lane: one of the equally strong settings of the OWASP Password
 * Storage Cheat Sheet (read 2026-12-23), and one that needs little memory.
 */
export const CURRENT = { memory: 19_456, passes: 2, parallelism: 1 };
const SALT_BYTES = 16;
const TAG_BYTES = 32;

// A stored value decides how much memory we use, so a damaged or planted one must not ask for
// gigabytes. The lower limit is the weakest OWASP setting: we never wrote anything below it.
const MEMORY = { min: 7_168, max: 65_536 };
const MAX_PASSES = 10;
const MAX_PARALLELISM = 4;

export type Hash = typeof CURRENT & { salt: Buffer; tag: Buffer };

// Every hash holds its memory until it is ready. Two at a time also leave two of the four threads
// of Node free for files and names of servers.
export const RUNNING = 2;
export const WAITING = 40;
type Slots = ReturnType<typeof createSlots>;
// The bundler may load this file more than once in a process. The limit must still be one.
const shared = globalThis as { crmHashSlots?: Slots };
const slots = (shared.crmHashSlots ??= createSlots(RUNNING, WAITING));

export const newSalt = (): Buffer => randomBytes(SALT_BYTES);

/** The settings, the salt and the length of the result come from `like`. */
export const derive = (
  text: string,
  { memory, passes, parallelism, salt, tag }: Hash,
): Promise<SlotResult<Buffer>> =>
  slots(
    () =>
      new Promise((resolve, reject) =>
        argon2(
          'argon2id',
          { message: text, nonce: salt, memory, passes, parallelism, tagLength: tag.length },
          (error, result) => (error ? reject(error) : resolve(result)),
        ),
      ),
  );

/** A hash with the current settings that no text has. For an account that does not exist. */
export const emptyHash = (salt = newSalt()): Hash => ({
  ...CURRENT,
  salt,
  tag: randomBytes(TAG_BYTES),
});

export const sameBytes = (a: Buffer, b: Buffer): boolean =>
  a.length === b.length && timingSafeEqual(a, b);

const base64 = (bytes: Buffer) => bytes.toString('base64').replace(/=+$/, '');

/** The usual PHC form: $argon2id$v=19$m=19456,t=2,p=1$salt$hash */
export const formatHash = ({ memory, passes, parallelism, salt, tag }: Hash): string =>
  `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${base64(salt)}$${base64(tag)}`;

const STORED =
  /^\$argon2id\$v=19\$m=(\d{1,6}),t=(\d{1,2}),p=(\d)\$([A-Za-z0-9+/]{22,43})\$([A-Za-z0-9+/]{43,86})$/;

/** null: damaged, not ours, or it asks for too much or too little work. */
export function parseHash(stored: string): Hash | null {
  const [, m, t, p, salt, tag] = STORED.exec(stored) ?? [];
  if (!m || !t || !p || !salt || !tag) return null;
  const hash: Hash = {
    memory: Number(m),
    passes: Number(t),
    parallelism: Number(p),
    salt: Buffer.from(salt, 'base64'),
    tag: Buffer.from(tag, 'base64'),
  };
  const { memory, passes, parallelism } = hash;
  const isSane =
    memory >= MEMORY.min &&
    memory <= MEMORY.max &&
    passes >= 1 &&
    passes <= MAX_PASSES &&
    parallelism >= 1 &&
    parallelism <= MAX_PARALLELISM;
  // Writing it again finds what the pattern lets through: zeros in front and unclean base64.
  return isSane && formatHash(hash) === stored ? hash : null;
}

export const isCurrent = (hash: Hash): boolean =>
  hash.memory === CURRENT.memory &&
  hash.passes === CURRENT.passes &&
  hash.parallelism === CURRENT.parallelism &&
  hash.salt.length === SALT_BYTES &&
  hash.tag.length === TAG_BYTES;

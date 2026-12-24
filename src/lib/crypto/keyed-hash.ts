import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';
import type { MasterKeyEntry } from '@/lib/env/master-keys';

/**
 * A hash that nobody can calculate without the master key. For short values, such as a sign-in code
 * or a phone number: a plain hash of them could be found by trying all of them. `purpose` keeps the
 * uses apart. Values are kept for a short time only, so a change of the master key needs no work:
 * matches() also accepts the keys that are only for reading.
 */
export function createKeyedHash(masterKeys: MasterKeyEntry[]) {
  // A key of its own, so that the master key itself is used for nothing but wrapping.
  const keys = masterKeys.map(({ key }) =>
    Buffer.from(hkdfSync('sha256', Buffer.from(key, 'base64'), '', 'crm.keyed-hash.v1', 32)),
  );
  const digest = (key: Buffer, purpose: string, parts: readonly string[]) =>
    createHmac('sha256', key)
      .update(JSON.stringify([purpose, ...parts]))
      .digest();

  return {
    make: (purpose: string, ...parts: string[]): string =>
      digest(keys[0]!, purpose, parts).toString('base64url'),

    matches(stored: string, purpose: string, ...parts: string[]): boolean {
      const given = Buffer.from(stored, 'base64url');
      // Every key is tried, so the time says nothing about the result.
      return keys
        .map((key) => digest(key, purpose, parts))
        .map((right) => right.length === given.length && timingSafeEqual(right, given))
        .some(Boolean);
    },
  };
}

export type KeyedHash = ReturnType<typeof createKeyedHash>;

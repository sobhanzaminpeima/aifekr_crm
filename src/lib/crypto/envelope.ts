import { createSecretKey, randomBytes, type KeyObject } from 'node:crypto';
import type { MasterKeyEntry } from '@/lib/env/master-keys';
import { AppError } from '@/lib/errors';
import { open, seal } from './box';

const KEY_BYTES = 32;

export type WrappedKey = { version: number; wrappedKey: string; masterKeyId: string };
/** Whose data key it is, for example a business. A wrapped key opens only with the same words. */
export type Holder = readonly string[];

/**
 * The part that all envelope encryption shares: a random data key is kept only wrapped with a master
 * key, which only the environment knows. A data key is opened for one call and then wiped.
 */
export function createEnvelope(masterKeys: MasterKeyEntry[]) {
  const masters = new Map<string, KeyObject>(
    masterKeys.map(({ id, key }) => [id, createSecretKey(Buffer.from(key, 'base64'))]),
  );
  const current = masterKeys[0]!.id;

  const wrap = (holder: Holder, version: number, dataKey: Buffer) => ({
    wrappedKey: `v1.${seal(masters.get(current)!, [...holder, version], dataKey)}`,
    masterKeyId: current,
  });

  function withBytes<T>(holder: Holder, row: WrappedKey, fn: (bytes: Buffer) => T): T {
    const master = masters.get(row.masterKeyId);
    if (!master) throw new AppError('crypto.master_key_missing');
    if (!row.wrappedKey.startsWith('v1.')) throw new AppError('crypto.unknown_format');
    const bytes = open(master, [...holder, row.version], row.wrappedKey.slice(3));
    try {
      return fn(bytes);
    } finally {
      bytes.fill(0);
    }
  }

  return {
    /** The name of the master key for new wrappings. */
    current,
    wrapNew(holder: Holder, version: number) {
      const bytes = randomBytes(KEY_BYTES);
      try {
        return wrap(holder, version, bytes);
      } finally {
        bytes.fill(0);
      }
    },
    /** The same data key, wrapped with the current master key. */
    wrapAgain: (holder: Holder, row: WrappedKey) =>
      withBytes(holder, row, (bytes) => wrap(holder, row.version, bytes)),
    withKey: <T>(holder: Holder, row: WrappedKey, fn: (key: KeyObject) => T): T =>
      withBytes(holder, row, (bytes) => fn(createSecretKey(bytes))),
  };
}

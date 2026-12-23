import type { KeyedHash } from '@/lib/crypto/keyed-hash';
import { newToken } from './token';

export const DEVICE_SECONDS = 180 * 24 * 60 * 60;

/**
 * A mark for a browser that has signed in with a number: random id, end, and a keyed hash of both
 * with the number. It opens nothing. It only gives the browser its own count of codes, so that
 * strangers cannot use up the codes of the real owner.
 */
export const createKnownDevice = (hash: KeyedHash) => ({
  /** `id`: the same browser again. Its mark then starts a new half year. */
  issue(phone: string, now = Date.now(), id = newToken()): string {
    const end = String(Math.floor(now / 1000) + DEVICE_SECONDS);
    return `${id}.${end}.${hash.make('known-device', id, end, phone)}`;
  },

  /** The id of the browser, when the mark is ours, still valid and for this number. */
  idOf(mark: string | undefined, phone: string, now = Date.now()): string | null {
    const [, id, end, proof] = /^([\w-]{43})\.(\d{10})\.([\w-]{43})$/.exec(mark ?? '') ?? [];
    if (!id || !end || !proof || Number(end) * 1000 <= now) return null;
    return hash.matches(proof, 'known-device', id, end, phone) ? id : null;
  },
});

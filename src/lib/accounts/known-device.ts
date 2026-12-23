import type { KeyedHash } from '@/lib/crypto/keyed-hash';
import type { AccountsScope } from '@/lib/db';
import { hashToken, newToken } from './token';

export const DEVICE_SECONDS = 180 * 24 * 60 * 60;

/**
 * A mark for a browser that has signed in with a number: random id, end, and a keyed hash of both
 * with the number. It opens nothing. It only gives the browser its own count of codes, so that
 * strangers cannot use up the codes of the real owner.
 */
export const createKnownDevice = (hash: KeyedHash) => {
  /** The id of the browser, when the mark is ours, still valid and for this number. */
  function idOf(mark: string | undefined, phone: string, now = Date.now()): string | null {
    const [, id, end, proof] = /^([\w-]{43})\.(\d{10})\.([\w-]{43})$/.exec(mark ?? '') ?? [];
    if (!id || !end || !proof || Number(end) * 1000 <= now) return null;
    return hash.matches(proof, 'known-device', id, end, phone) ? id : null;
  }

  return {
    /** `id`: the same browser again. Its mark then starts a new half year. */
    issue(phone: string, now = Date.now(), id = newToken()): string {
      const end = String(Math.floor(now / 1000) + DEVICE_SECONDS);
      return `${id}.${end}.${hash.make('known-device', id, end, phone)}`;
    },
    idOf,

    /**
     * The id of the browser, while it is also among the devices of the person with this number. A
     * browser that was signed out by its person is a stranger again, whatever mark it still has.
     * Without a good mark nothing is asked, so the time tells a stranger nothing about the number.
     */
    async knownId(
      { userWithPhone, actAs }: AccountsScope,
      mark: string | undefined,
      phone: string,
    ): Promise<string | null> {
      const id = idOf(mark, phone);
      const user = id && (await userWithPhone(phone));
      if (!id || !user) return null;
      const where = { userId: user.id, deviceHash: hashToken(id) };
      return (await (await actAs(user.id)).userDevice.count({ where })) > 0 ? id : null;
    },
  };
};

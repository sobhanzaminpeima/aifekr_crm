import { networkOf } from '@/lib/accounts/address';
import type { Limit } from '@/lib/accounts/limits';
import type { KeyedHash } from '@/lib/crypto/keyed-hash';
import type { PlatformScope } from '@/lib/db';
import { alertStaff } from '../alerts';
import { countPlatform } from '../limits';

const HALF_HOUR = 30 * 60;

/**
 * How often somebody may guess at the sign-in of /admin. As in /app, a stranger must not lock out one
 * of our people: one place gets fewer attempts for a name (`pair`) than the name has in all (`login`),
 * a browser that this person has used before has its own count (`device`), a passkey does not count
 * for a name at all, and no window is longer than half an hour.
 */
export const PEOPLE_LIMITS = {
  pair: { max: 4, seconds: HALF_HOUR },
  login: { max: 10, seconds: HALF_HOUR },
  device: { max: 8, seconds: HALF_HOUR },
  /** A /56 of IPv6, one home. `network`: a /48, the most that one customer gets. */
  address: { max: 30, seconds: HALF_HOUR },
  network: { max: 90, seconds: HALF_HOUR },
  /** Against a flood from many addresses. Known browsers have a second one of the same size. */
  overall: { max: 200, seconds: 60 },
  /** The second step, after a right password, and a new proof inside a session. */
  second: { max: 6, seconds: HALF_HOUR },
  prove: { max: 8, seconds: HALF_HOUR },
  /** After this many wrong attempts the person hears about the next one, once in this time. */
  quiet: { max: 3, seconds: HALF_HOUR },
} as const satisfies Record<string, Limit>;
export type PeopleLimits = Record<keyof typeof PEOPLE_LIMITS, Limit>;

type Way = 'password' | 'emergency' | 'passkey' | 'setup';

export function createLimits(hash: KeyedHash, limits: PeopleLimits = PEOPLE_LIMITS) {
  const count = (name: keyof PeopleLimits, ...parts: string[]) => ({
    ...limits[name],
    key: hash.make(`admin.limit.${name}`, ...parts),
  });
  const places = (way: Way, address: string | null) => {
    const place = address ?? 'unknown';
    const network = networkOf(place, 48);
    return [
      count('address', way, networkOf(place, 56)),
      ...(network === place ? [] : [count('network', way, network)]),
    ];
  };

  return {
    /** For a name that somebody typed. The same for one that nobody has. */
    guess(way: Way, input: { login: string; address: string | null; known: string | null }) {
      const { login, address, known } = input;
      if (known) return [count('device', way, known), count('overall', way, 'known')];
      const network = networkOf(address ?? 'unknown', 48);
      return [
        count('pair', way, network, login),
        ...places(way, address),
        count('login', way, login),
        count('overall', way),
      ];
    },
    /** For a step that names nobody. */
    visit: (way: Way, address: string | null) => [...places(way, address), count('overall', way)],
    second: (staffId: string, known: string | null) => [
      count('second', known ? 'device' : 'person', known ?? staffId),
    ],
    /** A thief of one session cannot use up the attempts of another. */
    prove: (sessionId: string) => [count('prove', sessionId)],

    /** After a wrong attempt: tells the person when somebody fails again and again. */
    async tell(scope: Pick<PlatformScope, 'tx'>, staffId: string, isSomebody = true) {
      if ((await countPlatform(scope, [count('quiet', staffId)])) === 0) return;
      const once = { ...count('quiet', staffId, 'told'), max: 1 };
      if ((await countPlatform(scope, [once])) === 0 && isSomebody) {
        await alertStaff(scope, [staffId], 'sign_in_failed', {});
      }
    },
  };
}
export type LimitKeys = ReturnType<typeof createLimits>;

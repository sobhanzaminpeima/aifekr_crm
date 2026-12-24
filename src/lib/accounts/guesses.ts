import type { KeyedHash } from '@/lib/crypto/keyed-hash';
import { networkOf } from './address';
import type { Count } from './limits';

/** Each way of signing in has counters of its own, so using up one leaves the others open. */
export type Way = 'password' | 'recovery';

/**
 * The limits for guessing a password or a recovery proof of a number. As for the codes by SMS: one
 * place gets fewer attempts than the number has in all, and a browser that this person has used
 * before has its own count, which no stranger can use up. The same for a number that nobody has.
 */
export function guessCounts(
  hash: KeyedHash,
  way: Way,
  { phone, address, known }: { phone: string; address: string | null; known: string | null },
): Count[] {
  const key = (name: string, ...parts: string[]) => hash.make(`limit.${way}.${name}`, ...parts);
  if (known) {
    return [
      { name: 'device', key: key('device', known) },
      { name: 'overall', key: key('overall', 'known') },
    ];
  }
  const network = networkOf(address ?? 'unknown', 48);
  return [
    { name: 'pair', key: key('pair', network, phone) },
    ...visitCounts(hash, way, address),
    { name: 'number', key: key('number', phone) },
    { name: 'overall', key: key('overall') },
  ];
}

/** Only by place, for a step that names nobody. */
export function visitCounts(hash: KeyedHash, way: string, address: string | null): Count[] {
  const key = (name: string, ...parts: string[]) => hash.make(`limit.${way}.${name}`, ...parts);
  const place = address ?? 'unknown';
  const network = networkOf(place, 48);
  return [
    { name: 'address', key: key('address', networkOf(place, 56)) },
    ...(network === place ? [] : [{ name: 'network', key: key('network', network) } as const]),
  ];
}

/**
 * For the second proof. Whoever comes here already had the first one, so only the person counts, and
 * the known browser of the person apart from all others.
 */
export const secondCounts = (hash: KeyedHash, userId: string, known: string | null): Count[] => [
  known
    ? { name: 'device', key: hash.make('limit.second.device', known) }
    : { name: 'number', key: hash.make('limit.second.number', userId) },
];

/** For a proof inside a session. A thief of one session cannot use up the attempts of another. */
export const proofCounts = (hash: KeyedHash, sessionId: string): Count[] => [
  { name: 'device', key: hash.make('limit.prove.device', sessionId) },
];

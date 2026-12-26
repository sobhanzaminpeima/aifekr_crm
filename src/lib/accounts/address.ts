import { isIP } from 'node:net';

/**
 * The network address of a visitor, for limits only. Every proxy in front of us adds the address
 * that it saw at the end of X-Forwarded-For, so only the last ones are true: a visitor can write
 * anything before them. `hops` is the number of our own proxies (CRM_PROXY_HOPS).
 *
 * One household or server has a whole /64 of IPv6, so that counts as one address. null: unknown.
 */
export function visitorAddress(forwardedFor: string | null, hops = 1): string | null {
  const address = exactAddress(forwardedFor, hops);
  if (!address || isIP(address) === 4) return address;
  // The URL parser writes every IPv6 address in one way.
  const short = URL.parse(`http://[${address.split('%')[0]}]`)?.hostname.slice(1, -1);
  if (!short) return null;
  const [start = '', end] = short.split('::');
  const head = start ? start.split(':') : [];
  const tail = end ? end.split(':') : [];
  const zeros = end === undefined ? 0 : 8 - head.length - tail.length;
  const groups = [...head, ...Array<string>(zeros).fill('0'), ...tail];
  return `${groups.slice(0, 4).join(':')}::/64`;
}

/** The whole address from the same place, for a list of permitted ones. null: unknown. */
export function exactAddress(forwardedFor: string | null, hops = 1): string | null {
  const list = (forwardedFor ?? '').split(',').map((item) => item.trim());
  // Zero would be the first one, which the visitor writes.
  const address = (list.at(-Math.max(1, hops || 1)) ?? '')
    .toLowerCase()
    .replace(/^::ffff:(?=\d+\.)/, '');
  return isIP(address) ? address : null;
}

/**
 * The network around an address from visitorAddress(): a /56 is what a provider gives to one home, a
 * /48 the most that one customer gets. An IPv4 address stays as it is: a customer has few of them.
 */
export function networkOf(address: string, bits: 56 | 48): string {
  if (!address.endsWith('::/64')) return address;
  const [a, b, c, d] = address.slice(0, -'::/64'.length).split(':');
  if (bits === 48) return `${a}:${b}:${c}::/48`;
  return `${a}:${b}:${c}:${(parseInt(d!, 16) & 0xff00).toString(16)}::/56`;
}

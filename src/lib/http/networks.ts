import { BlockList, isIP } from 'node:net';

/** Never a network so wide that a slip of the finger lets half of the internet in. */
const WIDEST = { ipv4: 8, ipv6: 16 };

/**
 * Reads "203.0.113.7, 198.51.100.0/24, 2001:db8:1::/48". null: something in it is no address, so
 * nothing of it counts.
 */
export function parseNetworks(text: string): BlockList | null {
  const list = new BlockList();
  for (const item of text.split(',').map((part) => part.trim())) {
    const [address = '', prefix, ...more] = item.split('/');
    const version = isIP(address);
    if (!version || more.length > 0) return null;
    const kind = version === 4 ? 'ipv4' : 'ipv6';
    if (prefix === undefined) {
      list.addAddress(address, kind);
      continue;
    }
    const bits = /^\d{1,3}$/.test(prefix) ? Number(prefix) : -1;
    if (bits < WIDEST[kind] || bits > (version === 4 ? 32 : 128)) return null;
    list.addSubnet(address, bits, kind);
  }
  return list;
}

export const isInside = (list: BlockList, address: string): boolean => {
  const version = isIP(address);
  return version !== 0 && list.check(address, version === 4 ? 'ipv4' : 'ipv6');
};

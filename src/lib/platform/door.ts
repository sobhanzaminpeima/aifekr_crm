import { parseEnv } from '@/lib/env';
import type { Env } from '@/lib/env/schema';
import { exactAddress } from '@/lib/accounts/address';
import { isInside, parseNetworks } from '@/lib/http/networks';

/** Is this the address of a page of /admin? Next.js also finds the page behind "/%61dmin". */
export function isAdminPath(path: string): boolean {
  let plain = path;
  // A path that cannot be read, or is hidden many times, counts as one of /admin.
  for (let i = 0; plain.includes('%'); i++) {
    if (i === 3) return true;
    try {
      const next = decodeURIComponent(plain);
      if (next === plain) break;
      plain = next;
    } catch {
      return true;
    }
  }
  return /^[/\\]+admin(?:[/\\?]|$)/i.test(plain);
}

/** The first part of the address of every page. A test compares it with the folders of src/app. */
export const PAGES: readonly string[] = [
  '',
  'app',
  'help',
  'invite',
  'partner',
  'pay',
  'preview',
  'pricing',
  'privacy',
  'showcase',
  'signin',
  'status',
  'terms',
];
/** The address that stands for all unknown ones. */
export const NOWHERE = '/there-is-no-such-page';

/**
 * No page begins like this. Next.js names the page that it really shows in a header of the answer.
 * So every unknown address is led to the same place as a closed /admin, and nobody can tell them apart.
 * Not the place itself: that would never end.
 */
export const isUnknownPage = (path: string): boolean =>
  path !== NOWHERE && !PAGES.includes(path.split('/')[1] ?? '');

/**
 * The first door of /admin, before any page or action of it. Closed: the answer is the one of a page
 * that does not exist. It is open only when CRM_ADMIN is on, CRM_ADMIN_DATABASE_URL is there, and the
 * visitor comes from CRM_ADMIN_ADDRESSES. Everything missing or unreadable closes it.
 */
export function createDoor(
  env: Pick<Env, 'CRM_ADMIN' | 'CRM_ADMIN_DATABASE_URL' | 'CRM_ADMIN_ADDRESSES' | 'CRM_PROXY_HOPS'>,
) {
  const addresses = env.CRM_ADMIN_ADDRESSES;
  const isOn = env.CRM_ADMIN === 'on' && Boolean(env.CRM_ADMIN_DATABASE_URL) && Boolean(addresses);
  const networks = !isOn || addresses === 'any' ? null : parseNetworks(addresses!);

  return {
    isOpen(headers: Pick<Headers, 'get'>): boolean {
      if (!isOn) return false;
      if (addresses === 'any') return true;
      const address = exactAddress(headers.get('x-forwarded-for'), env.CRM_PROXY_HOPS ?? 1);
      return networks !== null && address !== null && isInside(networks, address);
    },
  };
}
type Door = ReturnType<typeof createDoor>;

let shared: Door | undefined;
/** The door of this server. The settings are read once. */
export const adminDoor = (): Door => (shared ??= createDoor(parseEnv(process.env)));

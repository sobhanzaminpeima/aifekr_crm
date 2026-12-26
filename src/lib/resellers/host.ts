import type { Database } from '@/lib/db';

// The domains of resellers, for src/proxy.ts. A domain counts only after its owner has proved it.

/** Written by src/proxy.ts and by nobody else: what a visitor sends under this name is dropped. */
export const PARTNER_HOST = 'x-partner-host';
const KEPT_MS = 60_000;
/** After an error, so that the domains of resellers do not look like ours for long. */
const AGAIN_MS = 2_000;

/** What exists on the domain of a reseller: the way in, the business area and the pages it needs. */
const PAGES = ['app', 'help', 'invite', 'pay', 'privacy', 'signin', 'status', 'terms'];
export const isPageOfPartner = (path: string): boolean => {
  const first = path.split('/')[1] ?? '';
  return PAGES.includes(first) || path.startsWith('/api/') || path.startsWith('/_next/');
};

/** The proved domains, asked again after a minute. An error keeps the last answer. */
export function createPartnerHosts(db: Pick<Database, 'withAccounts'>, now = Date.now) {
  let known = new Set<string>();
  let until = 0;
  let running: Promise<void> | null = null;
  const load = async () => {
    const rows = await db.withAccounts(
      ({ tx }) => tx.$queryRaw<{ domain: string }[]>`select partner_domains() as domain`,
    );
    known = new Set(rows.map(({ domain }) => domain));
  };
  return {
    /** The host as it was asked for, or null when it is not the domain of a reseller. */
    async find(host: string | null, ours: string): Promise<string | null> {
      if (!host || host === ours) return null;
      const plain = host.toLowerCase();
      if (!/^[a-z0-9.-]+(?::\d{1,5})?$/.test(plain)) return null;
      if (now() >= until) {
        running ??= load()
          .then(
            () => KEPT_MS,
            () => AGAIN_MS,
          )
          .then((wait) => {
            until = now() + wait;
            running = null;
          });
        await running;
      }
      // «crm.shop.ir.» is the same name as without the dot at its end.
      const clean = plain.replace(/\.(?=$|:)/, '');
      return known.has(clean.replace(/:\d+$/, '')) ? clean : null;
    },
  };
}

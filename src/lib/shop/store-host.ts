import { database } from '@/lib/db';
import { isForDevelopers } from '@/lib/developer';
import { label, storeBase } from './store';
export async function storeHost(host: string | null, ours: string) {
  const base = storeBase();
  if (!base || !host || host === ours || !isForDevelopers() || process.env.CRM_PILOT === 'on')
    return null;
  const name = host.toLowerCase();
  if (!/^[a-z0-9.-]+$/.test(name) || /(^|\.)aifekr\.com$/.test(name)) return null;
  const suffix = '.' + base.hostname;
  const slug = name.endsWith(suffix) ? name.slice(0, -suffix.length) : null;
  if (slug !== null && !label.safeParse(slug).success) return null;
  const [row] = await database().withAccounts(
    ({ tx }) =>
      tx.$queryRaw<{ id: string | null }[]>`SELECT store_host(${name},${slug})::text AS id`,
  );
  return row?.id ? { businessId: row.id, host: name, slug } : null;
}

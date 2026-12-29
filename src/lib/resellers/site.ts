import { headers } from 'next/headers';
import { cache } from 'react';
import { database, withTenant } from '@/lib/db';
import type { Translate } from '@/lib/i18n/translate';
import { PARTNER_HOST } from './host';
import { brandOfHost, providerOf, type Provider } from './provider';

// Under which name this request is answered. On the domain of a reseller: only the reseller and its
// businesses. On our own address: us, and inside a business the side that serves it.

const hostHere = async () => (await headers()).get(PARTNER_HOST);

/** The reseller whose domain this is. null: our own address. */
export const siteBrand = cache(async (): Promise<Provider | null> => {
  const host = await hostHere();
  return host ? brandOfHost(database(), host.replace(/:\d+$/, '')) : null;
});
/** The name of the product for a page outside of a business. */
export const siteName = async (t: Translate): Promise<string> =>
  (await siteBrand())?.name ?? t('app.name');

/** The address under which the visitor sees us now, without a slash at the end. */
export async function siteOrigin(): Promise<string> {
  const host = await hostHere();
  const ours = new URL(process.env.CRM_APP_URL!); // checked when the server starts
  return host ? `${ours.protocol}//${host}` : ours.origin;
}

/** On the domain of a reseller there are only its businesses. Everything else counts as not there. */
export async function isServedHere(businessId: string): Promise<boolean> {
  const brand = await siteBrand();
  if (!brand) return true;
  const provider = await withTenant(
    { businessId, actor: { type: 'system', id: 'site' } },
    providerOf,
  );
  return provider?.resellerId === brand.resellerId;
}
export async function servedHere<Row>(
  rows: readonly Row[],
  idOf: (row: Row) => string,
): Promise<Row[]> {
  const is = await Promise.all(rows.map((row) => isServedHere(idOf(row))));
  return rows.filter((_, i) => is[i]);
}

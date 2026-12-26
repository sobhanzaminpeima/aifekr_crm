import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { accessOf, type Access } from '@/lib/access';
import { modulesOn, type ModuleName } from '@/lib/business/modules';
import { withTenant } from '@/lib/db';
import { readMaintenance } from '@/lib/maintenance';
import { providerOf, type Provider } from '@/lib/resellers/provider';
import { siteBrand } from '@/lib/resellers/site';
import { sentCookie } from '@/lib/http/cookies';
import { accounts } from '.';
import { withNext } from './redirect';
import type { SignedIn } from './session';

// For pages and server actions. Everything is read once for a request, and again for the next one.

export const sessionToken = async () => sentCookie((await headers()).get('cookie'), 'session');

export const signedIn = cache(async () => accounts().open(await sessionToken()));

/** Leads to the sign-in, and back to this page afterwards. */
export async function requireSignedIn(): Promise<SignedIn> {
  return (await signedIn()) ?? redirect(withNext('/signin', (await headers()).get('x-path') ?? ''));
}

export type Member = Readonly<{
  person: SignedIn;
  businessId: string;
  businessName: string;
  access: Access;
  /** The optional modules that are on. */
  modules: ReadonlySet<ModuleName>;
  /** The reseller that serves this business. null: we do. */
  provider: Provider | null;
}>;

/** Who is there, and in which business. null: in none, or not in this one any more. */
const findMember = cache(async (): Promise<Member | null> => {
  const person = await requireSignedIn();
  const { businessId, userId } = person;
  if (!businessId) return null;
  const site = await siteBrand();
  const found = await withTenant(
    { businessId, actor: { type: 'user', id: userId } },
    async (scope) => {
      if ((await readMaintenance(scope)).isOn) return 'closed';
      const access = await accessOf(scope);
      if (!access) return null;
      const { name } = await scope.tx.business.findUniqueOrThrow({
        where: { id: businessId },
        select: { name: true },
      });
      const provider = await providerOf(scope);
      // The domain of a reseller opens only its own businesses.
      if (site && site.resellerId !== provider?.resellerId) return null;
      return { access, businessName: name, modules: await modulesOn(scope), provider };
    },
  );
  if (found === 'closed') redirect('/status');
  // Left, deactivated or suspended since the last page.
  return found && { person, businessId, ...found };
});

/**
 * Every page of the business area starts with this. It shows who is there; the service that gives or
 * changes data still asks authorize().
 */
export const requireMember = async (): Promise<Member> =>
  (await findMember()) ?? redirect('/signin/business');

/**
 * Only for the frame around the pages: null on a page of the own account, which needs no business.
 * Everywhere else it leads away like requireMember().
 */
export async function memberForFrame(): Promise<Member | null> {
  const path = (await headers()).get('x-path') ?? '';
  return /^\/app\/account(?:[/?]|$)/.test(path) ? findMember() : requireMember();
}

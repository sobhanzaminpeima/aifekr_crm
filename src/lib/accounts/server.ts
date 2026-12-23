import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { accessOf, type Access } from '@/lib/access';
import { modulesOn, type ModuleName } from '@/lib/business/modules';
import { withTenant } from '@/lib/db';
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
}>;

/**
 * Every page of the business area starts with this. It shows who is there; the service that gives or
 * changes data still asks authorize().
 */
export const requireMember = cache(async (): Promise<Member> => {
  const person = await requireSignedIn();
  const { businessId, userId } = person;
  if (!businessId) redirect('/signin/business');
  const found = await withTenant(
    { businessId, actor: { type: 'user', id: userId } },
    async (scope) => {
      const access = await accessOf(scope);
      if (!access) return null;
      const { name } = await scope.tx.business.findUniqueOrThrow({
        where: { id: businessId },
        select: { name: true },
      });
      return { access, businessName: name, modules: await modulesOn(scope) };
    },
  );
  // Left, deactivated or suspended since the last page.
  if (!found) redirect('/signin/business');
  return { person, businessId, ...found };
});

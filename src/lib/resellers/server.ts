import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { requireSignedIn } from '@/lib/accounts/server';
import { hashToken, isToken, newToken } from '@/lib/accounts/token';
import type { SignedIn } from '@/lib/accounts/session';
import { database, partnerDatabase, type PartnerScope, type Region } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { maintenanceNow } from '@/lib/maintenance';
import { sentPartnerCookie } from '@/lib/http/cookies';
import { cleanLine, cleanText } from '@/lib/text/normalize';
import { termsOf } from './sales';
import { partnerProofOf, type PartnerProof } from './roles';

// For the pages and server actions of /partner.

export const PARTNER_SECONDS = 8 * 60 * 60;
const ENTER = '/partner/enter';

const tokenHash = cache(async (): Promise<string | null> => {
  const token = sentPartnerCookie((await headers()).get('cookie'));
  return isToken(token) ? hashToken(token) : null;
});

/** Without the address of the database there is no panel on this server. */
export const requirePanel = () => partnerDatabase() ?? notFound();

/** Runs one piece of work as the person of this session. Nobody there: to the way in. */
export async function asPartner<T>(
  work: (scope: PartnerScope, proof: PartnerProof | undefined) => Promise<T>,
): Promise<T> {
  const db = requirePanel();
  const person = await requireSignedIn();
  if ((await maintenanceNow(database())).isOn) redirect('/status');
  const hash = await tokenHash();
  // Another person signed in to the same browser: this session is not theirs.
  const done =
    hash &&
    (await db.withPartner(hash, async (scope) =>
      scope.me.userId === person.userId
        ? { value: await work(scope, partnerProofOf(person)) }
        : null,
    ));
  return done ? done.value : redirect(ENTER);
}

/** Who is here, for the frame. Read once for a request. */
export const partnerHere = cache(() =>
  asPartner(async ({ me, house, tx }) => ({
    hasOffer: (await termsOf({ tx })).offered !== null,
    me,
    house,
    brand: await tx.resellerBrand.findUnique({ where: { resellerId: house.id } }),
    unread: await tx.partnerMessage.count({
      where: {
        readAt: null,
        OR: [
          { forBusinessId: null, side: 'us' },
          { forBusinessId: { not: null }, side: 'them' },
        ],
      },
    }),
  })),
);

/** What this person is for a reseller. null: nothing. */
export const partnershipOf = (userId: string) =>
  database().withAccounts(async (scope) => {
    await scope.actAs(userId);
    const [row] = await scope.tx.$queryRaw<{ status: string; name: string }[]>`
      select "status", "name" from partnership_of(${userId}::uuid)`;
    return row ?? null;
  });

/** The new token, or null when the last proof was too long ago or not strong enough. */
export async function openPartner({ sessionId }: SignedIn): Promise<string | null> {
  const token = newToken();
  const isOpen = await database().withAccounts(async ({ tx }) => {
    const [row] = await tx.$queryRaw<{ opened: boolean }[]>`
      select open_partner(${sessionId}::uuid, ${hashToken(token)}) as opened`;
    return row!.opened;
  });
  return isOpen ? token : null;
}
export async function closePartner(): Promise<void> {
  const hash = await tokenHash();
  if (hash) await partnerDatabase()?.leave(hash);
}

export async function applyAsReseller(
  userId: string,
  input: { name: string; person: string; region: Region; note: string },
): Promise<void> {
  const name = cleanLine(input.name);
  const person = cleanLine(input.person);
  const note = cleanText(input.note).slice(0, 2000);
  if (name.length < 2 || name.length > 100) throw new AppError('partner.name');
  if (person.length < 2 || person.length > 100) throw new AppError('partner.person');
  const made = await database().withAccounts(async (scope) => {
    await scope.actAs(userId);
    const [row] = await scope.tx.$queryRaw<{ id: string | null }[]>`
      select apply_reseller(${name}, ${person}, ${input.region}::"Region", ${note})::text as id`;
    return row!.id;
  });
  if (!made) throw new AppError('partner.no_apply');
}

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormResult } from '@/components/ui/form';
import { withNext } from '@/lib/accounts/redirect';
import { requireSignedIn } from '@/lib/accounts/server';
import type { SignedIn } from '@/lib/accounts/session';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';

// What the pages and the server actions of the own account share.

/** We know the business, but these times belong to the person, and most are in Iran. */
export const zoneOf = (locale: string) => (locale === 'fa' ? 'Asia/Tehran' : 'UTC');

/**
 * For a page: who is there, and whether the last proof is fresh. No business is needed: somebody who
 * was removed from the last one must still see a change of the own number and stop it.
 */
export const self = (): Promise<SignedIn> => requireSignedIn();

export const provePage = (page: string) => withNext('/app/account/prove', page);

/**
 * For a server action. Without a fresh proof it leads to the page that asks for one, and back.
 * The work says what is wrong, or nothing; then the page is new afterwards.
 */
export async function change(
  page: string,
  work: (person: SignedIn) => Promise<FormResult | void>,
  { stay = false }: { stay?: boolean } = {},
): Promise<FormResult> {
  const person = await requireSignedIn();
  let answer: FormResult | void;
  try {
    answer = await work(person);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    if (error.code === 'proof.needed') redirect(provePage(page));
    if (error.code !== 'not_found') throw error;
    return { message: (await getT())('security.account.notFound') };
  }
  if (answer) return answer;
  if (!stay) refresh();
  return {};
}

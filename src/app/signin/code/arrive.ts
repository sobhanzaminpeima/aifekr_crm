import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { accounts } from '@/lib/accounts';
import { visitorAddress } from '@/lib/accounts/address';
import type { Browser, SignInResult } from '@/lib/accounts/finish';
import { DEVICE_SECONDS } from '@/lib/accounts/known-device';
import { insidePath, INVITE, isPartnerPath, withNext } from '@/lib/accounts/redirect';
import { sessionToken } from '@/lib/accounts/server';
import { SESSION_SECONDS } from '@/lib/accounts/session';
import { hostCookie, noCookie, sentCookie } from '@/lib/http/cookies';
import { getT } from '@/lib/i18n/server';
import { servedHere } from '@/lib/resellers/site';
import { STEP_SECONDS } from '@/lib/security/steps';

// What the ways of signing in share. Only for server actions.

export const cookieOf = async (name: string) => sentCookie((await headers()).get('cookie'), name);

/** Where the visitor is, for the limits. */
export const addressOf = async () =>
  visitorAddress((await headers()).get('x-forwarded-for'), accounts().proxyHops);

export const browserOf = async (): Promise<Browser> => ({
  oldToken: await sessionToken(),
  device: await cookieOf('device'),
  agent: (await headers()).get('user-agent'),
});

/** The text for a limit. */
export async function waitText(seconds: number): Promise<string> {
  return (await getT())('security.tryLater', { count: Math.max(1, Math.ceil(seconds / 60)) });
}

/** After a right proof: into the business, to the choice of one, or to the second proof. */
export async function arrive(next: string, result: SignInResult, spent: string): Promise<never> {
  const jar = await cookies();
  if (result.kind === 'second_factor') {
    const maxAgeSeconds = STEP_SECONDS.second_factor;
    jar.set(hostCookie('second', result.step, { maxAgeSeconds }));
    jar.set(noCookie(spent));
    redirect(withNext('/signin/code/second', next));
  }
  jar.set(hostCookie('session', result.token, { maxAgeSeconds: SESSION_SECONDS }));
  if (result.device) {
    jar.set(hostCookie('device', result.device, { maxAgeSeconds: DEVICE_SECONDS }));
  }
  jar.set(noCookie(spent));

  // With one business there is nothing to choose.
  const { open, businessesOf, enter } = accounts();
  const [only, ...others] = await servedHere(await businessesOf(result.userId), ({ id }) => id);
  const person = await open(result.token);
  if (person && only?.isOpen && others.length === 0) {
    await enter(person, only.id);
    redirect(insidePath(next));
  }
  // Somebody without a business has nothing to choose, but may accept an invitation.
  if (insidePath(next) === INVITE) redirect(INVITE);
  if (isPartnerPath(insidePath(next))) redirect(insidePath(next));
  redirect(withNext('/signin/business', next));
}

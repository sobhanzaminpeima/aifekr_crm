import { cookies, headers } from 'next/headers';
import { accounts } from '@/lib/accounts';
import { visitorAddress } from '@/lib/accounts/address';
import { DEVICE_SECONDS } from '@/lib/accounts/known-device';
import { adminCookie, hostCookie, noCookie, sentCookie } from '@/lib/http/cookies';
import type { Browser } from '@/lib/platform/people/browser';
import { adminToken } from '@/lib/platform/server';
import { ADMIN_SESSION_SECONDS } from '@/lib/platform/session';

// What the ways to sign in to /admin share. Only for pages and server actions behind the door.

/** Their names are not those of /app, so a sign-in there and one here do not disturb each other. */
type StepCookie = 'admin-second' | 'admin-passkey' | 'admin-setup';

export const cookieOf = async (name: StepCookie | 'admin-device') =>
  sentCookie((await headers()).get('cookie'), name);

export const keepStep = async (name: StepCookie, step: string, maxAgeSeconds: number) =>
  void (await cookies()).set(hostCookie(name, step, { maxAgeSeconds, sameSite: 'strict' }));

/** Where the visitor is, for the limits and the list of devices. */
export const addressOf = async () =>
  visitorAddress((await headers()).get('x-forwarded-for'), accounts().proxyHops);

export const browserOf = async (): Promise<Browser> => ({
  oldToken: await adminToken(),
  device: await cookieOf('admin-device'),
  agent: (await headers()).get('user-agent'),
  address: await addressOf(),
});

export const keepAdminToken = async (token: string) =>
  void (await cookies()).set(adminCookie(token, ADMIN_SESSION_SECONDS));

/** After a complete sign-in. */
export async function keepSession(
  { token, device }: { token: string; device: string },
  spent?: StepCookie,
): Promise<void> {
  const jar = await cookies();
  await keepAdminToken(token);
  jar.set(
    hostCookie('admin-device', device, { maxAgeSeconds: DEVICE_SECONDS, sameSite: 'strict' }),
  );
  if (spent) jar.set(noCookie(spent));
}

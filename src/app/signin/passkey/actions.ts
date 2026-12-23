'use server';

import { cookies } from 'next/headers';
import { hostCookie } from '@/lib/http/cookies';
import { getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import { STEP_SECONDS } from '@/lib/security/steps';
import { addressOf, arrive, browserOf, cookieOf, waitText } from '../code/arrive';
import type { AskedPasskey } from './use-passkey';

export async function askPasskey(): Promise<AskedPasskey> {
  const asked = await security().signIn.askPasskey(await addressOf());
  if (asked.kind === 'wait') return { problem: await waitText(asked.seconds) };
  const maxAgeSeconds = STEP_SECONDS.passkey_sign_in;
  (await cookies()).set(hostCookie('passkey', asked.step, { maxAgeSeconds }));
  return { options: asked.options };
}

/** `answer` is what the browser made. The service checks all of it. */
export async function enterPasskey(next: string, answer: unknown): Promise<string | void> {
  const t = await getT();
  const result = await security().signIn.withPasskey({
    step: await cookieOf('passkey'),
    answer,
    browser: await browserOf(),
  });
  if (result.kind === 'wrong') return t('security.passkeyStep.failed');
  if (result.kind === 'closed') return t('signin.closedAccount');
  await arrive(next, result, 'passkey');
}

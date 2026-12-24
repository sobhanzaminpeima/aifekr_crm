'use server';

import { cookies } from 'next/headers';
import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { hostCookie } from '@/lib/http/cookies';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import type { SecondResult } from '@/lib/security/sign-in';
import { STEP_SECONDS } from '@/lib/security/steps';
import type { AskedPasskey } from '../../passkey/use-passkey';
import { arrive, browserOf, cookieOf, waitText } from '../arrive';

const form = z.strictObject({ code: z.string().max(200) });

type Problem = Exclude<SecondResult, { kind: 'signed_in' | 'second_factor' }>;
async function problemOf(result: Problem): Promise<string> {
  const t = await getT();
  switch (result.kind) {
    case 'wait':
      return waitText(result.seconds);
    case 'wrong':
      return t('security.second.wrong', { count: result.left });
    case 'not_a_code':
      return t('security.second.notACode');
    case 'expired':
      return t('security.second.expired');
    case 'busy':
      return t('security.busy');
    case 'closed':
      return t('signin.closedAccount');
  }
}

export async function enterSecondCode(next: string, data: FormData): Promise<FormResult> {
  const result = await security().signIn.withSecondCode({
    step: await cookieOf('second'),
    code: readForm(form, data).code,
    browser: await browserOf(),
  });
  if (result.kind === 'signed_in' || result.kind === 'second_factor') {
    return arrive(next, result, 'second');
  }
  const text = await problemOf(result);
  const isField = result.kind === 'wrong' || result.kind === 'not_a_code';
  return isField ? { errors: { code: text } } : { message: text };
}

export async function askSecondPasskey(): Promise<AskedPasskey> {
  const asked = await security().signIn.askSecondPasskey(await cookieOf('second'));
  if (!asked) return { problem: (await getT())('security.second.expired') };
  const maxAgeSeconds = STEP_SECONDS.passkey_sign_in;
  (await cookies()).set(hostCookie('passkey', asked.step, { maxAgeSeconds }));
  return { options: asked.options };
}

export async function enterSecondPasskey(next: string, answer: unknown): Promise<string | void> {
  const result = await security().signIn.withSecondPasskey({
    step: await cookieOf('second'),
    passkeyStep: await cookieOf('passkey'),
    answer,
    browser: await browserOf(),
  });
  if (result.kind === 'signed_in' || result.kind === 'second_factor') {
    return arrive(next, result, 'second');
  }
  if (result.kind === 'wrong') return (await getT())('security.passkeyStep.failed');
  return problemOf(result);
}

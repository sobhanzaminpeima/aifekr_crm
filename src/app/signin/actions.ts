'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { accounts } from '@/lib/accounts';
import { visitorAddress } from '@/lib/accounts/address';
import { CHALLENGE_SECONDS, CODE_LENGTH, type AskResult } from '@/lib/accounts/codes';
import { DEVICE_SECONDS } from '@/lib/accounts/known-device';
import { insidePath, withNext } from '@/lib/accounts/redirect';
import { sessionToken } from '@/lib/accounts/server';
import { SESSION_SECONDS } from '@/lib/accounts/session';
import { AppError } from '@/lib/errors';
import { hostCookie, noCookie, sentCookie } from '@/lib/http/cookies';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { parsePhone } from '@/lib/phone';
import { toLatinDigits } from '@/lib/text/digits';

// `next` comes from the browser. insidePath() checks it every time it is used.

const phoneForm = z.strictObject({ phone: z.string().max(100) });
const codeForm = z.strictObject({ code: z.string().max(100) });
const businessForm = z.strictObject({ businessId: z.string().max(100) });

export type CodeAnswer = FormResult & { blocked?: true };

/** Sends a code to this number and remembers the request in a cookie of this browser. */
async function ask(phone: string): Promise<AskResult> {
  const t = await getT();
  const sent = await headers();
  const own = sent.get('cookie');
  const result = await accounts().ask({
    phone,
    locale: t.locale,
    address: visitorAddress(sent.get('x-forwarded-for'), accounts().proxyHops),
    device: sentCookie(own, 'device'),
    challenge: sentCookie(own, 'signin'),
  });
  if (result.kind === 'sent') {
    (await cookies()).set(
      hostCookie('signin', result.challenge, { maxAgeSeconds: CHALLENGE_SECONDS }),
    );
  }
  return result;
}

async function problemOf(result: Exclude<AskResult, { kind: 'sent' }>): Promise<string> {
  const t = await getT();
  if (result.kind === 'not_sent') return t('signin.notSent');
  return result.seconds <= 90
    ? t('signin.waitSeconds', { count: result.seconds })
    : t('signin.waitMinutes', { count: Math.ceil(result.seconds / 60) });
}

export async function askForCode(next: string, data: FormData): Promise<FormResult> {
  const t = await getT();
  const phone = parsePhone(readForm(phoneForm, data).phone);
  if (!phone.ok) {
    return {
      errors: {
        phone: t(phone.reason === 'empty' ? 'validation.required' : 'signin.phoneProblem'),
      },
    };
  }
  if (phone.kind === 'landline') return { errors: { phone: t('signin.landline') } };
  const result = await ask(phone.e164);
  if (result.kind !== 'sent') return { message: await problemOf(result) };
  redirect(withNext('/signin/code', next));
}

/** Another code for the same number. The number comes from the database, not from the browser. */
export async function askAgain(next: string): Promise<string | void> {
  const waiting = await accounts().waiting(sentCookie((await headers()).get('cookie'), 'signin'));
  if (!waiting) redirect(withNext('/signin', next));
  const result = await ask(waiting.phone);
  if (result.kind !== 'sent') return problemOf(result);
}

export async function enterCode(next: string, data: FormData): Promise<CodeAnswer> {
  const t = await getT();
  const code = toLatinDigits(readForm(codeForm, data).code).replace(/[\s\u200c\u200e\u200f-]/g, '');
  if (!new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code)) {
    return { errors: { code: t('signin.codeProblem') } };
  }
  const { check, open, businessesOf, enter } = accounts();
  const result = await check({
    code,
    challenge: sentCookie((await headers()).get('cookie'), 'signin'),
    oldToken: await sessionToken(),
  });
  if (result.kind === 'wrong') {
    return { errors: { code: t('signin.codeWrong', { count: result.left }) } };
  }
  if (result.kind === 'blocked') return { blocked: true };
  if (result.kind === 'expired') return { message: t('signin.codeExpired') };
  if (result.kind === 'closed') return { message: t('signin.closedAccount') };

  const jar = await cookies();
  jar.set(hostCookie('session', result.token, { maxAgeSeconds: SESSION_SECONDS }));
  jar.set(hostCookie('device', result.device, { maxAgeSeconds: DEVICE_SECONDS }));
  jar.set(noCookie('signin'));

  // With one business there is nothing to choose.
  const [only, ...others] = await businessesOf(result.userId);
  const person = await open(result.token);
  if (person && only?.isOpen && others.length === 0) {
    await enter(person, only.id);
    redirect(insidePath(next));
  }
  redirect(withNext('/signin/business', next));
}

export async function chooseBusiness(next: string, data: FormData): Promise<FormResult> {
  const { open, enter } = accounts();
  const person = await open(await sessionToken());
  if (!person) redirect(withNext('/signin', next));
  try {
    await enter(person, readForm(businessForm, data).businessId);
  } catch (error) {
    if (!(error instanceof AppError) || error.code !== 'not_found') throw error;
    return { message: (await getT())('signin.cannotEnter') };
  }
  redirect(insidePath(next));
}

export async function signOut(): Promise<void> {
  await accounts().signOut(await sessionToken());
  (await cookies()).set(noCookie('session'));
  redirect('/signin');
}

import { cookies } from 'next/headers';
import type { FormResult } from '@/components/ui/form';
import { accounts } from '@/lib/accounts';
import { CHALLENGE_SECONDS, CODE_LENGTH, type AskResult, type CodeUse } from '@/lib/accounts/codes';
import { hostCookie } from '@/lib/http/cookies';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { parsePhone } from '@/lib/phone';
import { toLatinDigits } from '@/lib/text/digits';
import { z } from 'zod';
import { addressOf, cookieOf } from './arrive';

// Everything around a code by SMS: for the sign-in, for a new proof and for a new number.

export type CodeAnswer = FormResult & { blocked?: true };

/** Each use has a cookie of its own, so that one does not end the other. */
export const CODE_COOKIES = {
  sign_in: 'signin',
  prove_again: 'prove',
  new_phone: 'newphone',
} as const;

/** Sends a code to this number and remembers the request in a cookie of this browser. */
export async function ask(phone: string, use?: CodeUse): Promise<AskResult> {
  const { locale } = await getT();
  const cookie = CODE_COOKIES[use?.purpose ?? 'sign_in'];
  const result = await accounts().ask({
    phone,
    locale,
    use,
    address: await addressOf(),
    device: await cookieOf('device'),
    challenge: await cookieOf(cookie),
  });
  if (result.kind === 'sent') {
    (await cookies()).set(
      hostCookie(cookie, result.challenge, { maxAgeSeconds: CHALLENGE_SECONDS }),
    );
  }
  return result;
}

/** The code that this browser waits for. */
export const waitingFor = async (use?: CodeUse) =>
  accounts().waiting(await cookieOf(CODE_COOKIES[use?.purpose ?? 'sign_in']), use);

export async function problemOf(result: Exclude<AskResult, { kind: 'sent' }>): Promise<string> {
  const t = await getT();
  if (result.kind === 'not_sent') return t('signin.notSent');
  return result.seconds <= 90
    ? t('signin.waitSeconds', { count: result.seconds })
    : t('signin.waitMinutes', { count: Math.ceil(result.seconds / 60) });
}

/** A mobile number, or what is wrong with it. */
export async function readPhone(typed: string): Promise<{ e164: string } | { problem: string }> {
  const t = await getT();
  const phone = parsePhone(typed);
  if (!phone.ok) {
    return { problem: t(phone.reason === 'empty' ? 'validation.required' : 'signin.phoneProblem') };
  }
  return phone.kind === 'landline' ? { problem: t('signin.landline') } : { e164: phone.e164 };
}

const codeForm = z.strictObject({ code: z.string().max(100) });
/** The six digits of a form, or null. */
export function readCode(data: FormData): string | null {
  const code = toLatinDigits(readForm(codeForm, data).code).replace(/[\s\u200c\u200e\u200f-]/g, '');
  return new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code) ? code : null;
}

export async function codeProblem(
  result: { kind: 'wrong'; left: number } | { kind: 'blocked' } | { kind: 'expired' } | null,
): Promise<CodeAnswer> {
  const t = await getT();
  if (!result) return { errors: { code: t('signin.codeProblem') } };
  if (result.kind === 'wrong') {
    return { errors: { code: t('signin.codeWrong', { count: result.left }) } };
  }
  if (result.kind === 'blocked') return { blocked: true };
  return { message: t('signin.codeExpired') };
}

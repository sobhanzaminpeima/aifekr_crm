'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { accounts } from '@/lib/accounts';
import { insidePath, withNext } from '@/lib/accounts/redirect';
import { sessionToken } from '@/lib/accounts/server';
import { AppError } from '@/lib/errors';
import { noCookie } from '@/lib/http/cookies';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { isServedHere } from '@/lib/resellers/site';
import { arrive, browserOf, cookieOf } from './code/arrive';
import {
  ask,
  codeProblem,
  problemOf,
  readCode,
  readPhone,
  waitingFor,
  type CodeAnswer,
} from './code/ask';

// `next` comes from the browser. insidePath() checks it every time it is used.

const phoneForm = z.strictObject({ phone: z.string().max(100) });
const businessForm = z.strictObject({ businessId: z.string().max(100) });

export async function askForCode(next: string, data: FormData): Promise<FormResult> {
  const phone = await readPhone(readForm(phoneForm, data).phone);
  if ('problem' in phone) return { errors: { phone: phone.problem } };
  const result = await ask(phone.e164);
  if (result.kind !== 'sent') return { message: await problemOf(result) };
  redirect(withNext('/signin/code', next));
}

/** Another code for the same number. The number comes from the database, not from the browser. */
export async function askAgain(next: string): Promise<string | void> {
  const waiting = await waitingFor();
  if (!waiting) redirect(withNext('/signin', next));
  const result = await ask(waiting.phone);
  if (result.kind !== 'sent') return problemOf(result);
}

export async function enterCode(next: string, data: FormData): Promise<CodeAnswer> {
  const code = readCode(data);
  if (!code) return codeProblem(null);
  const result = await accounts().check({
    ...(await browserOf()),
    code,
    challenge: await cookieOf('signin'),
  });
  if (result.kind === 'closed') return { message: (await getT())('signin.closedAccount') };
  if (result.kind !== 'signed_in' && result.kind !== 'second_factor') return codeProblem(result);
  return arrive(next, result, 'signin');
}

export async function chooseBusiness(next: string, data: FormData): Promise<FormResult> {
  const { open, enter } = accounts();
  const person = await open(await sessionToken());
  if (!person) redirect(withNext('/signin', next));
  try {
    const { businessId } = readForm(businessForm, data);
    // The same answer as for a business that does not exist.
    if (z.uuid().safeParse(businessId).success && !(await isServedHere(businessId)))
      throw new AppError('not_found');
    await enter(person, businessId);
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

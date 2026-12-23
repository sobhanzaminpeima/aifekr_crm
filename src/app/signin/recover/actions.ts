'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { accounts } from '@/lib/accounts';
import { hostCookie, noCookie } from '@/lib/http/cookies';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import { STEP_SECONDS } from '@/lib/security/steps';
import { addressOf, cookieOf, waitText } from '../code/arrive';
import {
  ask,
  codeProblem,
  problemOf,
  readCode,
  readPhone,
  waitingFor,
  type CodeAnswer,
} from '../code/ask';

const startForm = z.strictObject({ phone: z.string().max(100), code: z.string().max(200) });
const phoneForm = z.strictObject({ phone: z.string().max(100) });

export async function startRecovery(data: FormData): Promise<FormResult> {
  const t = await getT();
  const { phone: typed, code } = readForm(startForm, data);
  const phone = await readPhone(typed);
  if ('problem' in phone) return { errors: { phone: phone.problem } };
  const result = await security().recovery.begin({
    phone: phone.e164,
    code,
    address: await addressOf(),
    device: await cookieOf('device'),
  });
  switch (result.kind) {
    case 'wait':
      return { message: await waitText(result.seconds) };
    case 'wrong':
      return { message: t('security.recover.wrong') };
    case 'not_a_code':
      return { errors: { code: t('security.recover.notACode') } };
    case 'busy':
      return { message: t('security.busy') };
  }
  const maxAgeSeconds = STEP_SECONDS.recovery;
  (await cookies()).set(hostCookie('recover', result.step, { maxAgeSeconds }));
  redirect('/signin/recover/number');
}

/** Whose number it is, from the step of this browser. */
async function person(): Promise<string> {
  return (
    (await security().recovery.personOf(await cookieOf('recover'))) ?? redirect('/signin/recover')
  );
}

export async function askNewNumber(data: FormData): Promise<FormResult> {
  const userId = await person();
  const phone = await readPhone(readForm(phoneForm, data).phone);
  if ('problem' in phone) return { errors: { phone: phone.problem } };
  const result = await ask(phone.e164, { purpose: 'new_phone', userId });
  if (result.kind !== 'sent') return { message: await problemOf(result) };
  redirect('/signin/recover/code');
}

export async function askNewNumberAgain(): Promise<string | void> {
  const use = { purpose: 'new_phone', userId: await person() } as const;
  const waiting = await waitingFor(use);
  if (!waiting) redirect('/signin/recover/number');
  const result = await ask(waiting.phone, use);
  if (result.kind !== 'sent') return problemOf(result);
}

export async function enterNewNumber(data: FormData): Promise<CodeAnswer> {
  const t = await getT();
  const code = readCode(data);
  if (!code) return codeProblem(null);
  const result = await security().recovery.finish(await cookieOf('recover'), accounts().takeCode, {
    challenge: await cookieOf('newphone'),
    code,
  });
  switch (result.kind) {
    case 'started': {
      const jar = await cookies();
      jar.set(noCookie('recover'));
      jar.set(noCookie('newphone'));
      redirect('/signin/recover/done');
    }
    case 'start_again':
      return { message: t('security.recover.expired') };
    case 'same':
    case 'taken':
    case 'waiting':
      return { message: t(`security.newPhone.${result.kind}`) };
    default:
      return codeProblem(result);
  }
}

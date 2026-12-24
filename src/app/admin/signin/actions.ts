'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import type { AskedPasskey } from '@/app/signin/passkey/use-passkey';
import { waitText } from '@/app/signin/code/arrive';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { people } from '@/lib/platform/people';
import { STEP_SECONDS } from '@/lib/platform/people/steps';
import { requireOpenDoor } from '@/lib/platform/server';
import { addressOf, browserOf, cookieOf, keepSession, keepStep } from './flow';

const passwordForm = z.strictObject({
  login: z.string().max(200),
  password: z.string().max(1000),
});
const codeForm = z.strictObject({ code: z.string().max(200) });
const emergencyForm = z.strictObject({ login: z.string().max(200), code: z.string().max(200) });

/** What was left empty, or nothing. */
async function emptyFields(typed: Record<string, string>): Promise<FormResult | null> {
  const text = (await getT())('platformPeople.signIn.empty');
  const errors = Object.entries(typed).flatMap(([name, value]) =>
    value.trim() ? [] : [[name, text]],
  );
  return errors.length > 0 ? { errors: Object.fromEntries(errors) } : null;
}

export async function enterPassword(data: FormData): Promise<FormResult> {
  await requireOpenDoor();
  const typed = readForm(passwordForm, data);
  const empty = await emptyFields(typed);
  if (empty) return empty;
  const result = await people().signIn.withPassword({ ...typed, browser: await browserOf() });
  const t = await getT();
  switch (result.kind) {
    case 'wait':
      return { message: await waitText(result.seconds) };
    case 'busy':
      return { message: t('security.busy') };
    case 'wrong':
      return { message: t('platformPeople.signIn.wrong') };
  }
  await keepStep('admin-second', result.step, STEP_SECONDS.second_factor);
  redirect('/admin/signin/second');
}

export async function enterCode(data: FormData): Promise<FormResult> {
  await requireOpenDoor();
  const typed = readForm(codeForm, data);
  const empty = await emptyFields(typed);
  if (empty) return empty;
  const result = await people().signIn.withSecondCode({
    ...typed,
    step: await cookieOf('admin-second'),
    browser: await browserOf(),
  });
  const t = await getT();
  switch (result.kind) {
    case 'wait':
      return { message: await waitText(result.seconds) };
    case 'busy':
      return { message: t('security.busy') };
    case 'not_a_code':
      return { errors: { code: t('security.second.notACode') } };
    case 'wrong':
      return { errors: { code: t('security.second.wrong', { count: result.left }) } };
    case 'expired':
      return { message: t('security.second.expired') };
  }
  await keepSession(result, 'admin-second');
  redirect('/admin');
}

export async function askPasskey(): Promise<AskedPasskey> {
  await requireOpenDoor();
  const asked = await people().signIn.askPasskey(await addressOf());
  if (asked.kind === 'wait') return { problem: await waitText(asked.seconds) };
  await keepStep('admin-passkey', asked.step, STEP_SECONDS.passkey_sign_in);
  return { options: asked.options };
}

/** `answer` is what the browser made. The service checks all of it. */
export async function enterPasskey(answer: unknown): Promise<string | void> {
  await requireOpenDoor();
  const result = await people().signIn.withPasskey({
    step: await cookieOf('admin-passkey'),
    answer,
    browser: await browserOf(),
  });
  if (result.kind === 'wrong') return (await getT())('security.passkeyStep.failed');
  await keepSession(result, 'admin-passkey');
  redirect('/admin');
}

export async function enterEmergency(data: FormData): Promise<FormResult> {
  await requireOpenDoor();
  const typed = readForm(emergencyForm, data);
  const empty = await emptyFields(typed);
  if (empty) return empty;
  const result = await people().signIn.withEmergencyCode({ ...typed, browser: await browserOf() });
  const t = await getT();
  switch (result.kind) {
    case 'wait':
      return { message: await waitText(result.seconds) };
    case 'busy':
      return { message: t('security.busy') };
    case 'not_a_code':
      return { errors: { code: t('platformPeople.emergencySignIn.notACode') } };
    case 'wrong':
      return { message: t('platformPeople.emergencySignIn.wrong') };
  }
  await keepSession(result);
  redirect('/admin');
}

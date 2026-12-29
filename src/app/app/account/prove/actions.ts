'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { cookieOf, waitText } from '@/app/signin/code/arrive';
import {
  ask,
  codeProblem,
  problemOf,
  readCode,
  waitingFor,
  type CodeAnswer,
} from '@/app/signin/code/ask';
import type { AskedPasskey } from '@/app/signin/passkey/use-passkey';
import { accounts } from '@/lib/accounts';
import { withNext } from '@/lib/accounts/redirect';
import { requireSignedIn, sessionToken } from '@/lib/accounts/server';
import { SESSION_SECONDS } from '@/lib/accounts/session';
import { hostCookie, noCookie } from '@/lib/http/cookies';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import type { ProveResult } from '@/lib/security/prove';
import { STEP_SECONDS } from '@/lib/security/steps';
import { afterProof } from './next';

const PAGE = '/app/account/prove';
const codeForm = z.strictObject({ code: z.string().max(200) });
const passwordForm = z.strictObject({ password: z.string().max(1000) });

async function textOf(result: Exclude<ProveResult, { kind: 'proved' }>): Promise<string> {
  const t = await getT();
  switch (result.kind) {
    case 'wait':
      return waitText(result.seconds);
    case 'busy':
      return t('security.busy');
    case 'not_a_code':
      return t('security.second.notACode');
    case 'wrong':
      return t('security.prove.wrong');
  }
}

/** With a new token: one that was copied before the proof does not get what the proof opens. */
async function finish(next: string): Promise<never> {
  const token = await accounts().rotate(await sessionToken(), { now: true });
  if (token) {
    (await cookies()).set(hostCookie('session', token, { maxAgeSeconds: SESSION_SECONDS }));
  }
  redirect(afterProof(next));
}

export async function proveWithCode(next: string, data: FormData): Promise<FormResult> {
  const person = await requireSignedIn();
  const result = await security().prove.withCode(person, readForm(codeForm, data).code);
  if (result.kind === 'proved') return finish(next);
  return { errors: { code: await textOf(result) } };
}

export async function proveWithPassword(next: string, data: FormData): Promise<FormResult> {
  const person = await requireSignedIn();
  const { password } = readForm(passwordForm, data);
  const result = await security().prove.withPassword(person, password);
  if (result.kind === 'proved') return finish(next);
  return { errors: { password: await textOf(result) } };
}

export async function askProofPasskey(): Promise<AskedPasskey> {
  const { step, options } = await security().prove.askPasskey(await requireSignedIn());
  const maxAgeSeconds = STEP_SECONDS.prove_again;
  (await cookies()).set(hostCookie('passkey', step, { maxAgeSeconds }));
  return { options };
}

export async function proveWithPasskey(next: string, answer: unknown): Promise<string | void> {
  const person = await requireSignedIn();
  const result = await security().prove.withPasskey(person, await cookieOf('passkey'), answer);
  if (result.kind === 'proved') return finish(next);
  return textOf(result);
}

/** Only to the number of the account, and only when a code by SMS is enough for this person. */
async function sendCode(next: string): Promise<string | void> {
  const person = await requireSignedIn();
  const { phone } = await security().prove.ways(person);
  if (!phone) redirect(withNext(PAGE, afterProof(next)));
  const result = await ask(phone, { purpose: 'prove_again', userId: person.userId });
  if (result.kind !== 'sent') return problemOf(result);
}

export async function askProofCode(next: string): Promise<FormResult> {
  const message = await sendCode(next);
  if (message) return { message };
  redirect(withNext(`${PAGE}/code`, afterProof(next)));
}

export async function askProofCodeAgain(next: string): Promise<string | void> {
  const { userId } = await requireSignedIn();
  if (!(await waitingFor({ purpose: 'prove_again', userId }))) {
    redirect(withNext(PAGE, afterProof(next)));
  }
  return sendCode(next);
}

export async function enterProofCode(next: string, data: FormData): Promise<CodeAnswer> {
  const person = await requireSignedIn();
  const code = readCode(data);
  if (!code) return codeProblem(null);
  const result = await security().prove.withPhoneCode(person, accounts().takeCode, {
    challenge: await cookieOf('prove'),
    code,
  });
  if (result.kind !== 'proved') return codeProblem(result);
  (await cookies()).set(noCookie('prove'));
  return finish(next);
}

'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { cookieOf } from '@/app/signin/code/arrive';
import {
  ask,
  codeProblem,
  problemOf,
  readCode,
  readPhone,
  waitingFor,
  type CodeAnswer,
} from '@/app/signin/code/ask';
import { accounts } from '@/lib/accounts';
import { requireProof } from '@/lib/accounts/proof';
import { requireSignedIn } from '@/lib/accounts/server';
import { noCookie } from '@/lib/http/cookies';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import { change, provePage } from '../work';

const PAGE = '/app/account/phone';
const form = z.strictObject({ phone: z.string().max(100) });

export async function askNewPhone(data: FormData): Promise<FormResult> {
  return change(PAGE, async (person) => {
    requireProof(person);
    await security().phoneChanges.requireProofFor(person);
    const phone = await readPhone(readForm(form, data).phone);
    if ('problem' in phone) return { errors: { phone: phone.problem } };
    if (await security().phoneChanges.waiting(person.userId)) {
      return { message: (await getT())('security.newPhone.waiting') };
    }
    const result = await ask(phone.e164, { purpose: 'new_phone', userId: person.userId });
    if (result.kind !== 'sent') return { message: await problemOf(result) };
    redirect(`${PAGE}/code`);
  });
}

export async function askNewPhoneAgain(): Promise<string | void> {
  const person = await requireSignedIn();
  if (!person.provedNow) redirect(provePage(PAGE));
  const use = { purpose: 'new_phone', userId: person.userId } as const;
  const waiting = await waitingFor(use);
  if (!waiting) redirect(PAGE);
  const result = await ask(waiting.phone, use);
  if (result.kind !== 'sent') return problemOf(result);
}

export async function enterNewPhone(data: FormData): Promise<CodeAnswer> {
  let blocked: true | undefined;
  const answer = await change(`${PAGE}/code`, async (person) => {
    const proof = requireProof(person);
    const code = readCode(data);
    if (!code) return codeProblem(null);
    const result = await security().phoneChanges.start(person, proof, accounts().takeCode, {
      challenge: await cookieOf('newphone'),
      code,
    });
    switch (result.kind) {
      case 'started':
        (await cookies()).set(noCookie('newphone'));
        return redirect(PAGE);
      case 'same':
      case 'taken':
      case 'waiting':
        return { message: (await getT())(`security.newPhone.${result.kind}`) };
    }
    const problem = await codeProblem(result);
    blocked = problem.blocked;
    return problem;
  });
  return { ...answer, blocked };
}

/** From every session, without a new proof. */
export async function cancelPhoneChange(id: string): Promise<FormResult> {
  return change(PAGE, async (person) => {
    if (await security().phoneChanges.cancel(person, id)) return;
    return { message: (await getT())('security.phone.late') };
  });
}

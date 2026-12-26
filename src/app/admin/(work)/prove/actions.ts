'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { keepStep, cookieOf, keepAdminToken } from '@/app/admin/signin/flow';
import { waitText } from '@/app/signin/code/arrive';
import type { AskedPasskey } from '@/app/signin/passkey/use-passkey';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { staffSessions } from '@/lib/platform';
import { people } from '@/lib/platform/people';
import type { StaffProveResult } from '@/lib/platform/people/prove';
import { STEP_SECONDS } from '@/lib/platform/people/steps';
import { adminToken, requireStaff } from '@/lib/platform/server';
import { afterProof } from './next';

const codeForm = z.strictObject({ code: z.string().max(200) });

async function textOf(result: Exclude<StaffProveResult, { kind: 'proved' }>): Promise<string> {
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

/** With a new token: one that was copied before the proof is worth nothing. */
async function finish(next: string): Promise<never> {
  const token = await staffSessions().renew(await adminToken());
  if (token) await keepAdminToken(token);
  redirect(afterProof(next));
}

export async function proveWithCode(next: string, data: FormData): Promise<FormResult> {
  const staff = await requireStaff();
  const result = await people().prove.withCode(staff, readForm(codeForm, data).code);
  if (result.kind === 'proved') return finish(next);
  return { errors: { code: await textOf(result) } };
}

export async function askProofPasskey(): Promise<AskedPasskey> {
  const { step, options } = await people().prove.askPasskey(await requireStaff());
  await keepStep('admin-passkey', step, STEP_SECONDS.prove_again);
  return { options };
}

export async function proveWithPasskey(next: string, answer: unknown): Promise<string | void> {
  const staff = await requireStaff();
  const step = await cookieOf('admin-passkey');
  const result = await people().prove.withPasskey(staff, step, answer);
  if (result.kind === 'proved') return finish(next);
  return textOf(result);
}

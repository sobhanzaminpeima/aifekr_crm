'use server';

import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { requireProof } from '@/lib/accounts/proof';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import { change } from '../work';

const PAGE = '/app/account/sessions';
const form = z.strictObject({ name: z.string().max(1000) });

export async function nameDevice(id: string, data: FormData): Promise<FormResult> {
  return change(PAGE, async (person) => {
    if (await security().account.nameSession(person, id, readForm(form, data).name)) return;
    return { errors: { name: (await getT())('security.account.nameProblem') } };
  });
}

export async function endDevice(id: string): Promise<FormResult> {
  return change(PAGE, (person) =>
    // Only for another device: signing out here is always possible.
    security().account.endSession(
      person,
      id,
      id === person.sessionId ? undefined : requireProof(person),
    ),
  );
}

export async function endOtherDevices(): Promise<FormResult> {
  return change(PAGE, async (person) => {
    await security().account.endOtherSessions(person, requireProof(person));
  });
}

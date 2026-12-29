'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { requireSignedIn } from '@/lib/accounts/server';
import { partnerCookie } from '@/lib/http/cookies';
import { readForm } from '@/lib/http/read-form';
import {
  applyAsReseller,
  openPartner,
  PARTNER_SECONDS,
  requirePanel,
} from '@/lib/resellers/server';
import { provePage, refused } from '../run';

const ENTER = '/partner/enter';

/** Opens the panel right after a strong proof, or leads to the proof and back. */
export async function enter(): Promise<void> {
  requirePanel();
  const person = await requireSignedIn();
  const token = await openPartner(person);
  if (!token) redirect(person.provedNow ? `${ENTER}?weak=1` : provePage(ENTER));
  (await cookies()).set(partnerCookie(token, PARTNER_SECONDS));
  redirect('/partner');
}

const text = z.string().max(5000);
const form = z.strictObject({
  name: text,
  person: text,
  region: z.enum(['iran', 'international']),
  note: text,
});
export async function apply(data: FormData): Promise<FormResult> {
  requirePanel();
  const person = await requireSignedIn();
  try {
    await applyAsReseller(person.userId, readForm(form, data));
  } catch (error) {
    return refused(error, '/partner/apply');
  }
  redirect(ENTER);
}

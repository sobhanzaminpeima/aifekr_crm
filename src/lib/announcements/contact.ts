import { z } from 'zod';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { parsePhone } from '@/lib/phone';
import { providerOf } from '@/lib/resellers/provider';
import { cleanLine } from '@/lib/text/normalize';

/** The name of the setting in the database. */
export const CONTACT = 'support.contact';

/** How a customer reaches the support of the platform. */
export type Contact = { phone: string | null; email: string | null };
const saved = z.object({ phone: z.string().nullable(), email: z.string().nullable() });

export const contactOf = (value: unknown): Contact => {
  const read = saved.safeParse(value);
  return read.success ? read.data : { phone: null, email: null };
};

/** One of them may stay empty. */
export function checkContact(typed: { phone: string; email: string }): Contact {
  const phoneText = cleanLine(typed.phone);
  const email = cleanLine(typed.email);
  const phone = phoneText ? parsePhone(phoneText) : null;
  if (phone && !phone.ok) throw new AppError('setting.phone');
  if (email && !z.email().max(200).safeParse(email).success) throw new AppError('setting.email');
  return { phone: phone?.ok ? phone.e164 : null, email: email || null };
}

/** A customer of a reseller reaches its reseller, and does not hear of us. */
export async function supportContact(s: Pick<TenantScope, 'tx'>): Promise<Contact> {
  const provider = await providerOf(s);
  if (provider) return { phone: provider.supportPhone, email: provider.supportEmail };
  const { tx } = s;
  const row = await tx.platformSetting.findUnique({ where: { name: CONTACT } });
  return contactOf(row?.value);
}

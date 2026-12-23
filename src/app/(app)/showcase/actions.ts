'use server';

import type { FormResult } from '@/components/ui/form';
import { getT } from '@/lib/i18n/server';
import { formatMoney, parseMoney } from '@/lib/money';
import { formatPhone, parsePhone } from '@/lib/phone';
import { cleanLine } from '@/lib/text/normalize';
import { requireShowcase } from './rule';

/** Checks the sample form as a real one would, and stores nothing. */
export async function checkSample(data: FormData): Promise<FormResult & { done?: string }> {
  requireShowcase();
  const t = await getT();
  const read = (name: string) => cleanLine(String(data.get(name) ?? ''));
  const errors: Record<string, string> = {};

  if (!read('name')) errors.name = t('validation.required');
  const phone = parsePhone(read('phone'));
  if (!phone.ok) {
    errors.phone = t(
      phone.reason === 'empty' ? 'validation.required' : `validation.phone.${phone.reason}`,
    );
  }
  const amount = parseMoney(read('amount'), 'IRR');
  if (!amount.ok) {
    errors.amount = t(
      amount.reason === 'empty' ? 'validation.required' : `validation.money.${amount.reason}`,
    );
  }
  if (!read('city')) errors.city = t('validation.required');

  if (!phone.ok || !amount.ok || Object.keys(errors).length > 0) return { errors };
  return {
    done: t('showcase.fields.done', {
      phone: formatPhone(phone.e164, t.locale),
      amount: formatMoney(amount.money, t),
    }),
  };
}

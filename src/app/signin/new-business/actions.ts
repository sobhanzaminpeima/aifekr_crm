'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { accounts } from '@/lib/accounts';
import { HOME } from '@/lib/accounts/redirect';
import { requireSignedIn } from '@/lib/accounts/server';
import { isIndustry } from '@/lib/business/industries';
import { cleanName } from '@/lib/business/name';
import { createOwnBusiness, MAX_OWN } from '@/lib/business/own';
import { database } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';

const text = z.string().max(1000);
const form = z.strictObject({
  name: text,
  // Without a choice the browser does not send it.
  region: text.default(''),
  industry: text,
  branch: text,
});
const regions = z.enum(['iran', 'international']);

const isName = (typed: string) => {
  try {
    return Boolean(cleanName(typed));
  } catch {
    return false;
  }
};

/** Makes the business and leads into it. */
export async function makeBusiness(data: FormData): Promise<FormResult> {
  const person = await requireSignedIn();
  const t = await getT();
  const { name, industry, branch, ...typed } = readForm(form, data);
  const region = regions.safeParse(typed.region);
  // All at once, so that nobody has to send the form four times.
  const errors: Record<string, string> = {};
  if (!isName(name)) errors.name = t('business.problems.name');
  if (!region.success) errors.region = t('business.problems.region');
  if (!isIndustry(industry)) errors.industry = t('business.problems.industry');
  if (!isName(branch)) errors.branch = t('business.problems.name');
  if (!region.success || Object.keys(errors).length > 0) return { errors };

  let businessId: string;
  try {
    const made = { userId: person.userId, name, region: region.data, industry, branch };
    ({ businessId } = await createOwnBusiness(database(), made));
  } catch (error) {
    const code = error instanceof AppError ? error.code : undefined;
    if (code === 'business.wait') return { message: t('business.problems.wait') };
    if (code === 'business.too_many') {
      return { message: t('business.problems.too_many', { count: MAX_OWN }) };
    }
    throw error;
  }
  await accounts().enter(person, businessId);
  redirect(HOME);
}

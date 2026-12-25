import type { TenantScope } from '@/lib/db';
import { zoneOfRegion } from '../support-access/work';

export async function zoneFor({ tx, businessId }: TenantScope) {
  const { region } = await tx.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { region: true },
  });
  return zoneOfRegion(region);
}

import { contactById } from '@/lib/crm/contacts';
import { AppError } from '@/lib/errors';
import { notFound } from 'next/navigation';
export async function forCustomer(scope: TenantScope, id: string) {
  try {
    return await contactById(scope, id);
  } catch (e) {
    if (e instanceof AppError && e.code === 'not_found') notFound();
    throw e;
  }
}

import { z } from 'zod';
import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { currencyOf, lines, mayBeLine } from '@/lib/shop/common';
import { begin, look, party, type Party } from './common';

/** The papers of a business. The row comes into being with what most businesses need. */
export async function moneySetting({ tx, businessId }: TenantScope) {
  const read = async () => {
    const row = await tx.moneySetting.findFirst();
    return row && { ...row, currency: currencyOf(row.currency) };
  };
  const found = await read();
  if (found) return found;
  const { region } = await tx.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { region: true },
  });
  await tx.moneySetting.createMany({
    data: [{ businessId, currency: region === 'iran' ? 'IRR' : 'USD' }],
    skipDuplicates: true,
  });
  return (await read())!;
}

/** Who stands as the seller on a paper: what was typed, or else the name of the business. */
export async function sellerOf(scope: TenantScope): Promise<Party> {
  const row = await moneySetting(scope);
  const { name } = await scope.tx.business.findUniqueOrThrow({
    where: { id: scope.businessId },
    select: { name: true },
  });
  return {
    name: row.sellerName || name,
    phone: row.phone,
    nationalId: row.nationalId,
    economicCode: row.economicCode,
    address: row.address,
    postalCode: row.postalCode,
  };
}

export async function readMoneySetting(scope: TenantScope) {
  await look(scope, 'business.edit');
  return moneySetting(scope);
}

const input = z.strictObject({
  version: z.int().positive(),
  seller: party.extend({ name: mayBeLine(200) }),
  footer: lines(500),
  quoteDays: z.int().min(1).max(365),
  dueDays: z.int().min(0).max(365),
  linkDays: z.int().min(1).max(30),
  remindDays: z.int().min(0).max(60),
});
export async function saveMoneySetting(scope: TenantScope, raw: z.input<typeof input>) {
  await begin(scope, 'business.edit');
  const { version, seller, ...days } = input.parse(raw);
  const before = await moneySetting(scope);
  const { name: sellerName, ...rest } = seller;
  const { count } = await scope.tx.moneySetting.updateMany({
    where: { id: before.id, version },
    data: { ...days, ...rest, sellerName, version: { increment: 1 } },
  });
  if (!count) throw new AppError('crm.conflict');
  await writeAudit(scope, {
    action: 'invoice.setting',
    targetType: 'MoneySetting',
    targetId: before.id,
    after: { name: sellerName, quoteDays: days.quoteDays, dueDays: days.dueDays },
  });
}

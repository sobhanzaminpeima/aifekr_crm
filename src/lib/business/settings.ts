import { writeAudit } from '@/lib/audit';
import { authorize } from '@/lib/access';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { isIndustry } from './industries';
import { authorizeAlone } from './lock';
import { cleanName } from './name';

const read = ({ tx, businessId }: TenantScope) =>
  tx.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { name: true, region: true, industry: true },
  });

export async function businessDetails(scope: TenantScope) {
  await authorize(scope, 'business.edit');
  return read(scope);
}

/** Name and kind of work. The region is not here: it never changes. */
export async function changeBusiness(
  scope: TenantScope,
  input: { name: string; industry: string },
): Promise<void> {
  await authorizeAlone(scope, 'business.edit');
  const name = cleanName(input.name);
  const { industry } = input;
  if (!isIndustry(industry)) throw new AppError('business.industry');
  const before = await read(scope);
  if (before.name === name && before.industry === industry) return;
  await scope.tx.business.update({
    where: { id: scope.businessId },
    data: { name, industry },
    select: { id: true },
  });
  await writeAudit(scope, {
    action: 'business.update',
    targetType: 'Business',
    targetId: scope.businessId,
    before: { name: before.name, industry: before.industry },
    after: { name, industry },
  });
}

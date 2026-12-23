import { writeAudit } from '@/lib/audit';
import type { Database, Region } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { cleanLine } from '@/lib/text/normalize';
import { isIndustry } from './industries';

export type NewBusiness = {
  /** Becomes the first owner. */
  userId: string;
  name: string;
  /** Never changes again. */
  region: Region;
  industry: string;
  /** The name of the first branch. */
  branch: string;
};

const MAX_NAME = 100;

/**
 * The only way to make a business: with its first owner, first branch and the default plan, or not at
 * all. The database function behind it is the only one that may add these rows.
 */
export async function createBusiness(
  db: Pick<Database, 'withTenant' | 'newId'>,
  { userId, region, industry, ...names }: NewBusiness,
): Promise<{ businessId: string; branchId: string }> {
  const [name, branch] = [cleanLine(names.name), cleanLine(names.branch)];
  for (const text of [name, branch]) {
    if (!text || text.length > MAX_NAME) throw new AppError('business.name');
  }
  if (!isIndustry(industry)) throw new AppError('business.industry');
  const businessId = await db.newId();
  const actor = { type: 'user', id: userId } as const;
  return db.withTenant({ businessId, actor }, async (scope) => {
    const [made] = await scope.tx.$queryRaw<{ membershipId: string; branchId: string }[]>`
      select "membershipId"::text, "branchId"::text from create_business(
        ${userId}::uuid, ${name}, ${region}::"Region", ${industry}, ${branch})`;
    const { membershipId, branchId } = made!;
    await writeAudit(scope, {
      action: 'business.create',
      targetType: 'Business',
      targetId: businessId,
      after: { name, region, industry, branch, branchId, membershipId },
    });
    return { businessId, branchId };
  });
}

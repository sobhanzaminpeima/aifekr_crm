import { writeAudit } from '@/lib/audit';
import type { Database, Region } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { isIndustry } from './industries';
import { cleanName } from './name';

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

/** The names as they are saved. Throws "business.name", "business.branch" or "business.industry". */
export function checkBusiness({ name, branch, industry }: Omit<NewBusiness, 'userId' | 'region'>) {
  const names = { name: cleanName(name), branch: cleanName(branch, 'business.branch') };
  if (!isIndustry(industry)) throw new AppError('business.industry');
  return names;
}

/**
 * The only way to make a business: with its first owner, first branch and the default plan, or not at
 * all. The database function behind it is the only one that may add these rows.
 */
export async function createBusiness(
  db: Pick<Database, 'withTenant' | 'newId'>,
  input: NewBusiness,
): Promise<{ businessId: string; branchId: string }> {
  const { userId, region, industry } = input;
  const { name, branch } = checkBusiness(input);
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

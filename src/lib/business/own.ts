import type { Database } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { checkBusiness, createBusiness, type NewBusiness } from './create';

/** So many active businesses one person may own and still make another. */
export const MAX_OWN = 5;
/**
 * One new business in this time. It is longer than reserving, connecting and the longest transaction
 * together, so the count of the next request already holds the business of this one.
 */
const SECONDS_BETWEEN = 60;

/**
 * For a person who makes a business for themself. Two requests at once wait for each other at the
 * counter of the person: only one goes on. So a double click makes one business, and nobody passes
 * the limit with many requests. Throws "business.wait" or "business.too_many".
 */
export async function createOwnBusiness(
  db: Pick<Database, 'withTenant' | 'withAccounts' | 'newId'>,
  input: NewBusiness,
): Promise<{ businessId: string; branchId: string }> {
  // First, so that a mistake in the form does not cost a minute.
  checkBusiness(input);
  const { userId } = input;
  await db.withAccounts(async ({ tx, readAs }) => {
    const own = await readAs(userId);
    const [row] = await tx.$queryRaw<{ count: number }[]>`
      insert into "RateCount" as r ("key", "count", "expiresAt")
      values (${`new-business:${userId}`}, 1,
        clock_timestamp() + make_interval(secs => ${SECONDS_BETWEEN}::int))
      on conflict ("key") do update set
        "count" = case when r."expiresAt" <= clock_timestamp() then 1 else r."count" + 1 end,
        "expiresAt" = case when r."expiresAt" <= clock_timestamp()
          then clock_timestamp() + make_interval(secs => ${SECONDS_BETWEEN}::int)
          else r."expiresAt" end
      returning "count"`;
    // An error also takes the counting back.
    if (row!.count > 1) throw new AppError('business.wait');
    const count = await own.membership.count({
      where: { userId, role: 'owner', status: 'active' },
    });
    if (count >= MAX_OWN) throw new AppError('business.too_many');
  });
  return createBusiness(db, input);
}

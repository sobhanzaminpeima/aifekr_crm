import type { Database } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { checkBusiness, createBusiness, type NewBusiness } from './create';

/** So many open businesses one person may own. create_business() in the database knows the same number. */
export const MAX_OWN = 5;
/** One new business in this time, against double clicks. The limit itself is in the database. */
const SECONDS_BETWEEN = 60;

/**
 * For a person who makes a business for themself. Two requests at once wait for each other at the
 * counter of the person: only one goes on. Throws "business.wait" or "business.too_many".
 */
export async function createOwnBusiness(
  db: Pick<Database, 'withTenant' | 'withAccounts' | 'newId'>,
  input: NewBusiness,
): Promise<{ businessId: string; branchId: string }> {
  // First, so that a mistake in the form does not cost a minute.
  checkBusiness(input);
  const { userId } = input;
  await db.withAccounts(async ({ tx }) => {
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
  });
  try {
    return await createBusiness(db, input);
  } catch (error) {
    // CRM02 of create_business(). Prisma gives the text of the database in the message.
    if (error instanceof Error && error.message.includes('too_many_businesses:')) {
      throw new AppError('business.too_many');
    }
    throw error;
  }
}

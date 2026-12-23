import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { currentPlan } from './current';

/** What a plan limits. A later module adds its name here and its values in a migration. */
export type LimitName = 'users';

/** How many are allowed now; null means without a limit. Nobody reads the tables besides this. */
export async function limitOf(scope: TenantScope, name: LimitName): Promise<number | null> {
  const { tx, businessId } = scope;
  const own = await tx.subscriptionLimit.findUnique({
    where: { businessId_name: { businessId, name } },
  });
  if (own) return own.value;
  const { planId } = await currentPlan(scope);
  const ofPlan = await tx.planLimit.findUnique({ where: { planId_name: { planId, name } } });
  // A limit that nobody has set allows nothing.
  return ofPlan ? ofPlan.value : 0;
}

/**
 * Call it after adding or reactivating a member, in the same transaction. It locks the business
 * first, so two requests at the same time cannot both take the last place.
 */
export async function requireRoomForMembers(scope: TenantScope): Promise<void> {
  const { tx, businessId } = scope;
  await tx.$queryRaw`
    select 1 as one from "Business" where "id" = ${businessId}::uuid for no key update`;
  const limit = await limitOf(scope, 'users');
  if (limit === null) return;
  const count = await tx.membership.count({ where: { status: 'active' } });
  if (count > limit) throw new AppError('plan.users_full');
}

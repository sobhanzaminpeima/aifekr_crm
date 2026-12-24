import { lockBusiness } from '@/lib/business/lock';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { currentPlan } from './current';

/** What a plan limits. A later module adds its name here and its values in a migration. */
export const LIMITS = ['users'] as const;
export type LimitName = (typeof LIMITS)[number];
export const isLimitName = (name: string): name is LimitName =>
  (LIMITS as readonly string[]).includes(name);
/** More than any business needs. Whoever wants more takes "without a limit". */
export const MAX_LIMIT = 1_000_000;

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
  await lockBusiness(scope);
  const limit = await limitOf(scope, 'users');
  if (limit === null) return;
  const count = await scope.tx.membership.count({ where: { status: 'active' } });
  if (count > limit) throw new AppError('plan.users_full');
}

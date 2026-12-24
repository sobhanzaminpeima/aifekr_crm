import { authorize, type Action } from '@/lib/access';
import type { TenantScope } from '@/lib/db';

/**
 * Lets the changes of one business happen one after the other, until the transaction ends. For a rule
 * that counts rows: lock first, then count, so two requests at once cannot both pass.
 */
export async function lockBusiness({ tx, businessId }: TenantScope): Promise<void> {
  await tx.$queryRaw`
    select 1 as one from "Business" where "id" = ${businessId}::uuid for no key update`;
}

/** The start of a change: only with the right, one after the other, and the right as it is after the wait. */
export async function authorizeAlone(scope: TenantScope, action: Action): Promise<void> {
  await authorize(scope, action);
  await lockBusiness(scope);
  await authorize(scope, action);
}

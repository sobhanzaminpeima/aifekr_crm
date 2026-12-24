import type { TenantScope } from '@/lib/db';

/**
 * The plan that counts for this business now. After the end of the subscription or of a trial it is
 * the default plan. An unpaid one (past_due) still counts, until the platform ends it.
 */
export async function currentPlan({ tx, businessId }: TenantScope) {
  const [row] = await tx.$queryRaw<{ planId: string; code: string }[]>`
    select p."id"::text as "planId", p."code"
    from "Plan" p
    left join "Subscription" s on s."planId" = p."id" and s."businessId" = ${businessId}::uuid
      and s."status" <> 'ended' and (s."status" <> 'trial' or s."endsAt" > now())
    where s."id" is not null or p."isDefault"
    order by s."id" is null
    limit 1`;
  if (!row) throw new Error('There is no default plan.');
  return row;
}

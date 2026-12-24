import { MODULES, type ModuleName } from '@/lib/business/modules';
import type { Platform, SupportVisit } from '@/lib/db';
import { authorizePlatform } from '@/lib/platform/authorize';
import type { StaffSession } from '@/lib/platform/session';
import { currentPlan } from '@/lib/plans/current';
import type { Visit } from '@/lib/support/visits';

type Visitor = Pick<StaffSession, 'staffId' | 'sessionId'>;

/**
 * Every look into a business goes through here: first the role, then withSupport(), which writes the
 * line for the owner. The database is asked once more at the end, so nothing is shown when the owner
 * closed the access while we were reading. null: not open, over, or of somebody else.
 */
async function visit<T>(
  platform: Platform,
  { staffId, sessionId }: Visitor,
  accessId: string,
  what: Visit,
  look: (visit: SupportVisit) => Promise<T>,
) {
  await platform.withPlatform({ type: 'support', id: staffId }, (scope) =>
    authorizePlatform(scope, 'support.enter'),
  );
  return platform.withSupport({ staffId, sessionId, accessId, what }, async (visited) => {
    const found = await look(visited);
    const [row] = await visited.scope.tx.$queryRaw<{ open: boolean }[]>`
      select support_open(false) as open`;
    if (!row!.open) return null;
    const { businessName, access } = visited;
    return { businessName, access, found };
  });
}

/**
 * What support sees of a business today: account and usage, as the platform keeps it. Every question
 * names the business, because crm_platform sees these rows of all businesses.
 */
export const visitBusiness = (platform: Platform, visitor: Visitor, accessId: string) =>
  visit(platform, visitor, accessId, 'overview', async ({ scope }) => {
    const { tx, businessId } = scope;
    const business = await tx.business.findUniqueOrThrow({
      where: { id: businessId },
      select: { region: true, industry: true, createdAt: true },
    });
    const [counted] = await tx.$queryRaw<{ members: number; branches: number }[]>`
      select "members", "branches"
      from platform_businesses(${businessId}, null::"BusinessStatus", null::uuid, null::uuid, 1)
      where "id" = ${businessId}::uuid`;
    const subscription = await tx.subscription.findUnique({
      where: { businessId },
      select: { planId: true, status: true, endsAt: true },
    });
    const { planId } = await currentPlan(scope);
    const plan = await tx.plan.findUniqueOrThrow({
      where: { id: planId },
      select: { nameFa: true, nameEn: true, modules: { select: { module: true } } },
    });
    const switches = await tx.moduleSwitch.findMany({
      where: { businessId },
      select: { module: true, isOn: true },
    });
    const inPlan = new Set(plan.modules.map(({ module }) => module));
    const chosen = new Map(switches.map(({ module, isOn }) => [module, isOn]));
    const names = (Object.keys(MODULES) as ModuleName[]).filter((name) => inPlan.has(name));
    return {
      ...business,
      members: counted?.members ?? 0,
      branches: counted?.branches ?? 0,
      plan: { nameFa: plan.nameFa, nameEn: plan.nameEn },
      // An ended subscription says nothing about the plan that counts now.
      endsAt: subscription?.planId === planId ? subscription.endsAt : null,
      isUnpaid: subscription?.status === 'past_due',
      modules: names.map((name) => ({ name, isOn: chosen.get(name) ?? MODULES[name].startsOn })),
    };
  });
export type BusinessVisit = NonNullable<Awaited<ReturnType<typeof visitBusiness>>>;

import type { TenantScope } from '@/lib/db';
import { providerOf } from '@/lib/resellers/provider';

const DAY = 86_400_000;

/** Features with a tip. The goal is reached when the business uses it. */
export const FEATURES = ['automation', 'knowledge', 'target'] as const;
export type Feature = (typeof FEATURES)[number];
export async function usesFeature({ tx }: TenantScope, feature: Feature): Promise<boolean> {
  const where = { deletedAt: null };
  switch (feature) {
    case 'automation':
      return (await tx.automation.count({ where: { ...where, status: 'on' } })) > 0;
    case 'knowledge':
      return (await tx.knowledgeEntry.count({ where })) > 0;
    case 'target':
      return (await tx.salesTarget.count({ where })) > 0;
  }
}

/** Days with a change by a person, and how many changes, in a span of time. */
export async function activity({ tx, businessId }: TenantScope, from: Date, until: Date) {
  const [row] = await tx.$queryRaw<{ days: number; people: number; changes: number }[]>`
    select count(distinct ("createdAt" at time zone 'UTC')::date)::int as days,
      count(distinct "actorId")::int as people, count(*)::int as changes
    from "AuditLog" where "businessId" = ${businessId}::uuid and "actorType" = 'user'
      and "createdAt" >= ${from} and "createdAt" < ${until}`;
  return row!;
}

/** The first real result: a person has answered a customer, or has said yes to an agent. */
export async function hasStarted({ tx }: TenantScope): Promise<boolean> {
  const replied = await tx.inboxMessage.findFirst({
    where: { direction: 'out', status: 'sent', dedupe: { not: 'away' }, deletedAt: null },
    select: { id: true },
  });
  if (replied) return true;
  const approved = await tx.auditLog.findFirst({
    where: { action: 'agent.transition', after: { path: ['state'], equals: 'approved' } },
    select: { id: true },
  });
  return approved !== null;
}

/** Conversations with the side that serves this business now, in which we owe an answer. */
export async function openTalks(s: TenantScope, before: Date): Promise<number> {
  const provider = await providerOf(s);
  return s.tx.partnerThread.count({
    where: {
      resellerId: provider?.resellerId ?? null,
      status: 'open',
      lastSide: 'them',
      lastAt: { lt: before },
    },
  });
}

/** The business has written to its provider after this moment. */
export const wroteAfter = async ({ tx }: TenantScope, at: Date): Promise<boolean> =>
  (await tx.partnerMessage.count({ where: { side: 'them', createdAt: { gt: at } } })) > 0;

export const daysBefore = (at: Date, days: number) => new Date(at.getTime() - days * DAY);

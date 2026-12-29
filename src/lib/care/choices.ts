import { z } from 'zod';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { startReading, startWork } from '@/lib/staff/work';
import { OPTIONAL } from './journeys';

// What an owner wants to hear from the side that serves the business, and what came lately.

const SHOWN = 20;
function personOf({ actor }: TenantScope): string {
  if (actor.type !== 'user') throw new AppError('access.denied');
  return actor.id;
}

export async function readChoices(s: TenantScope) {
  await startReading(s, 'subscription.view');
  const userId = personOf(s);
  const choice = await s.tx.careChoice.findUnique({
    where: { businessId_userId: { businessId: s.businessId, userId } },
  });
  const sent = await s.tx.careTouch.findMany({
    where: { state: 'sent' },
    select: { id: true, journey: true, data: true, text: true, sentAt: true, reason: true },
    orderBy: { sentAt: 'desc' },
    take: SHOWN,
  });
  return {
    choice: {
      off: choice?.off ?? [],
      marketing: !!choice?.marketingAt,
      quietFrom: choice?.quietFrom ?? 21,
      quietTo: choice?.quietTo ?? 9,
    },
    sent,
  };
}

const hour = z.coerce.number().int().min(0).max(23);
const input = z.strictObject({
  off: z.array(z.enum(OPTIONAL as [string, ...string[]])),
  marketing: z.boolean(),
  quietFrom: hour,
  quietTo: hour,
});
export async function saveChoices(s: TenantScope, raw: z.input<typeof input>): Promise<void> {
  await startWork(s, 'subscription.view');
  const userId = personOf(s);
  const { marketing, ...choice } = input.parse(raw);
  const where = { businessId_userId: { businessId: s.businessId, userId } };
  const old = await s.tx.careChoice.findUnique({ where });
  // The first yes keeps its time, because it is the proof of the consent.
  const marketingAt = marketing ? (old?.marketingAt ?? (await databaseNow(s.tx))) : null;
  await s.tx.careChoice.upsert({
    where,
    create: { businessId: s.businessId, userId, ...choice, marketingAt },
    update: { ...choice, marketingAt },
  });
  await writeAudit(s, {
    action: 'care.choice',
    targetType: 'Membership',
    targetId: userId,
    after: { ...choice, marketing },
  });
}

/** A tip that does not help. After the second time the same one never comes again. */
export async function dismissTip(s: TenantScope, id: string): Promise<void> {
  await startWork(s, 'subscription.view');
  const { count } = await s.tx.careTouch.updateMany({
    where: { id, state: 'sent', journey: 'unused_feature' },
    data: { reason: 'dismissed' },
  });
  if (count === 0) throw new AppError('not_found');
}

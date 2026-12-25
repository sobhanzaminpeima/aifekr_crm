import { startReading, startWork } from '@/lib/staff/work';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { writeAudit } from '@/lib/audit';
import { z } from 'zod';
import { cleanText } from '@/lib/text/normalize';

export async function week(s: TenantScope) {
  const { access } = await startReading(s, 'agent.view');
  if (access.role !== 'owner') throw new AppError('access.denied');
  const { tx, businessId } = s;
  const until = await databaseNow(tx);
  const from = new Date(until.getTime() - 7 * 86400000);
  const createdAt = { gte: from, lt: until };
  const deals = await tx.deal.count({ where: { createdAt, deletedAt: null } });
  const approved = await tx.auditLog.count({
    where: {
      createdAt,
      action: 'agent.transition',
      after: { path: ['state'], equals: 'approved' },
    },
  });
  const automated = await tx.agentCredit.groupBy({
    by: ['issue'],
    where: { createdAt, deletedAt: null },
    _sum: { units: true },
  });
  const resolutions = automated.filter((r) => (r._sum.units ?? 0) > 0).length;
  const channels = await tx.channelConnection.count({ where: { enabled: true, deletedAt: null } });
  const corrections = await tx.knowledgeEntry.count({
    where: { createdAt, source: { startsWith: 'correction:' }, deletedAt: null },
  });
  const [response] = await tx.$queryRaw<{ answered: number; seconds: number | null }[]>`
 with events as (
 select "conversationId",position,direction,"createdAt",
 lag(direction) over(partition by "conversationId" order by position) as previous,
 lag("createdAt") over(partition by "conversationId" order by position) as arrived
 from "InboxMessage"
 where "businessId"=${businessId}::uuid and "deletedAt" is null and "createdAt"<${until}
 and (direction='in' or (direction='out' and status='sent' and dedupe<>'away')))
 select count(distinct "conversationId")::int answered,round(avg(extract(epoch from ("createdAt"-arrived))))::int seconds
 from events where previous='in' and direction='out' and "createdAt">=${from}`;
  const last = await tx.auditLog.findFirst({
    where: { action: 'contact.backup' },
    orderBy: { id: 'desc' },
    select: { createdAt: true },
  });
  const result = {
    deals,
    approved,
    resolutions,
    channels,
    corrections,
    answered: response?.answered ?? 0,
    seconds: response?.seconds ?? null,
  };
  const first = await tx.auditLog.findFirst({
    where: { action: 'agent.transition', after: { path: ['state'], equals: 'approved' } },
  });
  const replied = await tx.inboxMessage.findFirst({
    where: { direction: 'out', status: 'sent', dedupe: { not: 'away' }, deletedAt: null },
    select: { id: true },
  });
  return { result, from, until, last: last?.createdAt ?? null, activated: !!first || !!replied };
}
export async function feedback(s: TenantScope, body: string) {
  const { access } = await startWork(s, 'agent.view');
  if (access.role !== 'owner') throw new AppError('access.denied');
  const note = z.string().max(1500).transform(cleanText).pipe(z.string().min(1)).parse(body);
  const name = 'pilot.feedback';
  const settings = { note };
  const row = await s.tx.agentPolicy.upsert({
    where: { businessId_name: { businessId: s.businessId, name } },
    create: { name, businessId: s.businessId, settings },
    update: { settings, version: { increment: 1 } },
  });
  await writeAudit(s, {
    action: 'agent.feedback',
    targetType: 'AgentPolicy',
    targetId: row.id,
    after: { version: row.version },
  });
}

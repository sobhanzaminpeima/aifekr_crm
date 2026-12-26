import { startReading, startWork } from '@/lib/staff/work';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { writeAudit } from '@/lib/audit';
import { z } from 'zod';
import { cleanText } from '@/lib/text/normalize';

export type WeekNumbers = {
  /** Conversations in which somebody answered a customer. */
  answered: number;
  /** Conversations with a message of these days that nobody has answered until the end of them. */
  unanswered: number;
  /** From the first message without an answer to the answer. null: there was none. */
  seconds: number | null;
  approved: number;
  resolutions: number;
  deals: number;
  channels: number;
  corrections: number;
};

/** The numbers of any span of time, only from the rows of this business. For the page and the worker. */
export async function numbersOf(s: TenantScope, from: Date, until: Date) {
  const { tx, businessId } = s;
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
  // `turn` numbers the answers of a conversation, so all messages of the customer before one answer
  // share its number with it. Only conversations with something new in these days are read.
  const [response] = await tx.$queryRaw<
    { answered: number; unanswered: number; seconds: number | null }[]
  >`
    with events as (
      select m."conversationId", m."direction", m."createdAt",
        count(*) filter (where m."direction" = 'out') over (
          partition by m."conversationId" order by m."position"
          rows between unbounded preceding and 1 preceding) as turn
      from "InboxMessage" m
      where m."businessId" = ${businessId}::uuid and m."deletedAt" is null
        and m."createdAt" < ${until}
        and (m."direction" = 'in'
          or (m."direction" = 'out' and m."status" = 'sent' and m."dedupe" <> 'away'))
        and m."conversationId" in (
          select n."conversationId" from "InboxMessage" n
          where n."businessId" = ${businessId}::uuid
            and n."createdAt" >= ${from} and n."createdAt" < ${until})
    ), turns as (
      select "conversationId", turn,
        min("createdAt") filter (where "direction" = 'in') as asked,
        max("createdAt") filter (where "direction" = 'in') as last_asked,
        min("createdAt") filter (where "direction" = 'out') as told
      from events group by "conversationId", turn
    )
    select
      (count(distinct "conversationId") filter (where asked is not null and told >= ${from}))::int
        as answered,
      (count(distinct "conversationId") filter (where told is null and last_asked >= ${from}))::int
        as unanswered,
      (round(avg(extract(epoch from (told - asked)))
        filter (where asked is not null and told >= ${from})))::int as seconds
    from turns`;
  const numbers: WeekNumbers = {
    deals,
    approved,
    resolutions,
    channels,
    corrections,
    answered: response?.answered ?? 0,
    unanswered: response?.unanswered ?? 0,
    seconds: response?.seconds ?? null,
  };
  const first = await tx.auditLog.findFirst({
    where: { action: 'agent.transition', after: { path: ['state'], equals: 'approved' } },
    select: { id: true },
  });
  const replied = await tx.inboxMessage.findFirst({
    where: { direction: 'out', status: 'sent', dedupe: { not: 'away' }, deletedAt: null },
    select: { id: true },
  });
  return { numbers, activated: !!first || !!replied };
}

export async function week(s: TenantScope) {
  const { access } = await startReading(s, 'agent.view');
  if (access.role !== 'owner') throw new AppError('access.denied');
  // Some rows carry the clock of this server and others the one of the database. Both count as past.
  const until = new Date(Math.max((await databaseNow(s.tx)).getTime(), Date.now()) + 1);
  const from = new Date(until.getTime() - 7 * 86400000);
  const { numbers: result, activated } = await numbersOf(s, from, until);
  return { result, from, until, activated };
}

/** The report of the week can be turned off by an owner. */
export async function setWeekly(s: TenantScope, isOn: boolean) {
  const { access } = await startWork(s, 'agent.view');
  if (access.role !== 'owner') throw new AppError('access.denied');
  const name = 'pilot.weekly';
  const row = await s.tx.agentPolicy.upsert({
    where: { businessId_name: { businessId: s.businessId, name } },
    create: { name, businessId: s.businessId, settings: {}, stopped: !isOn },
    update: { stopped: !isOn, version: { increment: 1 } },
  });
  await writeAudit(s, {
    action: 'agent.weekly',
    targetType: 'AgentPolicy',
    targetId: row.id,
    after: { on: isOn },
  });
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

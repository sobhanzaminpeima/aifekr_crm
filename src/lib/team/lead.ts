import { z } from 'zod';
import { databaseNow, type TenantScope } from '@/lib/db';
import { limitTo } from '@/lib/access/records';
import { authorize, accessOf } from '@/lib/access';
import { overview } from '@/lib/crm/today';
import { requests, controls } from '@/lib/agents/actions';
import { startReading } from '@/lib/staff/work';
import { searchText } from '@/lib/text/normalize';
import { AppError } from '@/lib/errors';
import { weekOf, wallClock, startOfDay, instantOf, addDays } from '@/lib/time';
import { raiseAlert } from '@/lib/alerts';
import { enqueue } from '@/lib/outbox';
import { lockBusiness } from '@/lib/business/lock';
import words from './intents.json' with { type: 'json' };

export const topics = z.enum(['waiting', 'work', 'sales', 'queue', 'unknown']);
export function classify(text: string) {
  const term = searchText(text.slice(0, 250));
  return (
    topics.options.find(
      (k) => k !== 'unknown' && words[k].some((w) => term.includes(searchText(w))),
    ) ?? 'unknown'
  );
}
export async function briefing(s: TenantScope) {
  const { access } = await startReading(s, 'agent.view');
  if (access.role !== 'owner') throw new AppError('access.denied');
  if ((await controls(s, 'lead')).stopped) return null;
  const { tx, businessId } = s;
  const { region } = await tx.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { region: true },
  });
  const zone = region === 'iran' ? 'Asia/Tehran' : 'UTC';
  const now = await databaseNow(tx);
  const { day } = wallClock(now, zone);
  const from = startOfDay(weekOf(day, region === 'iran' ? 0 : 2).from, zone);
  const threads = await tx.conversation.findMany({
    where: {
      ...limitTo(await authorize(s, 'conversation.view')),
      deletedAt: null,
      lastInbound: { gte: from, lte: now },
    },
    orderBy: { lastInbound: 'desc' },
    take: 100,
    select: {
      id: true,
      name: true,
      messages: {
        where: {
          deletedAt: null,
          OR: [{ direction: 'in' }, { direction: 'out', status: 'sent', dedupe: { not: 'away' } }],
        },
        orderBy: { position: 'desc' },
        take: 1,
        select: { direction: true },
      },
    },
  });
  const waiting = threads
    .filter((r) => r.messages[0]?.direction === 'in')
    .map(({ id, name }) => ({ id, name }));
  const queue = (await requests(s)).filter(
    (r) => r.state === 'pending' && r.expiresAt > now,
  ).length;
  return { ...(await overview(s, zone)), queue, waiting, zone };
}
export const REPORT = 'team.morning';
export const reportInput = z.strictObject({ userId: z.uuid(), hour: z.int().min(0).max(23) });
export async function schedule(s: TenantScope, hour: number) {
  const { region } = await s.tx.business.findUniqueOrThrow({
    where: { id: s.businessId },
    select: { region: true },
  });
  const zone = region === 'iran' ? 'Asia/Tehran' : 'UTC',
    now = await databaseNow(s.tx);
  const { day } = wallClock(now, zone),
    time = String(hour).padStart(2, '0') + ':00';
  const today = instantOf(day, time, zone);
  const due = today > now ? today : instantOf(addDays(day, 1), time, zone);
  await enqueue(
    s,
    {
      topic: REPORT,
      payload: { userId: s.actor.id, hour },
      idempotencyKey: s.actor.id + ':' + due.toISOString(),
    },
    due,
  );
}
export async function morning(scope: TenantScope, raw: unknown) {
  const { userId, hour } = reportInput.parse(raw);
  const s = { ...scope, actor: { type: 'user' as const, id: userId } };
  await lockBusiness(s);
  if ((await accessOf(s))?.role !== 'owner') return;
  const report = await briefing(s);
  await schedule(s, hour);
  if (!report) return;
  const { tx, businessId } = s;
  const eventKey = 'morning:' + userId + ':' + report.day;
  if (await tx.agentRun.count({ where: { eventKey } })) return;
  const data = {
    due: String(report.due ?? 0),
    open: String(report.open ?? 0),
    waiting: String(report.waiting.length),
    queue: String(report.queue),
  };
  await tx.agentRun.create({
    data: {
      businessId,
      userId,
      eventKey,
      agent: 'lead',
      model: 'rules-v1',
      outcome: 'reported',
      steps: ['tasks', 'sales', 'inbox', 'queue'],
    },
  });
  await raiseAlert(s, userId, 'morning', data);
}

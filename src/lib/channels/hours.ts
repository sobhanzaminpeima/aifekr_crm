import { z } from 'zod';
import { accessOf, grantOf } from '@/lib/access';
import { covers, onlyAllowed } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import { raiseAlert } from '@/lib/alerts';
import type { TenantScope } from '@/lib/db';
import { startWork } from '@/lib/staff/work';
import { AppError } from '@/lib/errors';
import { wallClock, weekdayOf } from '@/lib/time';
import { listHolidays } from '@/lib/holidays';
import { cleanText } from '@/lib/text/normalize';
import { toLatinDigits } from '@/lib/text/digits';
import { refusal } from '.';

const hour = z
  .string()
  .transform(toLatinDigits)
  .pipe(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/));
const phrase = z.string().max(1024).transform(cleanText).pipe(z.string().min(1));
export const hours = z
  .strictObject({
    days: z.array(z.int().min(0).max(6)).max(7),
    opens: hour,
    closes: hour,
    away: phrase,
    replies: z.array(phrase).max(20),
  })
  .refine((d) => d.opens < d.closes);
export async function setHours(
  s: TenantScope,
  branchId: string,
  version: number,
  raw: z.input<typeof hours>,
) {
  await startWork(s, 'channel.connect');
  const value = hours.parse(raw);
  const { count } = await s.tx.branch.updateMany({
    where: { id: z.uuid().parse(branchId), deletedAt: null, inboxVersion: version },
    data: { inboxHours: value, inboxVersion: { increment: 1 } },
  });
  if (!count) throw new AppError('crm.conflict');
  await writeAudit(s, {
    action: 'inbox.hours',
    targetType: 'Branch',
    targetId: branchId,
    before: { version },
    after: { version: version + 1 },
  });
}
export function openAt(
  schedule: z.output<typeof hours>,
  now: Date,
  zone: string,
  holiday: boolean,
) {
  const { day, time } = wallClock(now, zone);
  return (
    !holiday &&
    schedule.days.includes(weekdayOf(day)) &&
    time >= schedule.opens &&
    time < schedule.closes
  );
}
type Thread = {
  id: string;
  ownerId: string;
  branchId: string;
  nextPosition: number;
  optedOut: boolean;
  humanOnly: boolean;
  awaySent: boolean;
};
export async function notifyAndRespond(
  s: TenantScope,
  thread: Thread,
  medium: string,
  now: Date,
  stop: boolean,
) {
  const { tx, businessId } = s;
  const access = await accessOf({ ...s, actor: { type: 'user', id: thread.ownerId } });
  const grant = grantOf(access, 'conversation.view');
  const business = await tx.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { region: true, name: true },
  });
  if (grant && covers(grant, thread))
    await raiseAlert(s, thread.ownerId, 'inbox_received', { business: business.name });
  if (
    thread.awaySent ||
    stop ||
    refusal(
      { automation: true, formats: ['text'], replyWindowMs: null },
      {
        actor: 'automation',
        purpose: 'inquiry',
        consent: 'unknown',
        optedOut: thread.optedOut,
        humanOnly: thread.humanOnly,
        lastInbound: now,
      },
      'text',
      now,
    )
  )
    return false;
  const branch = await tx.branch.findFirst({
    where: { id: thread.branchId, deletedAt: null },
    select: { inboxHours: true },
  });
  if (!branch?.inboxHours) return false;
  const schedule = hours.parse(branch.inboxHours);
  const zone = business.region === 'iran' ? 'Asia/Tehran' : 'UTC';
  const { day } = wallClock(now, zone);
  if (openAt(schedule, now, zone, (await listHolidays(s, { from: day, to: day }, 'fa')).length > 0))
    return false;
  await tx.inboxMessage.create({
    data: {
      businessId,
      conversationId: thread.id,
      position: thread.nextPosition + 1,
      direction: 'out',
      dedupe: 'away',
      status: medium === 'web' ? 'sent' : 'queued',
      nextAttemptAt: now,
      content: { type: 'text', body: schedule.away },
    },
  });
  await writeAudit(s, {
    action: 'inbox.away',
    targetType: 'Conversation',
    targetId: thread.id,
    after: { medium },
  });
  return true;
}

export async function changeThread(
  s: TenantScope,
  id: string,
  version: number,
  raw: { ownerId: string; state: string; humanOnly: boolean },
) {
  const { grant } = await startWork(s, 'conversation.reply');
  const data = z
    .strictObject({
      ownerId: z.uuid(),
      state: z.enum(['open', 'pending', 'closed']),
      humanOnly: z.boolean(),
    })
    .parse(raw);
  const current = onlyAllowed(
    grant,
    await s.tx.conversation.findFirst({ where: { id: z.uuid().parse(id), deletedAt: null } }),
  );
  if (current.version !== version) throw new AppError('crm.conflict');
  if (data.ownerId !== current.ownerId) {
    const recipient = grantOf(
      await accessOf({ ...s, actor: { type: 'user', id: data.ownerId } }),
      'conversation.view',
    );
    if (
      grant.owner !== null ||
      !recipient ||
      !covers(recipient, { branchId: current.branchId, ownerId: data.ownerId })
    )
      throw new AppError('access.denied');
  }
  await s.tx.conversation.update({ where: { id }, data: { ...data, version: { increment: 1 } } });
  await writeAudit(s, {
    action: 'inbox.change',
    targetType: 'Conversation',
    targetId: id,
    before: { version },
    after: data,
  });
}

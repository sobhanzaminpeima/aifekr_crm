import { allows, authorize } from '@/lib/access';
import { limitTo } from '@/lib/access/records';
import { searchText } from '@/lib/text/normalize';
import { hours } from './hours';
import { z } from 'zod';
import { databaseNow, type TenantScope } from '@/lib/db';
import { writeAudit } from '@/lib/audit';
import { lockBusiness } from '@/lib/business/lock';
import { startReading, startWork } from '@/lib/staff/work';
import { onlyAllowed } from '@/lib/access/records';
import { AppError } from '@/lib/errors';
import { cleanText } from '@/lib/text/normalize';
import { refund } from '@/lib/agents/charge';
import { FOLLOW_KEY, refusesUnasked, slipOf } from './follow';
import { SHOP_KEY } from '@/lib/shop/say';
import { content as anyContent, refusal, type Adapter, type Delivery, type Policy } from '.';

const text = z.string().max(4096).transform(cleanText).pipe(z.string().min(1));
const input = z.strictObject({
  conversationId: z.uuid(),
  nonce: z.uuid(),
  body: text,
  note: z.boolean().default(false),
});
export async function readThread(s: TenantScope, id: string) {
  const { grant, access } = await startReading(s, 'conversation.view');
  const thread = onlyAllowed(
    grant,
    await s.tx.conversation.findFirst({ where: { id: z.uuid().parse(id), deletedAt: null } }),
  );
  const people = allows(access, 'customer.view')
    ? await s.tx.contact.findMany({
        where: {
          ...limitTo(await authorize(s, 'customer.view')),
          deletedAt: null,
          mergedIntoId: null,
          ...(thread.contactId
            ? {
                OR: [
                  { id: thread.contactId },
                  { mergedContacts: { some: { id: thread.contactId } } },
                ],
              }
            : { branchId: thread.branchId, searchName: searchText(thread.name) }),
        },
        take: 5,
        select: { id: true, name: true },
      })
    : [];
  const branch = await s.tx.branch.findFirst({
    where: { id: thread.branchId, deletedAt: null },
    select: { inboxHours: true },
  });
  const replies = branch?.inboxHours ? hours.parse(branch.inboxHours).replies : [];
  const messages = await s.tx.inboxMessage.findMany({
    where: { conversationId: id, deletedAt: null },
    orderBy: { position: 'desc' },
    take: 100,
    select: {
      id: true,
      position: true,
      dedupe: true,
      direction: true,
      content: true,
      status: true,
      createdAt: true,
    },
  });
  return {
    id,
    ownerId: thread.ownerId,
    branchId: thread.branchId,
    contactId: thread.contactId ? (people[0]?.id ?? null) : null,
    people,
    replies,
    name: thread.name,
    version: thread.version,
    state: thread.state,
    humanOnly: thread.humanOnly,
    optedOut: thread.optedOut,
    messages: messages.reverse().map(({ dedupe, ...m }) => ({ ...m, away: dedupe === 'away' })),
  };
}
export async function reply(
  s: TenantScope,
  raw: z.input<typeof input>,
  /** Nobody asked for this one: the rules of an automation hold, and it may wait until `at`. */
  { isUnasked = false, at = null }: { isUnasked?: boolean; at?: Date | null } = {},
) {
  const { grant } = await startWork(s, 'conversation.reply');
  const { conversationId, nonce, body, note } = input.parse(raw);
  const { tx, businessId } = s;
  const thread = onlyAllowed(
    grant,
    await tx.conversation.findFirst({
      where: { id: conversationId, deletedAt: null },
      include: { connection: { select: { medium: true, enabled: true, deletedAt: true } } },
    }),
  );
  const dedupe = isUnasked
    ? FOLLOW_KEY + nonce
    : (note ? 'note:' : 'reply:') + s.actor.id + ':' + nonce;
  const previous = await tx.inboxMessage.findFirst({ where: { conversationId, dedupe } });
  if (previous) return previous.id;
  if (!note && (thread.optedOut || !thread.connection.enabled || thread.connection.deletedAt))
    throw new AppError('access.denied');
  const status = note ? 'internal' : thread.connection.medium === 'web' ? 'sent' : 'queued';
  const { id } = await tx.inboxMessage.create({
    data: {
      businessId,
      conversationId,
      position: thread.nextPosition,
      direction: note ? 'note' : 'out',
      dedupe,
      content: { type: 'text', body },
      status,
      // By the clock of the database, which also decides whether it is due.
      nextAttemptAt: at ?? (await databaseNow(tx)),
    },
    select: { id: true },
  });
  await tx.conversation.update({
    where: { id: conversationId },
    data: { nextPosition: { increment: 1 }, version: { increment: 1 } },
  });
  await writeAudit(s, {
    action: 'inbox.reply',
    targetType: 'InboxMessage',
    targetId: id,
    after: { conversationId, status },
  });
  return id;
}
function worker(s: TenantScope, id: string) {
  if (s.actor.type !== 'system' || s.actor.id !== id) throw new AppError('access.denied');
}
/** Longer than any provider may take. */
const LEASE_MS = 5 * 60_000;
export async function claim(s: TenantScope, conversationId: string, adapter: Adapter) {
  worker(s, conversationId);
  await lockBusiness(s);
  const { tx } = s;
  const thread = await tx.conversation.findFirst({
    where: { id: conversationId, deletedAt: null, connection: { enabled: true, deletedAt: null } },
  });
  if (!thread) return null;
  const now = await databaseNow(tx);
  const item = await tx.inboxMessage.findFirst({
    where: {
      conversationId,
      direction: 'out',
      deletedAt: null,
      status: { notIn: ['sent', 'cancelled'] },
      // One that waits for the morning keeps no answer back.
      NOT: {
        status: 'queued',
        dedupe: { startsWith: FOLLOW_KEY },
        nextAttemptAt: { gt: now },
      },
    },
    orderBy: { position: 'asc' },
  });
  // Its worker died. Nobody knows whether the message arrived, so a person decides: resend().
  if (item?.status === 'sending' && item.updatedAt.getTime() < now.getTime() - LEASE_MS) {
    await tx.inboxMessage.update({
      where: { id: item.id },
      data: { status: 'unknown', version: { increment: 1 } },
    });
    await writeAudit(s, {
      action: 'inbox.delivery',
      targetType: 'InboxMessage',
      targetId: item.id,
      before: { status: 'sending' },
      after: { status: 'unknown' },
    });
    return null;
  }
  if (!item || item.status !== 'queued' || item.nextAttemptAt > now) return null;
  const slip = slipOf(item.dedupe);
  // They have written meanwhile, so an answer is due and not a reminder.
  const isLate =
    slip !== null && thread.lastInbound !== null && thread.lastInbound > item.createdAt;
  const policy: Policy = {
    actor:
      item.dedupe === 'away' || item.dedupe.startsWith(SHOP_KEY) || slip ? 'automation' : 'staff',
    purpose: 'inquiry',
    consent: 'unknown',
    // Whoever said no in another chat said it for this one too.
    optedOut: thread.optedOut || (slip !== null && (await refusesUnasked(s, conversationId))),
    humanOnly: thread.humanOnly,
    lastInbound: thread.lastInbound,
  };
  const read = anyContent.safeParse(item.content);
  // What nobody can read is never sent, and must not keep back everything after it.
  const blocked =
    isLate || !read.success || refusal(adapter.capabilities, policy, read.data.type, now);
  const status = blocked ? 'cancelled' : 'sending';
  if (blocked && slip) await refund(s, { agent: 'followup', kind: 'sent', issue: slip });
  const row = await tx.inboxMessage.update({
    where: { id: item.id },
    data: { status, attempts: { increment: 1 }, version: { increment: 1 } },
  });
  await writeAudit(s, {
    action: 'inbox.delivery',
    targetType: 'InboxMessage',
    targetId: item.id,
    before: { status: item.status },
    after: { status },
  });
  return blocked
    ? null
    : {
        message: { id: item.id, recipient: thread.sender, content: read.data },
        policy,
        now,
        version: row.version,
      };
}
export async function settle(
  s: TenantScope,
  conversationId: string,
  id: string,
  version: number,
  result: Delivery,
) {
  worker(s, conversationId);
  await lockBusiness(s);
  const { tx } = s;
  const item = await tx.inboxMessage.findFirst({
    where: { id, conversationId, version, status: 'sending' },
  });
  if (!item) return false;
  const now = await databaseNow(tx);
  const status =
    result.status === 'accepted'
      ? 'sent'
      : result.status === 'retry'
        ? item.attempts < 3
          ? 'queued'
          : 'failed'
        : result.status;
  const slip = slipOf(item.dedupe);
  if (slip && status === 'failed')
    await refund(s, { agent: 'followup', kind: 'sent', issue: slip });
  await tx.inboxMessage.update({
    where: { id },
    data: {
      version: { increment: 1 },
      status,
      ...(result.status === 'accepted' ? { providerId: result.providerId } : {}),
      nextAttemptAt: new Date(now.getTime() + 1000 * 2 ** item.attempts),
    },
  });
  await writeAudit(s, {
    action: 'inbox.delivery',
    targetType: 'InboxMessage',
    targetId: id,
    before: { status: item.status },
    after: { status },
  });
  return true;
}
export async function resend(s: TenantScope, conversationId: string, id: string) {
  const { grant } = await startWork(s, 'conversation.reply');
  const { tx } = s;
  const thread = onlyAllowed(
    grant,
    await tx.conversation.findFirst({ where: { id: conversationId, deletedAt: null } }),
  );
  if (thread.optedOut) throw new AppError('access.denied');
  const { count } = await tx.inboxMessage.updateMany({
    where: { id, conversationId, direction: 'out', status: { in: ['failed', 'unknown'] } },
    data: {
      status: 'queued',
      attempts: 0,
      nextAttemptAt: await databaseNow(tx),
      version: { increment: 1 },
    },
  });
  if (!count) throw new AppError('not_found');
  await writeAudit(s, {
    action: 'inbox.resend',
    targetType: 'InboxMessage',
    targetId: id,
    after: { status: 'queued' },
  });
}

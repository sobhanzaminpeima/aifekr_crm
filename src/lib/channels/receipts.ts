import { accessOf } from '@/lib/access';
import { botCommand } from '@/lib/agents/bot';
import { telegramInbound } from './telegram';
import { notifyAndRespond } from './hours';
import { bindInquiry, inquiryText, readInquiry, statusQuestion } from '@/lib/shop/inquiry';
import { isShopOpen, shopTurn, type Incoming } from '@/lib/shop/bot';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { databaseNow, type TenantScope } from '@/lib/db';
import { lockBusiness } from '@/lib/business/lock';
import { startWork, startReading } from '@/lib/staff/work';
import { limitTo } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import { isForDevelopers } from '@/lib/developer';
import { announce } from '@/lib/events';
import { AppError } from '@/lib/errors';
import { hashToken, newToken } from '@/lib/accounts/token';
import { encrypt, decrypt } from '@/lib/crypto';
import { cleanLine } from '@/lib/text/normalize';
import { adapter, permitsOrigin, optedOutBy, type Webhook } from '.';

const details = z
  .strictObject({
    medium: z.enum(['web', 'telegram', 'sms', 'email']),
    label: z.string().max(90).transform(cleanLine).pipe(z.string().min(1)),
    branchId: z.uuid(),
    origins: z
      .array(
        z
          .string()
          .max(255)
          .refine((v) => permitsOrigin(v, [v])),
      )
      .max(20)
      .default([]),
    token: z.string().trim().min(16).max(512).optional(),
  })
  .refine((d) =>
    d.medium === 'web'
      ? d.origins.length > 0 && !d.token
      : !d.origins.length && (d.medium !== 'telegram' || !!d.token),
  );
export async function connectChannel(s: TenantScope, raw: z.input<typeof details>) {
  await startWork(s, 'channel.connect');
  const { token, ...data } = details.parse(raw);
  if (!(await s.tx.branch.count({ where: { id: data.branchId, deletedAt: null } })))
    throw new AppError('not_found');
  const id = randomUUID(),
    secret = newToken();
  const tokenBox = token ? await encrypt(s, 'channel:' + id, token) : null;
  await s.tx.channelConnection.create({
    data: {
      ...data,
      businessId: s.businessId,
      id,
      ownerId: s.actor.id,
      tokenBox,
      secretHash: hashToken(secret),
    },
    select: { id: true },
  });
  await writeAudit(s, {
    action: 'inbox.connect',
    targetType: 'ChannelConnection',
    targetId: id,
    after: { medium: data.medium },
  });
  return { id, secret };
}
export async function connections(s: TenantScope) {
  await startReading(s, 'channel.connect');
  const rows = await s.tx.channelConnection.findMany({
    where: { deletedAt: null },
    select: { id: true, label: true, medium: true, enabled: true, branchId: true, origins: true },
  });
  const results = [];
  for (const row of rows) {
    const pending = await s.tx.channelReceipt.count({
      where: { connectionId: row.id, processedAt: null, deletedAt: null },
    });
    const failed = await s.tx.inboxMessage.count({
      where: {
        conversation: { connectionId: row.id },
        status: { in: ['failed', 'unknown'] },
        deletedAt: null,
      },
    });
    results.push({ ...row, pending, failed });
  }
  return results;
}
function system(s: TenantScope, id: string) {
  if (s.actor.type !== 'system' || s.actor.id !== id) throw new AppError('access.denied');
}
function reader(row: { medium: string; secretHash: string; origins: string[] }) {
  return adapter({
    decode: row.medium === 'telegram' ? telegramInbound : undefined,
    secretHash: row.secretHash,
    origins: row.medium === 'web' ? row.origins : undefined,
    capabilities: {
      formats: row.medium === 'sms' ? ['text'] : ['text', 'voice', 'photo', 'file', 'buttons'],
      automation: true,
      replyWindowMs: null,
    },
    deliver: async () => ({ status: 'failed' }),
  });
}
/** Proved, but of a kind that nobody here can use, such as a sticker. */
export const IGNORED = 'ignored';
export async function receive(s: TenantScope, id: string, request: Webhook, expected?: string) {
  system(s, id);
  const channel = await s.tx.channelConnection.findFirst({
    where: { id, enabled: true, deletedAt: null, business: { status: 'active' } },
    select: { medium: true, secretHash: true, origins: true },
  });
  if (!channel || (expected && channel.medium !== expected)) return null;
  const codec = reader(channel);
  if (!codec.verifyWebhook(request)) return null;
  const event = codec.parseInbound(request.raw);
  // The sender is right, only we cannot read this kind. A refusal would make the provider repeat it.
  if (!event) return IGNORED;
  return store(s, id, event.eventId, request.raw);
}
/** No account of Telegram has such a number: they end at 52 bits, and new ones are far below. */
export const FIRST_TRIAL_CHAT = 2 ** 52;
/**
 * An update that the page for developers makes instead of Telegram. It goes the same way as a real
 * one, only nobody had to prove that he is Telegram. So it can never speak for a real buyer.
 */
export async function receiveTrial(s: TenantScope, id: string, update: object): Promise<string> {
  system(s, id);
  const event = telegramInbound(update);
  if (!isForDevelopers() || !event || Number(event.sender) < FIRST_TRIAL_CHAT)
    throw new AppError('access.denied');
  const isThere = await s.tx.channelConnection.count({
    where: { id, medium: 'telegram', enabled: true, deletedAt: null },
  });
  if (!isThere) throw new AppError('not_found');
  return store(s, id, event.eventId, Buffer.from(JSON.stringify(update)));
}
async function store(s: TenantScope, id: string, eventId: string, raw: Uint8Array) {
  const { tx, businessId } = s;
  await lockBusiness(s);
  const [key] = await tx.$queryRaw<{ id: string }[]>`select uuidv7()::text as id`;
  const receiptId = key!.id;
  const payload = await encrypt(s, 'receipt:' + receiptId, Buffer.from(raw).toString('base64'));
  const { count } = await tx.channelReceipt.createMany({
    data: [{ id: receiptId, businessId, connectionId: id, eventId, payload }],
    skipDuplicates: true,
  });
  if (!count)
    return (
      await tx.channelReceipt.findFirstOrThrow({
        where: { connectionId: id, eventId },
        select: { id: true },
      })
    ).id;
  await writeAudit(s, {
    action: 'inbox.receive',
    targetType: 'ChannelReceipt',
    targetId: receiptId,
    after: { connectionId: id },
  });
  return receiptId;
}
/** Whoever has the channel, or an owner of the business when that person works here no more. */
async function personOnDuty(s: TenantScope, channel: { ownerId: string }) {
  if (await accessOf({ ...s, actor: { type: 'user', id: channel.ownerId } }))
    return channel.ownerId;
  const boss = await s.tx.membership.findFirst({
    where: { role: 'owner', status: 'active', user: { status: 'active' } },
    orderBy: { id: 'asc' },
    select: { userId: true },
  });
  return boss?.userId ?? channel.ownerId;
}
/** The words that every button of the shop begins with. */
const SHOP_BUTTON = 's:';
/** Something that may be refused. What a refusal had begun is taken back, and the rest goes on. */
async function orTakeBack({ tx }: TenantScope, work: () => Promise<boolean>): Promise<boolean> {
  await tx.$executeRaw`savepoint bot_command`;
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    await tx.$executeRaw`rollback to savepoint bot_command`;
    return false;
  }
}
type Connection = { id: string; medium: string; branchId: string; ownerId: string };
async function newThread(
  s: TenantScope,
  connection: Connection,
  sender: string,
  name: string | undefined,
) {
  const { tx, businessId } = s;
  // Only a verified provider sender can supply an identity. A web visitor's label is never proof.
  const medium = connection.medium;
  const identity =
    medium === 'telegram'
      ? { channel: 'telegram', value: sender }
      : medium === 'sms' && /^\+[1-9]\d{7,14}$/.test(sender)
        ? { channel: 'phone', value: sender }
        : null;
  const matches = identity
    ? await tx.contact.findMany({
        where: {
          deletedAt: null,
          identities: { some: { ...identity, deletedAt: null } },
        },
        take: 20,
        select: { id: true, branchId: true, mergedIntoId: true },
      })
    : [];
  // A merged file stands for the one it went into.
  const people = new Map(matches.map((m) => [m.mergedIntoId ?? m.id, m.branchId]));
  const [person] = [...people];
  const contactId = people.size === 1 && person?.[1] === connection.branchId ? person[0] : null;
  return tx.conversation.create({
    data: {
      businessId,
      connectionId: connection.id,
      sender,
      contactId,
      branchId: connection.branchId,
      ownerId: await personOnDuty(s, connection),
      name: name || sender,
    },
  });
}
export async function processReceipt(s: TenantScope, connectionId: string, expected?: string) {
  system(s, connectionId);
  await lockBusiness(s);
  const { tx, businessId } = s;
  // Even if workers arrive out of order, only the oldest pending receipt may advance.
  const row = await tx.channelReceipt.findFirst({
    orderBy: { id: 'asc' },
    where: {
      connectionId,
      processedAt: null,
      deletedAt: null,
      connection: { enabled: true, deletedAt: null },
    },
    include: { connection: true },
  });
  if (!row || (expected && row.id !== expected)) return null;
  const id = row.id;
  const { connection } = row;
  const event = reader(connection).parseInbound(
    Buffer.from(await decrypt(s, 'receipt:' + id, row.payload), 'base64'),
  );
  if (!event || event.eventId !== row.eventId) throw new AppError('not_found');
  const { sender, content, messageId } = event;
  const now = await databaseNow(tx);
  const isButton = messageId.startsWith('button:');
  const hasShop = await isShopOpen(s, connection);
  const isOfShop =
    hasShop && content.type === 'text' && isButton && content.body.startsWith(SHOP_BUTTON);
  if (
    connection.medium === 'telegram' &&
    content.type === 'text' &&
    (content.body.startsWith('/start ') || isButton) &&
    !isOfShop
  ) {
    // A refused button, for example during an emergency stop, must not hold back the messages of the
    // customers behind it. What it had begun is taken back; the receipt is done.
    const accepted = await orTakeBack(s, () =>
      botCommand(s, connectionId, sender, content.body, isButton),
    );
    // A link to the bot can carry a word of its own. For a buyer it opens the shop.
    if (accepted || isButton || !hasShop) {
      await tx.channelReceipt.update({ where: { id }, data: { processedAt: now } });
      await writeAudit(s, {
        action: 'inbox.process',
        targetType: 'ChannelReceipt',
        targetId: id,
        after: { accepted },
      });
      return id;
    }
  }
  const thread =
    (await tx.conversation.findFirst({ where: { connectionId, sender } })) ??
    (await newThread(s, connection, sender, event.name));
  const conversationId = thread.id,
    dedupe = 'in:' + messageId;
  // The receipt knows a repeated event, so a button needs no message of its own in the inbox.
  if (isOfShop) {
    const accepted =
      !thread.deletedAt &&
      !thread.optedOut &&
      !thread.humanOnly &&
      (await orTakeBack(s, () =>
        shopTurn(s, thread, { kind: 'button', body: content.body }, messageId),
      ));
    if (!accepted && thread.humanOnly && !thread.optedOut)
      await notifyAndRespond(s, { ...thread, awaySent: true }, connection.medium, now, false);
    await tx.conversation.update({ where: { id: conversationId }, data: { lastInbound: now } });
    await tx.channelReceipt.update({ where: { id }, data: { processedAt: now } });
    await writeAudit(s, {
      action: 'inbox.process',
      targetType: 'ChannelReceipt',
      targetId: id,
      after: { accepted },
    });
    return conversationId;
  }
  const exists = await tx.inboxMessage.count({ where: { conversationId, dedupe } });
  if (!exists && !thread.deletedAt) {
    const stop = content.type === 'text' && optedOutBy(content.body);
    // Whoever has left the shop and presses "start" again wants its answers again. Advertising stays off.
    const isBack =
      hasShop && thread.optedOut && content.type === 'text' && /^\/start\b/.test(content.body);
    const inquiry = content.type === 'text' ? readInquiry(content.body) : null;
    const message = await tx.inboxMessage.create({
      data: {
        businessId,
        conversationId,
        dedupe,
        content: inquiry ? { type: 'text', body: await inquiryText(s, inquiry.number) } : content,
        position: thread.nextPosition,
        direction: 'in',
        status: 'received',
        providerId: messageId,
      },
    });
    if (stop || isBack)
      await tx.channelConsent.createMany({
        data: (stop ? ['inquiry', 'marketing'] : ['inquiry']).map((purpose) => ({
          businessId,
          conversationId,
          purpose,
          status: stop ? 'withdrawn' : 'granted',
          source: stop ? 'stop_keyword' : 'start_command',
        })),
      });
    const optedOut = stop || (thread.optedOut && !isBack);
    await tx.conversation.update({
      where: { id: conversationId },
      data: {
        version: { increment: 1 },
        nextPosition: { increment: 1 },
        lastInbound: now,
        state: 'open',
        optedOut,
      },
    });
    if (inquiry && !optedOut && !thread.humanOnly)
      await bindInquiry(s, thread, message.id, inquiry);
    await announce(s, 'message.received', conversationId, thread.nextPosition);
    const incoming: Incoming =
      content.type === 'text' ? { kind: 'text', body: content.body } : { kind: 'other' };
    const isForShop =
      hasShop &&
      !inquiry &&
      !(content.type === 'text' && statusQuestion(content.body)) &&
      !optedOut &&
      !thread.humanOnly &&
      (await orTakeBack(s, () => shopTurn(s, thread, incoming, messageId)));
    // What the shop has answered needs no person, and nobody is called for it.
    if (!isForShop && (await notifyAndRespond(s, thread, connection.medium, now, stop)))
      await tx.conversation.update({
        where: { id: conversationId },
        data: { awaySent: true, nextPosition: { increment: 1 } },
      });
  }
  await tx.channelReceipt.update({ where: { id }, data: { processedAt: now } });
  await writeAudit(s, {
    action: 'inbox.process',
    targetType: 'ChannelReceipt',
    targetId: id,
    after: { conversationId, duplicate: !!exists },
  });
  return conversationId;
}
export async function conversations(s: TenantScope, term = '') {
  const { grant } = await startReading(s, 'conversation.view');
  return s.tx.conversation.findMany({
    where: {
      ...limitTo(grant),
      deletedAt: null,
      ...(term
        ? {
            OR: [
              { name: { contains: cleanLine(term) } },
              {
                messages: {
                  some: {
                    deletedAt: null,
                    content: { path: ['body'], string_contains: cleanLine(term) },
                  },
                },
              },
            ],
          }
        : {}),
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    take: 100,
    select: {
      id: true,
      name: true,
      version: true,
      state: true,
      lastInbound: true,
      optedOut: true,
      humanOnly: true,
    },
  });
}

/**
 * Another text whenever a conversation of this person's inbox changes, or a message of the open one.
 * It says nothing by itself.
 */
export async function inboxStamp(s: TenantScope, openId: string | null): Promise<string> {
  const { grant } = await startReading(s, 'conversation.view');
  const mine = { ...limitTo(grant), deletedAt: null };
  const what = { _count: { _all: true }, _max: { updatedAt: true } } as const;
  const list = await s.tx.conversation.aggregate({ where: mine, ...what });
  const id = z.uuid().safeParse(openId).data;
  const open = id
    ? await s.tx.inboxMessage.aggregate({
        where: { conversationId: id, conversation: mine },
        ...what,
      })
    : null;
  return [list, open]
    .map((one) => (one ? `${one._count._all}.${one._max.updatedAt?.getTime() ?? 0}` : '-'))
    .join('_');
}

export async function widgetChannel(s: TenantScope, id: string, origin: string) {
  system(s, id);
  const row = await s.tx.channelConnection.findFirst({
    where: {
      id,
      medium: 'web',
      enabled: true,
      deletedAt: null,
      business: { status: 'active' },
    },
    select: { origins: true },
  });
  return !!row && permitsOrigin(origin, row.origins);
}
export async function widgetReceive(
  s: TenantScope,
  id: string,
  origin: string,
  sender: string,
  nonce: string,
  body: string,
  file?: string,
) {
  if (!(await widgetChannel(s, id, origin))) return null;
  const messageId = hashToken(sender + ':' + nonce);
  const raw = Buffer.from(
    JSON.stringify({
      sender,
      eventId: messageId,
      messageId,
      content: file ? { type: 'file', file, body } : { type: 'text', body },
    }),
  );
  const value = reader({ medium: 'web', secretHash: '', origins: [origin] }).parseInbound(raw);
  if (!value) return null;
  return store(s, id, messageId, raw);
}
export async function widgetHistory(s: TenantScope, id: string, origin: string, sender: string) {
  if (!(await widgetChannel(s, id, origin))) return null;
  const rows = await s.tx.inboxMessage.findMany({
    where: {
      conversation: { connectionId: id, sender, deletedAt: null },
      deletedAt: null,
      OR: [{ direction: 'in' }, { direction: 'out', status: 'sent' }],
    },
    orderBy: { position: 'desc' },
    take: 60,
    select: { position: true, direction: true, content: true },
  });
  return rows.reverse().map((r) => ({
    position: r.position,
    own: r.direction === 'in',
    body: z.object({ body: z.string().optional() }).parse(r.content).body ?? '',
  }));
}

export async function drain(s: TenantScope, id: string, receipt: string) {
  for (let i = 0; i < 8; i++) {
    const target = await s.tx.channelReceipt.findFirst({
      where: { id: receipt, connectionId: id },
      select: { processedAt: true },
    });
    if (target?.processedAt) return true;
    if (!(await processReceipt(s, id))) break;
  }
  return !!(await s.tx.channelReceipt.count({
    where: { id: receipt, connectionId: id, processedAt: { not: null } },
  }));
}

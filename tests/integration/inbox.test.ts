import { deliverNext } from '@/lib/channels/worker';
import { createContact } from '@/lib/crm/contacts';
import {
  connectChannel,
  connections,
  receive,
  processReceipt,
  conversations,
  inboxStamp,
} from '@/lib/channels/receipts';
import { newToken } from '@/lib/accounts/token';
import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { TenantScope } from '@/lib/db';
import { connect, newBusinesses, testDatabase } from '../support/database';
import { inBusiness, newBranch, newMember } from '../support/members';

const db = testDatabase(4);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});

async function shop() {
  const [businessId] = (await newBusinesses(owner, 1)) as [string];
  const branchId = await newBranch(owner, businessId);
  const boss = await newMember(owner, businessId, { role: 'owner' });
  const as = <T>(id: string, fn: (s: TenantScope) => Promise<T>) =>
    db.withTenant({ businessId, actor: { type: 'user', id } }, fn);
  return { as, businessId, branchId, boss };
}
it('accepts five concurrent webhooks once, then respects message identity and withdrawal', async () => {
  const { businessId, boss, as, branchId } = await shop();
  const origin = 'https://shop.example';
  const { id, secret } = await as(boss, (s) =>
    connectChannel(s, { medium: 'web', label: 'shop', branchId, origins: [origin] }),
  );
  const system = <T>(fn: (s: TenantScope) => Promise<T>) =>
    db.withTenant({ businessId, actor: { type: 'system', id } }, fn);
  const body = (eventId: string, messageId: string, body: string) =>
    Buffer.from(
      JSON.stringify({
        eventId,
        messageId,
        sender: 'visitor',
        name: 'example',
        content: { type: 'text', body },
      }),
    );
  const request = { origin, secret, raw: body('1', '1', 'private-message') };
  expect(await system((s) => receive(s, id, { ...request, secret: newToken() }))).toBeNull();
  expect(
    await system((s) => receive(s, id, { ...request, origin: 'https://wrong.example' })),
  ).toBeNull();
  await expect(as(boss, (s) => receive(s, id, request))).rejects.toThrow('access.denied');
  const receipts = await Promise.all(
    Array.from({ length: 5 }, () => system((s) => receive(s, id, request))),
  );
  expect(new Set(receipts).size).toBe(1);
  expect(receipts[0]).toBeTruthy();
  expect(await as(boss, conversations)).toEqual([]);
  await Promise.all(receipts.map((r) => system((s) => processReceipt(s, id, r!))));
  const queue: string[] = [];
  for (const raw of [body('2', '1', 'duplicate'), body('3', '2', 'stop')]) {
    const next = await system((s) => receive(s, id, { ...request, raw }));
    queue.push(next!);
  }
  expect(await system((s) => processReceipt(s, id, queue[1]!))).toBeNull();
  for (const next of queue) expect(await system((s) => processReceipt(s, id, next))).toBeTruthy();
  const threads = await as(boss, conversations);
  expect(threads).toMatchObject([{ optedOut: true }]);
  await system(async (s) => {
    const events = await s.tx.channelReceipt.findMany();
    expect(events).toHaveLength(3);
    expect(JSON.stringify(events)).not.toContain('private-message');
    expect(await s.tx.channelConsent.count()).toBe(2);
    const messages = await s.tx.inboxMessage.findMany({ orderBy: { position: 'asc' } });
    expect(messages).toMatchObject([
      { position: 1, content: { body: 'private-message' } },
      { position: 2, content: { body: 'stop' } },
    ]);
  });
});
it('keeps provider tokens encrypted and out of list and audit results', async () => {
  const { as, boss, branchId } = await shop();
  const token = newToken();
  const { id, secret } = await as(boss, (s) =>
    connectChannel(s, { medium: 'telegram', token, label: 'bot', branchId }),
  );
  const rows = await as(boss, connections);
  expect(rows).toMatchObject([{ id, medium: 'telegram' }]);
  expect(rows[0]).not.toHaveProperty('tokenBox');
  expect(rows[0]).not.toHaveProperty('secretHash');
  const stored = await as(boss, (s) => s.tx.channelConnection.findFirstOrThrow({ where: { id } }));
  expect(stored.tokenBox).toBeTruthy();
  const audit = await as(boss, (s) => s.tx.auditLog.findMany());
  for (const value of [secret, token])
    expect(JSON.stringify({ stored, audit, rows })).not.toContain(value);
});

import { randomUUID } from 'node:crypto';
import { adapter } from '@/lib/channels';
import { claim, settle, readThread, reply, resend } from '@/lib/channels/delivery';
it('holds subsequent replies behind an outage, allows safe retry and excludes staff notes from delivery', async () => {
  const { as, boss, businessId, branchId } = await shop();
  const { id, secret } = await as(boss, (s) =>
    connectChannel(s, { label: 'mobile', medium: 'sms', branchId }),
  );
  const run = <T>(key: string, fn: (s: TenantScope) => Promise<T>) =>
    db.withTenant({ businessId, actor: { type: 'system', id: key } }, fn);
  const raw = Buffer.from(
    JSON.stringify({
      sender: 'sender',
      eventId: 'e',
      messageId: '1',
      content: { type: 'text', body: 'hello' },
    }),
  );
  const receipt = await run(id, (s) => receive(s, id, { raw, secret, origin: null }));
  const conversationId = (await run(id, (s) => processReceipt(s, id, receipt!)))!;
  const staff = (body: string, note = false, nonce = randomUUID()) =>
    as(boss, (s) => reply(s, { conversationId, body, note, nonce }));
  await staff('internal', true);
  const key = randomUUID();
  const first = await staff('one', false, key);
  expect(await staff('one', false, key)).toBe(first);
  const second = await staff('two');
  const local = adapter({
    secretHash: '',
    capabilities: { automation: true, formats: ['text'], replyWindowMs: null },
    deliver: async () => ({ status: 'accepted', providerId: 'sent' }),
  });
  const take = () => run(conversationId, (s) => claim(s, conversationId, local));
  const job = await take();
  expect(job?.message.id).toBe(first);
  expect(await take()).toBeNull();
  await run(conversationId, (s) =>
    settle(s, conversationId, first, job!.version, { status: 'retry' }),
  );
  expect(await take()).toBeNull();
  await run(conversationId, (s) =>
    s.tx.inboxMessage.update({ where: { id: first }, data: { nextAttemptAt: new Date(0) } }),
  );
  const retry = await take();
  expect(retry?.message.id).toBe(first);
  await run(conversationId, (s) =>
    settle(s, conversationId, first, retry!.version, { status: 'failed' }),
  );
  expect(await take()).toBeNull();
  await as(boss, (s) => resend(s, conversationId, first));
  const manual = await take();
  expect(manual?.message.id).toBe(first);
  const result = await local.send(manual!.message, manual!.policy, manual!.now);
  expect(
    await run(conversationId, (s) => settle(s, conversationId, first, job!.version, result)),
  ).toBe(false);
  expect(
    await run(conversationId, (s) => settle(s, conversationId, first, manual!.version, result)),
  ).toBe(true);
  expect((await take())?.message.id).toBe(second);
  const detail = await as(boss, (s) => readThread(s, conversationId));
  expect(detail.messages.map((m) => m.status)).toEqual(['received', 'internal', 'sent', 'sending']);
});

import { openAt, setHours, changeThread } from '@/lib/channels/hours';
const schedule = {
  opens: '09:00',
  closes: '17:00',
  days: [0, 1, 2, 3, 4, 5],
  away: 'We are closed',
  replies: ['Thank you'],
};
it('observes local weekday, inclusive start, exclusive closing time and holidays', () => {
  const zone = 'Asia/Tehran';
  expect(openAt(schedule, new Date('2026-12-26T05:30:00Z'), zone, false)).toBe(true);
  expect(openAt(schedule, new Date('2026-12-26T05:30:00Z'), zone, true)).toBe(false);
  expect(openAt(schedule, new Date('2026-12-26T13:30:00Z'), zone, false)).toBe(false);
  expect(openAt(schedule, new Date('2026-12-25T05:30:00Z'), zone, false)).toBe(false);
});
it('sends one away reply per thread and never replies to withdrawal', async () => {
  const { as, businessId, branchId, boss } = await shop();
  await as(boss, (s) => setHours(s, branchId, 1, { ...schedule, days: [] }));
  await expect(as(boss, (s) => setHours(s, branchId, 1, schedule))).rejects.toThrow('crm.conflict');
  const origin = 'https://shop.example';
  const { id, secret } = await as(boss, (s) =>
    connectChannel(s, { label: 'shop', medium: 'web', branchId, origins: [origin] }),
  );
  const run = <T>(fn: (s: TenantScope) => Promise<T>) =>
    db.withTenant({ businessId, actor: { type: 'system', id } }, fn);
  for (const [sender, body] of [
    ['visitor', 'first'],
    ['visitor', 'second'],
    ['other', 'stop'],
  ]) {
    const raw = Buffer.from(
      JSON.stringify({ sender, eventId: body, messageId: body, content: { type: 'text', body } }),
    );
    const receipt = await run((s) => receive(s, id, { raw, origin, secret }));
    await run((s) => processReceipt(s, id, receipt!));
  }
  const outgoing = await run((s) => s.tx.inboxMessage.findMany({ where: { direction: 'out' } }));
  expect(outgoing).toMatchObject([
    { position: 2, status: 'sent', content: { body: schedule.away } },
  ]);
  const thread = (await as(boss, conversations)).find((t) => !t.optedOut)!;
  const update = () =>
    as(boss, (s) =>
      changeThread(s, thread.id, thread.version, {
        state: 'pending',
        ownerId: boss,
        humanOnly: true,
      }),
    );
  await update();
  await expect(update()).rejects.toThrow('crm.conflict');
});

it('accepts only authenticated private Telegram updates for their own connection', async () => {
  const { as, boss, branchId, businessId } = await shop();
  const token = newToken();
  const candidate = await as(boss, (s) => createContact(s, { branchId, name: 'visitor' }));
  const { id, secret } = await as(boss, (s) =>
    connectChannel(s, { medium: 'telegram', branchId, label: 'bot', token }),
  );
  const run = <T>(fn: (s: TenantScope) => Promise<T>) =>
    db.withTenant({ businessId, actor: { type: 'system', id } }, fn);
  const message = {
    message_id: 5,
    text: 'sample',
    chat: { type: 'private', id: 19 },
    from: { is_bot: false, id: 19, first_name: 'visitor' },
  };
  const raw = Buffer.from(JSON.stringify({ update_id: 8, message }));
  const request = { secret, raw, origin: null };
  expect(
    await run((s) => receive(s, id, { ...request, secret: newToken() }, 'telegram')),
  ).toBeNull();
  expect(await run((s) => receive(s, id, request, 'sms'))).toBeNull();
  const receipt = await run((s) => receive(s, id, request, 'telegram'));
  expect(receipt).toBeTruthy();
  const thread = await run((s) => processReceipt(s, id, receipt!));
  expect(await as(boss, (s) => readThread(s, thread!))).toMatchObject({
    name: 'visitor',
    messages: [{ content: { body: 'sample' } }],
  });

  const page = await as(boss, (s) => readThread(s, thread!));
  expect(page.contactId).toBeNull();
  expect(page.people.map((p) => p.id)).toEqual([candidate.id]);
  await as(boss, (s) =>
    reply(s, { conversationId: thread!, nonce: randomUUID(), body: 'response' }),
  );
  expect(await deliverNext(db, businessId, thread!, {})).toBe(false);
  const calls: object[] = [];
  // The clock of a database in a virtual machine can step back a little, so what was queued just now
  // may be due a moment later. The worker comes again as well.
  await expect
    .poll(() =>
      deliverNext(db, businessId, thread!, {
        telegram: async (key, method, data) => {
          if (key !== token) throw Error('wrong credential');
          calls.push({ method, data });
          return { ok: true, result: { message_id: 55 } };
        },
      }),
    )
    .toBe(true);
  expect(calls).toEqual([{ method: 'sendMessage', data: { chat_id: '19', text: 'response' } }]);
  expect((await as(boss, (s) => readThread(s, thread!))).messages.at(-1)?.status).toBe('sent');
});

import { IGNORED } from '@/lib/channels/receipts';
import { transferInbox } from '@/lib/channels/transfer';

const update = (update_id: number, message: object) =>
  Buffer.from(
    JSON.stringify({
      update_id,
      message: {
        message_id: update_id,
        chat: { type: 'private', id: 19 },
        from: { is_bot: false, id: 19, first_name: 'visitor' },
        ...message,
      },
    }),
  );
async function bot() {
  const place = await shop();
  const { id, secret } = await place.as(place.boss, (s) =>
    connectChannel(s, {
      medium: 'telegram',
      branchId: place.branchId,
      label: 'bot',
      token: newToken(),
    }),
  );
  const run = <T>(fn: (s: TenantScope) => Promise<T>) =>
    db.withTenant({ businessId: place.businessId, actor: { type: 'system', id } }, fn);
  const take = (raw: Buffer) =>
    run((s) => receive(s, id, { secret, raw, origin: null }, 'telegram'));
  return { ...place, id, run, take };
}

it('takes a kind of message that nobody can read as done, so that it is not repeated for ever', async () => {
  const { take, run } = await bot();
  expect(await take(update(1, { sticker: { file_id: 'x' } }))).toBe(IGNORED);
  expect(await run((s) => s.tx.channelReceipt.count())).toBe(0);
});

it('takes nothing for a suspended business, and goes on when it is open again', async () => {
  const { take, run, businessId, id } = await bot();
  const waiting = await take(update(1, { text: 'before' }));
  const set = (status: string) =>
    inBusiness(owner, businessId, () =>
      owner.query('update "Business" set "status" = $2::"BusinessStatus" where "id" = $1', [
        businessId,
        status,
      ]),
    );
  await set('suspended');
  expect(await take(update(2, { text: 'during' }))).toBeNull();
  await set('active');
  expect(await take(update(3, { text: 'after' }))).toBeTruthy();
  expect(await run((s) => processReceipt(s, id, waiting!))).toBeTruthy();
});

it('gives conversations and channels to a receiver who may see them, and to nobody else', async () => {
  const { as, boss, take, run, id, businessId, branchId } = await bot();
  const receipt = await take(update(1, { text: 'hello' }));
  const thread = (await run((s) => processReceipt(s, id, receipt!)))!;
  const elsewhere = await newBranch(owner, businessId);
  const helper = await newMember(owner, businessId, { role: 'support', branches: [branchId] });
  const stranger = await newMember(owner, businessId, {
    role: 'support',
    branches: [elsewhere],
  });
  for (const kind of ['conversations', 'channels'] as const) {
    const move = transferInbox(kind);
    expect(await as(boss, (s) => move.count(s, boss))).toBe(1);
    await expect(as(boss, (s) => move.give(s, boss, stranger))).rejects.toThrow(
      'staff.wrong_receiver',
    );
    expect(await as(boss, (s) => move.give(s, boss, helper))).toBe(1);
    expect(await as(boss, (s) => move.count(s, boss))).toBe(0);
  }
  const row = await run((s) => s.tx.conversation.findFirstOrThrow({ where: { id: thread } }));
  expect(row.ownerId).toBe(helper);
});

it('gives an open inbox another stamp when something changes, and only for what the person sees', async () => {
  const { as, boss, businessId, branchId } = await shop();
  const seller = await newMember(owner, businessId, { role: 'support', own: true });
  const { id, secret } = await as(boss, (s) =>
    connectChannel(s, { label: 'mobile', medium: 'sms', branchId }),
  );
  const system = <T>(fn: (s: TenantScope) => Promise<T>) =>
    db.withTenant({ businessId, actor: { type: 'system', id } }, fn);
  const arrive = async (eventId: string) => {
    const content = { type: 'text', body: eventId };
    const raw = Buffer.from(
      JSON.stringify({ eventId, messageId: eventId, sender: 'a', name: 'a', content }),
    );
    const receipt = await system((s) => receive(s, id, { secret, raw, origin: null }));
    await system((s) => processReceipt(s, id, receipt!));
  };
  const stamp = (person: string, open: string | null = null) =>
    as(person, (s) => inboxStamp(s, open));

  const empty = await stamp(boss);
  const nothing = await stamp(seller);
  expect(await stamp(boss)).toBe(empty);
  await arrive('1');
  const one = await stamp(boss);
  expect(one).not.toBe(empty);
  expect(await stamp(boss)).toBe(one);
  await arrive('2');
  expect(await stamp(boss)).not.toBe(one);
  // It belongs to the boss, so the stamp of the other person stays, also with its id.
  expect(await stamp(seller)).toBe(nothing);
  const [thread] = await as(boss, (s) => conversations(s));
  const opened = await stamp(boss, thread!.id);
  expect(opened).not.toBe(await stamp(boss));
  expect(await stamp(seller, thread!.id)).toBe(await stamp(seller, businessId));
  expect(await stamp(boss, 'no id')).toBe(await stamp(boss));
});

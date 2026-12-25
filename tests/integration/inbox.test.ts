import {
  connectChannel,
  connections,
  receive,
  processReceipt,
  conversations,
} from '@/lib/channels/receipts';
import { newToken } from '@/lib/accounts/token';
import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { TenantScope } from '@/lib/db';
import { connect, newBusinesses, testDatabase } from '../support/database';
import { newBranch, newMember } from '../support/members';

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

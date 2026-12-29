import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { newToken } from '@/lib/accounts/token';
import { setPolicy } from '@/lib/agents/actions';
import { addKnowledge } from '@/lib/agents/knowledge';
import { lookUp } from '@/lib/agents/shop-tools';
import { switchModule } from '@/lib/business/modules';
import type { Medium } from '@/lib/channels';
import { readThread } from '@/lib/channels/delivery';
import { connectChannel, processReceipt, receive } from '@/lib/channels/receipts';
import type { TenantScope } from '@/lib/db';
import { issueInquiry } from '@/lib/shop/inquiry';
import { confirmOrder, outForDelivery, sendOrder } from '@/lib/shop/orders';
import { configure } from '@/lib/shop/store';
import { adjust, checkout, receipt, visit } from '@/lib/shop/web-cart';
import { advice, assist, sendOrderStatus } from '@/lib/team/assist';
import { connect, testDatabase } from '../support/database';
import { newBranch } from '../support/members';
import { newShop, type Shop } from '../support/shop';
import { newBot } from '../support/telegram';

const db = testDatabase(6);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
  vi.stubEnv('CRM_SHOWCASE', 'on');
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await db.close();
  await owner.end();
});

const origin = 'https://example.org';
const question = 'سفارش من کجاست؟';
async function shop() {
  const a = await newShop(db, owner);
  const run = <T>(fn: (s: TenantScope) => Promise<T>) => a.as(a.boss, fn);
  const latest = async (connectionId: string, sender: string) => {
    const {
      conversationId,
      id: messageId,
      content,
    } = await a.system(({ tx }) =>
      tx.inboxMessage.findFirstOrThrow({
        where: { conversation: { connectionId, sender }, direction: 'in' },
        orderBy: { position: 'desc' },
      }),
    );
    const tip = () => run(async (s) => advice(s, await readThread(s, conversationId)));
    const analyse = () => run((s) => assist(s, conversationId, messageId, 'analyse', ''));
    const send = (proof: string) =>
      run((s) => sendOrderStatus(s, conversationId, messageId, proof));
    const outgoing = () =>
      a.system(({ tx }) =>
        tx.inboxMessage.findMany({
          where: { conversationId, direction: 'out' },
          select: { content: true, status: true },
        }),
      );
    return { conversationId, messageId, content, tip, analyse, send, outgoing };
  };
  return { ...a, latest, run };
}

async function purchase() {
  const a = await shop();
  const { variantId } = await a.goods(2);
  const { slug } = await a.run((s) =>
    configure(s, {
      slug: a.businessId,
      branchId: a.branchId,
      name: 'آوا',
      theme: 'simple',
      intro: '',
      keywords: '',
      enabled: true,
      domain: '',
      version: 0,
    }),
  );
  const address = { host: '', slug };
  const token = newToken();
  const store = <T>(fn: (s: TenantScope) => Promise<T>) => a.system(fn, 'store');
  await store((s) => adjust(s, address, token, variantId, 1, 0));
  const { cart } = await store((s) => visit(s, address, token));
  const { id } = await store((s) =>
    checkout(s, address, token, {
      version: cart!.version,
      route: 'pickup',
      total: 10000000n,
      recipient: { name: 'خریدار آزمایشی', phone: '09121234567' },
    }),
  );
  const issue = () =>
    store(async (s) => {
      const own = await receipt(s, address, token);
      return issueInquiry(s, address, token, own!.receiptVersion);
    });
  return { ...a, id, issue, store, address };
}

async function inbox(a: Shop, medium: Medium, branchId = a.branchId) {
  const { id, secret } = await a.as(a.boss, (s) =>
    connectChannel(s, {
      medium,
      branchId,
      label: 'test',
      origins: medium === 'web' ? [origin] : [],
      ...(medium === 'telegram' && { token: newToken() }),
    }),
  );
  const write = async (sender: string, body: string) => {
    const messageId = crypto.randomUUID();
    const raw = Buffer.from(
      JSON.stringify(
        medium === 'telegram'
          ? {
              update_id: 1,
              message: {
                message_id: 1,
                chat: { type: 'private', id: Number(sender) },
                from: { is_bot: false, first_name: 'خریدار آزمایشی', id: Number(sender) },
                text: body,
              },
            }
          : {
              sender,
              name: 'خریدار آزمایشی',
              eventId: messageId,
              messageId,
              content: { type: 'text', body },
            },
      ),
    );
    const key = await a.system((s) => receive(s, id, { secret, raw, origin }, medium), id);
    expect(await a.system((s) => processReceipt(s, id, key!), id)).toBeTruthy();
  };
  return { id, write };
}

for (const [medium, sender] of [
  ['web', newToken()],
  ['sms', '+989121234567'],
  ['email', 'test@example.org'],
  ['telegram', '4312'],
] as const) {
  it(`binds one private receipt to one ${medium} inquiry and sends only after confirmation`, async () => {
    const a = await purchase();
    const ch = await inbox(a, medium);
    const code = await a.issue();
    await ch.write(sender, medium === 'sms' ? question + ' ' + code : code);
    const m = await a.latest(ch.id, sender);
    expect(m.content).toEqual({ type: 'text', body: 'پیگیری سفارش ۱۰۰۱' });
    expect((await m.tip())?.source).toBeUndefined();
    await m.analyse();
    const tip = await m.tip();
    expect(tip?.source).toEqual({
      body: 'سفارش ۱۰۰۱، منتظر پرداخت',
      source: 'وضعیت سفارش و مرسوله',
    });
    expect(await m.outgoing()).toEqual([]);
    await expect(m.send(newToken())).rejects.toThrow('crm.conflict');
    const sent = await Promise.allSettled([m.send(tip!.confirmation!), m.send(tip!.confirmation!)]);
    expect(sent.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(await m.outgoing()).toEqual([
      {
        content: { type: 'text', body: tip!.source!.body },
        status: medium === 'web' ? 'sent' : 'queued',
      },
    ]);
    const replay = await inbox(a, medium);
    await replay.write(sender, code);
    const other = await a.latest(replay.id, sender);
    await other.analyse();
    expect(await other.tip()).toBeNull();
    expect(await other.outgoing()).toEqual([]);
    const records = await a.system(async ({ tx }) => ({
      runs: await tx.agentRun.findMany(),
      audit: await tx.auditLog.findMany(),
      messages: await tx.inboxMessage.findMany(),
      cart: await tx.cart.findFirst({ where: { orderId: a.id } }),
    }));
    const saved = JSON.stringify(records, (_, v: unknown) =>
      typeof v === 'bigint' ? v.toString() : v,
    );
    expect(saved).not.toContain(code.slice(-43));
    expect(saved).not.toContain(tip!.confirmation!);
  });
}

it('asks the original Telegram chat only, even with the same name or a guessed checkout phone', async () => {
  const a = await shop();
  const { variantId } = await a.goods(1);
  const contact = await a.customer(a.boss, ['09121234567']);
  const bot = await newBot(db, a);
  const buyer = bot.buyer();
  await buyer.write('/start');
  await buyer.send(`s:a:${variantId}`);
  await buyer.press('سبد خرید');
  await buyer.press('ثبت سفارش');
  await buyer.write('نگار');
  await buyer.write('09121234567');
  await buyer.write('تهران، خیابان نمونه، پلاک ۱');
  await buyer.press('تأیید و ثبت');
  const current = () =>
    a.system(({ tx }) =>
      tx.order.findFirstOrThrow({
        where: { contactId: contact.id },
        select: { id: true, version: true },
      }),
    );
  const placed = await current();
  await a.run((s) => confirmOrder(s, placed));
  const paid = await current();
  await a.run((s) => sendOrder(s, { ...paid, shipmentCode: 'PK-72' }));
  await buyer.arrive();
  expect(await buyer.write(question)).toEqual([]);
  const m = await a.latest(bot.id, String(buyer.chat));
  await m.analyse();
  const tip = await m.tip();
  expect(tip?.source?.body).toBe('سفارش ۱۰۰۱، ارسال شد\nکد مرسوله: PK-72');
  const sent = await current();
  await a.run((s) => outForDelivery(s, sent));
  await expect(m.send(tip!.confirmation!)).rejects.toThrow('crm.conflict');
  const fresh = await m.tip();
  expect(fresh?.source?.body).toBe('سفارش ۱۰۰۱، در مسیر تحویل\nکد مرسوله: PK-72');
  await m.send(fresh!.confirmation!);
  expect((await buyer.arrive()).map((x) => x.text)).toEqual([fresh!.source!.body]);

  const stranger = bot.buyer();
  await stranger.write('سفارش ١٠٠١ کجاست؟');
  const guess = await a.latest(bot.id, String(stranger.chat));
  await guess.analyse();
  expect(await guess.tip()).toBeNull();
  expect(await guess.outgoing()).toEqual([]);
  const sms = await inbox(a, 'sms');
  await sms.write('+989121234567', 'Where is my order #1001?');
  const same = await a.latest(sms.id, '+989121234567');
  expect(await a.run((s) => readThread(s, same.conversationId))).toMatchObject({
    contactId: contact.id,
  });
  await same.analyse();
  expect(await same.tip()).toBeNull();
  expect(await same.outgoing()).toEqual([]);
});

it('rejects substituted tool arguments and rechecks permissions, policy, module and latest inbound at approval', async () => {
  const a = await purchase();
  const ch = await inbox(a, 'web');
  const sender = newToken();
  await ch.write(sender, await a.issue());
  const m = await a.latest(ch.id, sender);
  const context = { conversationId: m.conversationId, messageId: m.messageId };
  const attempt = (args: object) =>
    a.run((s) => lookUp(s, 'responder', 'order_status', args, context));
  await expect(attempt({ orderId: a.id })).rejects.toThrow();
  await expect(attempt({ contactId: crypto.randomUUID() })).rejects.toThrow();
  await expect(attempt(context)).rejects.toThrow();
  await expect(a.run((s) => lookUp(s, 'responder', 'order_status', {}))).rejects.toThrow(
    'access.denied',
  );
  await expect(a.run((s) => lookUp(s, 'sales', 'order_status', {}, context))).rejects.toThrow(
    'access.denied',
  );
  const limited = await a.member({
    role: 'custom',
    customActions: ['agent.view', 'agent.edit', 'conversation.view', 'conversation.reply'],
  });
  await expect(
    a.as(limited, (s) => lookUp(s, 'responder', 'order_status', {}, context)),
  ).rejects.toThrow('access.denied');
  await expect(
    a.run((s) => assist(s, m.conversationId, m.messageId, 'correct', 'not for sharing')),
  ).rejects.toThrow('access.denied');
  await m.analyse();
  const proof = (await m.tip())!.confirmation!;
  expect(proof).toBeTruthy();
  await a.run((s) => switchModule(s, { module: 'shop', isOn: false }));
  expect((await m.tip())?.source).toBeUndefined();
  await expect(m.send(proof)).rejects.toThrow('crm.conflict');
  await a.run((s) => switchModule(s, { module: 'shop', isOn: true }));
  const stop = (stopped: boolean) =>
    a.run((s) => setPolicy(s, { name: 'responder', stopped, level: 'approve', monthlyCap: 100 }));
  await stop(true);
  await expect(m.send(proof)).rejects.toThrow('crm.conflict');
  await stop(false);
  await ch.write(sender, 'پیام تازه');
  await expect(m.send(proof)).rejects.toThrow('crm.conflict');
  expect(await m.outgoing()).toEqual([]);
});

it('keeps receipts tenant and branch scoped and refuses replacement, expiry and knowledge fallback', async () => {
  const a = await purchase();
  const b = await purchase();
  const otherBranch = await newBranch(owner, a.businessId);
  const denied = async (x: typeof a, code: string, branch = x.branchId) => {
    const ch = await inbox(x, 'email', branch);
    await ch.write('buyer@example.org', code);
    const m = await x.latest(ch.id, 'buyer@example.org');
    await m.analyse();
    expect(await m.tip()).toBeNull();
    expect(await m.outgoing()).toEqual([]);
  };
  await a.run((s) =>
    addKnowledge(s, { title: 'پیگیری سفارش ۱۰۰۱', body: 'wrong status', source: 'FAQ' }),
  );
  await expect(a.store((s) => issueInquiry(s, a.address, newToken(), 1))).rejects.toThrow();
  const old = await a.issue();
  const code = await a.issue();
  await denied(a, old);
  await denied(a, 'پیگیری سفارش ۱۰۰۱');
  await denied(b, code);
  await denied(a, code, otherBranch);
  const ch = await inbox(a, 'web');
  await ch.write('buyer', code);
  const m = await a.latest(ch.id, 'buyer');
  await m.analyse();
  const tip = await m.tip();
  expect(tip?.source?.body).toBe('سفارش ۱۰۰۱، منتظر پرداخت');
  await a.issue();
  await expect(m.send(tip!.confirmation!)).rejects.toThrow('crm.conflict');
  const expiring = await a.issue();
  await a.system(async ({ tx }) => {
    const cart = await tx.cart.findFirstOrThrow({ where: { orderId: a.id } });
    const { digest } = cart.draft as { digest: string };
    await tx.cart.updateMany({ where: { id: cart.id }, data: { draft: { digest, expires: 0 } } });
  });
  await denied(a, expiring);
});

it('consumes one proof once across concurrent web and SMS submissions', async () => {
  const a = await purchase();
  const code = await a.issue();
  const web = await inbox(a, 'web'),
    sms = await inbox(a, 'sms');
  await Promise.all([web.write('guest', code), sms.write('+989121234567', code)]);
  const messages = [await a.latest(web.id, 'guest'), await a.latest(sms.id, '+989121234567')];
  for (const m of messages) await m.analyse();
  const answers = await Promise.all(messages.map((m) => m.tip()));
  expect(answers.filter((t) => t?.source)).toHaveLength(1);
  expect(answers.filter((t) => t === null)).toHaveLength(1);
});

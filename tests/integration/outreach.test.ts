import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { decide, execute, setPolicy } from '@/lib/agents/actions';
import { charge, refund } from '@/lib/agents/charge';
import { claim, reply, settle } from '@/lib/channels/delivery';
import { FOLLOW_KEY } from '@/lib/channels/follow';
import { connectChannel } from '@/lib/channels/receipts';
import type { Adapter } from '@/lib/channels';
import { createDeal, createPipeline, moveDeal } from '@/lib/crm/sales';
import type { TenantScope } from '@/lib/db';
import { recordInvoicePayment } from '@/lib/invoices/money';
import { adviserDay, advices, answerAdvice } from '@/lib/outreach/adviser';
import { followupDay, leads, salesDay } from '@/lib/outreach/daily';
import { setOutreach } from '@/lib/outreach/settings';
import { connect, testDatabase } from '../support/database';
import { newOffice, type Office } from '../support/invoice';
import { inBusiness } from '../support/members';

const db = testDatabase(4);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});

/** No quiet hours, so that a test does the same at night. */
const awake = { on: true, quietFrom: 5, quietUntil: 5 };
/** An office with an open deal, whose customer was written to ten days ago and says nothing. */
async function fixture() {
  const office = await newOffice(db, owner);
  const { run, businessId, branchId, boss, contactId, system } = office;
  await run((s) =>
    createPipeline(s, { name: 'P', open: ['New', 'Offer'], won: 'Won', lost: 'Lost' }),
  );
  const stages = await run((s) => s.tx.pipelineStage.findMany({ orderBy: { position: 'asc' } }));
  const deal = await run((s) =>
    createDeal(s, {
      title: 'ده صندلی',
      contactId,
      pipelineId: stages[0]!.pipelineId,
      amount: '5000000',
      currency: 'IRR',
    }),
  );
  const channel = await run((s) =>
    connectChannel(s, { medium: 'telegram', label: 'بات', branchId, token: 'x'.repeat(40) }),
  );
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000);
  const thread = await system(({ tx }) =>
    tx.conversation.create({
      data: {
        businessId,
        connectionId: channel.id,
        sender: '1001',
        name: 'مشتری نمونه',
        contactId,
        branchId,
        ownerId: boss,
        lastInbound: ago(11),
        nextPosition: 3,
      },
    }),
  );
  await system(({ tx }) =>
    tx.inboxMessage.createMany({
      data: [
        { direction: 'in', position: 1, createdAt: ago(11), dedupe: 'a' },
        { direction: 'out', position: 2, createdAt: ago(10), dedupe: 'b' },
      ].map((one) => ({
        ...one,
        businessId,
        conversationId: thread.id,
        content: { type: 'text', body: 'x' },
        status: one.direction === 'in' ? 'received' : 'sent',
      })),
    }),
  );
  const slips = () => run((s) => s.tx.agentRequest.findMany({ orderBy: { id: 'asc' } }));
  const accept = async ({ id, digest }: { id: string; digest: string }) => {
    await run((s) => decide(s, id, digest, true));
    return run((s) => execute(s, id, digest));
  };
  const units = () =>
    run(async (s) => {
      const { _sum } = await s.tx.agentCredit.aggregate({ _sum: { units: true } });
      const wallet = await s.tx.walletEntry.aggregate({
        where: { kind: { in: ['charge', 'reversal'] } },
        _sum: { units: true },
      });
      // The list that the customer sees and the wallet always say the same.
      expect(-(wallet._sum.units ?? 0) || 0).toBe(_sum.units ?? 0);
      return _sum.units ?? 0;
    });
  const out = () =>
    run((s) => s.tx.inboxMessage.findMany({ where: { dedupe: { startsWith: FOLLOW_KEY } } }));
  return { ...office, deal, stages, thread, slips, accept, units, out };
}
const start = (office: Office, name: 'followup' | 'sales' | 'adviser', more = {}) =>
  office.run((s) => setOutreach(s, { name, ...awake, ...more }));
const telegram = {
  capabilities: { formats: ['text'], automation: true, replyWindowMs: null },
} as unknown as Adapter;

it('the follow-up assistant suggests one line, sends it after a yes, and is paid once', async () => {
  const office = await fixture();
  const { system, slips, accept, units, out, thread: chat } = office;
  // Off until the owner has switched it on.
  expect(await system(followupDay)).toBe(0);
  await expect(
    office.as(await office.member({ role: 'manager' }), (s) =>
      setOutreach(s, { name: 'followup', ...awake }),
    ),
  ).rejects.toThrow('access.denied');
  await start(office, 'followup', { text: 'سلام {customer}، از {business}' });
  expect(await system(followupDay)).toBe(1);
  expect(await system(followupDay)).toBe(0);
  const [slip] = await slips();
  expect(slip).toMatchObject({ state: 'pending', agent: 'followup' });
  expect((slip!.payload as { body: string }).body).toMatch(/^سلام مشتری نمونه، از ./);
  expect([await out(), await units()]).toEqual([[], 0]);
  await accept(slip!);
  await accept(slip!);
  expect(await out()).toHaveLength(1);
  expect(await units()).toBe(1);

  // It arrives nowhere: the unit comes back, once.
  const worker = <T>(work: (s: TenantScope) => Promise<T>) => system(work, chat.id);
  const job = await worker((s) => claim(s, chat.id, telegram));
  expect(job!.policy.actor).toBe('automation');
  await worker((s) => settle(s, chat.id, job!.message.id, job!.version, { status: 'failed' }));
  expect(await units()).toBe(0);
  await system((s) => refund(s, { agent: 'followup', kind: 'sent', issue: slip!.id }));
  expect(await units()).toBe(0);
});

it('it keeps to the cap, the consent, the night and a new message of the customer', async () => {
  const office = await fixture();
  const { run, system, slips, accept, out, thread: chat, units, businessId } = office;
  // Quiet for the whole day but one hour, which is not now.
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', timeZone: 'Asia/Tehran' }).format(),
  );
  await start(office, 'followup', { quietFrom: (hour + 23) % 24, quietUntil: (hour + 3) % 24 });
  await system(followupDay);
  const [first] = await slips();
  await accept(first!);
  const [waiting] = await out();
  expect(waiting!.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 3_600_000);
  const worker = <T>(work: (s: TenantScope) => Promise<T>) => system(work, chat.id);
  expect(await worker((s) => claim(s, chat.id, telegram))).toBeNull();

  // The next one in the same week is refused, whoever asks for it.
  const { propose } = await import('@/lib/agents/actions');
  const again = await run((s) =>
    propose(s, {
      agent: 'followup',
      eventKey: 'x',
      reason: 'x',
      source: 'x',
      payload: { tool: 'message', conversationId: chat.id, body: 'x' },
    }),
  );
  await expect(accept(again)).rejects.toThrow('outreach.often');
  expect(await units()).toBe(1);

  // In the morning the customer has written already. An answer is due, so this one is not sent.
  await inBusiness(owner, businessId, async () => {
    await owner.query(`update "InboxMessage" set "nextAttemptAt" = now() where id = $1`, [
      waiting!.id,
    ]);
    await owner.query(`update "Conversation" set "lastInbound" = now() + interval '1 second'`);
  });
  expect(await worker((s) => claim(s, chat.id, telegram))).toBeNull();
  expect((await out())[0]!.status).toBe('cancelled');
  expect(await units()).toBe(0);

  await system(({ tx }) =>
    tx.channelConsent.create({
      data: {
        businessId,
        conversationId: chat.id,
        purpose: 'inquiry',
        status: 'withdrawn',
        source: 'chat',
      },
    }),
  );
  const [, open] = await slips();
  await expect(run((s) => execute(s, open!.id, open!.digest))).rejects.toThrow('outreach.consent');
});

/** Another chat of the same customer, where we were the last to write. */
async function secondChat(office: Awaited<ReturnType<typeof fixture>>, contactId: string) {
  const { system, businessId, thread } = office;
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000);
  return system(async ({ tx }) => {
    const { id } = await tx.conversation.create({
      data: {
        businessId,
        connectionId: thread.connectionId,
        sender: '1002',
        name: 'مشتری نمونه',
        contactId,
        branchId: thread.branchId,
        ownerId: thread.ownerId,
        lastInbound: ago(12),
        nextPosition: 2,
      },
    });
    await tx.inboxMessage.create({
      data: {
        businessId,
        conversationId: id,
        direction: 'out',
        position: 1,
        createdAt: ago(10),
        dedupe: 'b',
        content: { type: 'text', body: 'x' },
        status: 'sent',
      },
    });
    return id;
  });
}

it('a customer with two chats is one customer: one line a week, and one "stop" for all', async () => {
  const office = await fixture();
  const { run, system, slips, accept, out, thread: chat, businessId } = office;
  const other = await secondChat(office, chat.contactId!);
  await start(office, 'followup');
  await system(followupDay);
  const [first, ...rest] = await slips();
  expect(rest).toHaveLength(0);
  await accept(first!);
  expect(await out()).toHaveLength(1);
  const { propose } = await import('@/lib/agents/actions');
  const ask = (conversationId: string) =>
    run((s) =>
      propose(s, {
        agent: 'followup',
        eventKey: crypto.randomUUID(),
        reason: 'x',
        source: 'x',
        payload: { tool: 'message', conversationId, body: 'x' },
      }),
    );
  await expect(accept(await ask(other))).rejects.toThrow('outreach.often');

  // "Stop" in the other chat, while the line still waits here.
  await inBusiness(owner, businessId, () =>
    owner.query(`update "Conversation" set "optedOut" = true where id = $1`, [other]),
  );
  expect(await system((s) => claim(s, chat.id, telegram), chat.id)).toBeNull();
  expect((await out())[0]!.status).toBe('cancelled');
  await expect(accept(await ask(chat.id))).rejects.toThrow('outreach.consent');
  const { openChat } = await import('@/lib/automation/run');
  expect(await run((s) => openChat(s, chat.contactId!))).toBeNull();
});

it('a line that waits for the morning keeps no answer back', async () => {
  const office = await fixture();
  const { run, system, slips, accept, thread: chat } = office;
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', timeZone: 'Asia/Tehran' }).format(),
  );
  await start(office, 'followup', { quietFrom: (hour + 23) % 24, quietUntil: (hour + 3) % 24 });
  await system(followupDay);
  await accept((await slips())[0]!);
  const answer = await run((s) =>
    reply(s, { conversationId: chat.id, body: 'سلام', nonce: crypto.randomUUID() }),
  );
  const job = await system((s) => claim(s, chat.id, telegram), chat.id);
  expect(job!.message.id).toBe(answer);
});

it('without a credit, or when it is stopped, nothing is suggested or sent', async () => {
  const office = await fixture();
  const { run, system, slips, accept, out, businessId } = office;
  await start(office, 'followup');
  await system(followupDay);
  await inBusiness(owner, businessId, () =>
    owner.query(
      `insert into "WalletEntry" ("businessId", kind, bucket, units, key)
       select $1, 'expired', bucket, -sum(units), 'x' from "WalletEntry" group by bucket having sum(units) > 0`,
      [businessId],
    ),
  );
  const [slip] = await slips();
  await expect(accept(slip!)).rejects.toThrow('agent.limit');
  expect(await out()).toEqual([]);
  await run((s) =>
    setPolicy(s, { name: 'followup', level: 'suggest', stopped: true, monthlyCap: 9 }),
  );
  await expect(accept(slip!)).rejects.toThrow('agent.stopped');
});

it('the sales assistant scores the leads and drafts a quote at the price of the deal', async () => {
  const office = await fixture();
  const { run, system, slips, accept, units, thread: chat, deal, stages, contactId } = office;
  await start(office, 'sales');
  expect(await system(salesDay)).toBe(0);
  await run((s) => moveDeal(s, { id: deal.id, version: 1, stageId: stages[1]!.id }));
  await run((s) =>
    s.tx.conversation.update({ where: { id: chat.id }, data: { lastInbound: new Date() } }),
  );
  const [lead] = await run(leads);
  expect(lead).toMatchObject({ score: 65, reasons: ['wrote', 'far'], next: 'quote' });
  expect(await system(salesDay)).toBe(1);
  expect(await system(salesDay)).toBe(0);
  const [slip] = await slips();
  expect(slip!.payload).toMatchObject({ tool: 'quote', amount: '50000000' });
  await accept(slip!);
  const quote = await run((s) => s.tx.quote.findFirstOrThrow());
  expect(quote).toMatchObject({
    status: 'draft',
    total: 50_000_000n,
    dealId: deal.id,
    contactId,
  });
  expect(await units()).toBe(1);
  // Later work on the same lead is not a second lead.
  await system((s) => charge(s, { agent: 'sales', kind: 'lead', issue: deal.id }));
  expect(await units()).toBe(1);
});

it('a quote at a price that has changed meanwhile is not made', async () => {
  const office = await fixture();
  const { run, system, slips, deal, stages, thread: chat, businessId } = office;
  await start(office, 'sales');
  await run((s) => moveDeal(s, { id: deal.id, version: 1, stageId: stages[1]!.id }));
  await run((s) =>
    s.tx.conversation.update({ where: { id: chat.id }, data: { lastInbound: new Date() } }),
  );
  await system(salesDay);
  await inBusiness(owner, businessId, () => owner.query(`update "Deal" set value = 1`));
  const [slip] = await slips();
  const done = await run((s) => decide(s, slip!.id, slip!.digest, true));
  expect(done.state).toBe('superseded');
  expect(await run((s) => s.tx.quote.count())).toBe(0);
});

it('the adviser gives numbers and a reason, and a yes runs through the normal tools', async () => {
  const office = await fixture();
  const { run, system, slips, units, businessId, issued, line } = office;
  await issued({ lines: [line(5_000_000n)] });
  await inBusiness(owner, businessId, async () => {
    await owner.query('alter table "Invoice" disable trigger user');
    await owner.query('update "Invoice" set "dueOn" = "dueOn" - 60');
    await owner.query('alter table "Invoice" enable trigger user');
    // Nobody has heard from this customer for three weeks.
    await owner.query(`update "Conversation" set "lastInbound" = now() - interval '21 days'`);
  });
  expect(await system(adviserDay)).toBe(0);
  await start(office, 'adviser');
  expect(await system(adviserDay)).toBe(2);
  expect(await system(adviserDay)).toBe(0);
  const all = await run(advices);
  const money = all.find(({ kind }) => kind === 'late_money')!;
  expect(money.data).toMatchObject({ count: '1', amount: '5000000', effect: '5000000' });
  const big = all.find(({ kind }) => kind === 'big_deal')!;
  expect(big.data).toMatchObject({ count: '1', amount: '50000000', name: 'مشتری نمونه' });
  await expect(office.as(await office.member({ role: 'manager' }), advices)).rejects.toThrow(
    'access.denied',
  );

  await run((s) => answerAdvice(s, big.id, big.version, true));
  await run((s) => answerAdvice(s, big.id, big.version, true));
  expect(await run((s) => s.tx.task.count())).toBe(1);
  await run((s) => answerAdvice(s, money.id, money.version, true));
  expect((await slips()).map(({ agent, state }) => [agent, state])).toEqual([
    ['adviser', 'done'],
    ['finance', 'done'],
  ]);
  // The money comes after the reminder: that is one unit.
  const { id, version } = await run((s) => s.tx.invoice.findFirstOrThrow());
  await run((s) =>
    recordInvoicePayment(s, {
      id,
      version,
      nonce: crypto.randomUUID(),
      amount: 5_000_000n,
      method: 'cash',
    }),
  );
  expect(await units()).toBe(1);
});

it('a plan without advice gives none', async () => {
  const office = await fixture();
  await inBusiness(owner, office.businessId, () =>
    owner.query(
      `insert into "SubscriptionLimit" ("businessId", name, value) values ($1, 'advice', 0)`,
      [office.businessId],
    ),
  );
  await start(office, 'adviser');
  await inBusiness(owner, office.businessId, () =>
    owner.query(`update "Conversation" set "lastInbound" = now() - interval '21 days'`),
  );
  expect(await office.system(adviserDay)).toBe(0);
});

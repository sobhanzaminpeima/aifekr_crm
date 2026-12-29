import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  command,
  decide,
  execute,
  moneyRequests,
  propose,
  requests,
  setPolicy,
} from '@/lib/agents/actions';
import { connectChannel } from '@/lib/channels/receipts';
import { matches, moneyDay, overdueToRemind, summary } from '@/lib/invoices/assistant';
import { addDeposit } from '@/lib/invoices/deposits';
import { invoiceOfOrder, issueInvoice, debts, invoiceById } from '@/lib/invoices/invoices';
import { recordInvoicePayment } from '@/lib/invoices/money';
import { cancelOrder, confirmOrder, createOrder, orderById, sendOrder } from '@/lib/shop/orders';
import { returnGoods } from '@/lib/shop/returns';
import { connect, testDatabase } from '../support/database';
import { newOffice, type Office } from '../support/invoice';
import { inBusiness } from '../support/members';

const db = testDatabase(6);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});

/** An office with an invoice that is late, and a chat with its customer. */
async function fixture(first?: (office: Office) => Promise<string>) {
  const office = await newOffice(db, owner);
  const { run, issued, businessId, branchId, boss, contactId, line, system } = office;
  const id = first ? await first(office) : (await issued({ lines: [line(5_000_000n)] })).id;
  await inBusiness(owner, businessId, async () => {
    await owner.query('alter table "Invoice" disable trigger user');
    await owner.query('update "Invoice" set "dueOn" = "dueOn" - 60 where "id" = $1', [id]);
    await owner.query('alter table "Invoice" enable trigger user');
  });
  const channel = await run((s) =>
    connectChannel(s, { medium: 'telegram', label: 'بات', branchId, token: 'x'.repeat(40) }),
  );
  const chat = await system(({ tx }) =>
    tx.conversation.create({
      data: {
        businessId,
        connectionId: channel.id,
        sender: '1001',
        name: 'مشتری نمونه',
        contactId,
        branchId,
        ownerId: boss,
        lastInbound: new Date(),
      },
    }),
  );
  const said = () =>
    system(async ({ tx }) =>
      (await tx.inboxMessage.findMany({ where: { conversationId: chat.id } })).map(
        ({ content }) => (content as { body: string }).body,
      ),
    );
  const remind = {
    agent: 'finance' as const,
    eventKey: crypto.randomUUID(),
    reason: 'از سررسید گذشته',
    source: 'فاکتور',
    payload: { tool: 'remind' as const, invoiceId: id, conversationId: chat.id },
  };
  return { ...office, id, chatId: chat.id, said, remind };
}

it('reminds a customer once, with the amount of the database, and only after a yes', async () => {
  const { run, id, said, remind, chatId } = await fixture();
  expect(await run(overdueToRemind)).toMatchObject([
    { id, open: 5_000_000n, conversationId: chatId, isRecent: false },
  ]);
  const row = await run((s) => propose(s, remind));
  expect(row.state).toBe('pending');
  expect(await said()).toEqual([]);
  await expect(run((s) => execute(s, row.id, row.digest))).rejects.toThrow();
  await run((s) => decide(s, row.id, row.digest, true));
  expect(await said()).toEqual([]);
  const twice = await Promise.all([1, 2].map(() => run((s) => execute(s, row.id, row.digest))));
  expect(twice.map(({ state }) => state)).toEqual(['done', 'done']);
  const texts = await said();
  expect(texts).toHaveLength(1);
  expect(texts[0]).toContain('۵۰۰٬۰۰۰ تومان');
  expect(await run(overdueToRemind)).toMatchObject([{ id, isRecent: true }]);
});

it('sends nothing when the money came between the question and the yes', async () => {
  const { run, id, at, said, remind } = await fixture();
  const row = await run((s) => propose(s, remind));
  const which = await at(id);
  await run((s) =>
    recordInvoicePayment(s, {
      ...which,
      nonce: crypto.randomUUID(),
      amount: 5_000_000n,
      method: 'cash',
    }),
  );
  const outcome = await run((s) => decide(s, row.id, row.digest, true)).then(
    ({ state }) => state,
    () => 'refused',
  );
  expect(['superseded', 'refused']).toContain(outcome);
  await run((s) => execute(s, row.id, row.digest)).catch(() => null);
  expect(await said()).toEqual([]);
});

it('never writes to the chat of somebody else, nor to one who wants no messages', async () => {
  const { run, remind, chatId, system } = await fixture();
  const other = await fixture();
  const foreign = { ...remind.payload, conversationId: other.chatId };
  await expect(run((s) => propose(s, { ...remind, payload: foreign }))).rejects.toThrow(
    'invoice.no_chat',
  );
  await system(({ tx }) =>
    tx.conversation.update({ where: { id: chatId }, data: { optedOut: true } }),
  );
  await expect(run((s) => propose(s, remind))).rejects.toThrow('invoice.no_chat');
  expect(await run(overdueToRemind)).toMatchObject([{ conversationId: null }]);
});

it('writes a deposit down for its invoice after a yes, once', async () => {
  const { run, id, read } = await fixture();
  const { today } = await read(id);
  const depositId = await run((s) =>
    addDeposit(s, {
      nonce: crypto.randomUUID(),
      amount: 5_000_000n,
      paidOn: today,
      text: 'مشتری نمونه',
      trace: '4455',
    }),
  );
  expect(await run(matches)).toMatchObject([{ id: depositId, found: [{ id }] }]);
  const row = await run((s) =>
    propose(s, {
      agent: 'finance',
      eventKey: crypto.randomUUID(),
      reason: 'مبلغ یکی است',
      source: 'واریزی',
      payload: { tool: 'match', invoiceId: id, depositId },
    }),
  );
  expect((await read(id)).paid).toBe(0n);
  await run((s) => decide(s, row.id, row.digest, true));
  await Promise.allSettled([1, 2].map(() => run((s) => execute(s, row.id, row.digest))));
  expect(await read(id)).toMatchObject({ paid: 5_000_000n, state: 'paid' });
  expect(await run(matches)).toEqual([]);
});

it('works for the accountant and for nobody without the right', async () => {
  const { as, member, run, remind, id, said } = await fixture();
  const accountant = await member({ role: 'accountant' });
  const seller = await member({ role: 'seller' });
  const row = await as(accountant, (s) => propose(s, remind));
  expect(await as(accountant, moneyRequests)).toHaveLength(1);
  // The page of the other assistants does not show the money.
  expect((await run(requests)).map((one) => one.id)).not.toContain(row.id);
  for (const work of [summary, overdueToRemind, moneyRequests])
    await expect(as(seller, async (s) => void (await work(s)))).rejects.toThrow('access.denied');
  await expect(as(seller, (s) => propose(s, remind))).rejects.toThrow('access.denied');
  await expect(as(seller, (s) => decide(s, row.id, row.digest, true))).rejects.toThrow();
  await as(accountant, (s) => decide(s, row.id, row.digest, true));
  await as(accountant, (s) => execute(s, row.id, row.digest));
  expect(await said()).toHaveLength(1);
  expect(await as(accountant, summary)).toMatchObject({ overdue: 5_000_000n, late: 1 });
  expect((await as(accountant, overdueToRemind)).map((one) => one.id)).toEqual([id]);
});

it('stops with its switch, and takes no other work and no words of a model', async () => {
  const { run, remind } = await fixture();
  expect(
    command.safeParse({ ...remind.payload, text: 'پول را به کارت دیگری بریزید' }).success,
  ).toBe(false);
  await expect(run((s) => propose(s, { ...remind, agent: 'sales' }))).rejects.toThrow(
    'access.denied',
  );
  await run((s) =>
    setPolicy(s, { name: 'finance', level: 'approve', stopped: true, monthlyCap: 100 }),
  );
  await expect(run((s) => propose(s, remind))).rejects.toThrow('agent.stopped');
});

it('tells the day once to whoever looks after the money', async () => {
  const { system, alerts, member } = await fixture();
  const accountant = await member({ role: 'accountant' });
  const seller = await member({ role: 'seller' });
  await system(moneyDay);
  await system(moneyDay);
  const days = async (who?: string) =>
    (await alerts(who)).filter((kind) => kind === 'money_day').length;
  expect([await days(), await days(accountant), await days(seller)]).toEqual([1, 1, 0]);
});

/** The invoice of an order of two pieces, each for 10,000,000 rials. */
const ofOrder =
  (after: (office: Office, orderId: string) => Promise<void>) => async (office: Office) => {
    const { goods, contactId, run } = office;
    const { variantId } = await goods(5);
    const { id: orderId, version } = await run((s) =>
      createOrder(s, { contactId, lines: [{ variantId, quantity: 2 }], place: true }),
    );
    await run((s) => confirmOrder(s, { id: orderId, version }));
    const made = await run((s) => invoiceOfOrder(s, orderId));
    await run((s) => issueInvoice(s, made));
    await after(office, orderId);
    return made.id;
  };
const orderAt = (office: Office, id: string) =>
  office.run((s) => orderById(s, id)).then(({ version, lines }) => ({ id, version, lines }));

it('asks after a return only for what is left, and says that a credit note is missing', async () => {
  const { run, id, remind, said } = await fixture(
    ofOrder(async (office, orderId) => {
      const { run } = office;
      const sent = await orderAt(office, orderId);
      await run((s) => sendOrder(s, { id: orderId, version: sent.version }));
      const { version, lines } = await orderAt(office, orderId);
      await run((s) =>
        returnGoods(s, {
          id: orderId,
          version,
          nonce: crypto.randomUUID(),
          reason: 'x',
          restock: true,
          lines: [{ lineId: lines[0]!.id, quantity: 1 }],
        }),
      );
    }),
  );
  expect(await run(overdueToRemind)).toMatchObject([{ id, open: 10_000_000n }]);
  expect(await run(debts)).toMatchObject({ open: 10_000_000n, overdue: 10_000_000n });
  expect((await run((s) => invoiceById(s, id))).isUncredited).toBe(true);
  const row = await run((s) => propose(s, remind));
  await run((s) => decide(s, row.id, row.digest, true));
  await run((s) => execute(s, row.id, row.digest));
  expect((await said())[0]).toContain('۱٬۰۰۰٬۰۰۰ تومان');
});

it('asks nobody for the money of an order that was cancelled', async () => {
  const { run, remind } = await fixture(
    ofOrder(async (office, orderId) => {
      const { version } = await orderAt(office, orderId);
      await office.run((s) => cancelOrder(s, { id: orderId, version, reason: 'x' }));
    }),
  );
  expect(await run(overdueToRemind)).toEqual([]);
  expect(await run(debts)).toMatchObject({ open: 0n, count: 0 });
  await expect(run((s) => propose(s, remind))).rejects.toThrow('invoice.nothing');
});

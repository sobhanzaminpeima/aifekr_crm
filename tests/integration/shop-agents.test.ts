import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { TenantScope } from '@/lib/db';
import { command, decide, execute, propose, requests, setPolicy } from '@/lib/agents/actions';
import { lookUp, orderPreview } from '@/lib/agents/shop-tools';
import { switchModule } from '@/lib/business/modules';
import { editVariants } from '@/lib/shop/catalog';
import { orderById, orders } from '@/lib/shop/orders';
import { connect, testDatabase } from '../support/database';
import { holding, newShop } from '../support/shop';

const db = testDatabase(6);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});

async function fixture() {
  const shop = await newShop(db, owner);
  const { as, boss } = shop;
  const goods = await shop.goods(4, {
    cost: 7_000_000n,
    options: [{ name: 'رنگ', values: ['کرم', 'مشکی'] }],
  });
  const contactId = (await shop.customer()).id;
  const run = <T>(fn: (s: TenantScope) => Promise<T>) => as(boss, fn);
  await run((s) =>
    setPolicy(s, { name: 'sales', level: 'approve', stopped: false, monthlyCap: 100 }),
  );
  const ask = (name: string, input: unknown, who = boss) =>
    as(who, (s) => lookUp(s, 'sales', name, input));
  const order = (more: object = {}) => ({
    agent: 'sales' as const,
    eventKey: crypto.randomUUID(),
    reason: 'مشتری خواست',
    source: 'گفت‌وگو',
    payload: {
      tool: 'order' as const,
      contactId,
      title: 'سفارش از گفت‌وگو',
      lines: [{ variantId: goods.variantId, quantity: 2 }],
      total: '20000000',
      ...more,
    },
  });
  return { ...shop, ...goods, contactId, run, ask, order };
}

it('finds goods, checks a variant and counts a cart, all from the database', async () => {
  const { ask, variantId, run, id: productId } = await fixture();
  const found = await ask('find_product', { text: 'آوا' });
  expect(found).toMatchObject({
    hasMore: false,
    products: [
      {
        productId,
        name: 'مانتو آوا',
        variants: [
          {
            variantId,
            title: 'مانتو آوا، کرم',
            available: true,
            price: { amount: '10000000', currency: 'IRR', text: '۱٬۰۰۰٬۰۰۰ تومان' },
          },
          { title: 'مانتو آوا، مشکی' },
        ],
      },
    ],
  });
  // What the goods have cost, and how many there are, is not for a conversation.
  expect(JSON.stringify(found)).not.toMatch(/7000000|"left"/);
  expect(await ask('check_variant', { variantId, quantity: 5 })).toMatchObject({
    available: true,
    isEnough: false,
  });
  expect(await ask('check_variant', { variantId: crypto.randomUUID() })).toEqual({ isSold: false });
  await run((s) => editVariants(s, { productId, changes: [{ variantId, price: 11_000_000n }] }));
  expect(await ask('build_cart', { lines: [{ variantId, quantity: 2 }] })).toMatchObject({
    total: { amount: '22000000' },
    lines: [{ isEnough: true, unitPrice: { amount: '11000000' } }],
  });
});

it('writes a draft only after a yes, and only at the price of the shop', async () => {
  const { run, order, variantId, shelf, id: productId } = await fixture();
  // A price has no place in the command, and a total that was made up is refused.
  expect(
    command.safeParse({ ...order().payload, lines: [{ variantId, quantity: 1, unitPrice: '10' }] })
      .success,
  ).toBe(false);
  await expect(run((s) => propose(s, order({ total: '10' })))).rejects.toThrow(
    'shop.price_changed',
  );
  const asked = await run((s) => propose(s, order()));
  expect(asked.state).toBe('pending');
  expect(await run((s) => orders(s))).toEqual([]);
  await expect(run((s) => execute(s, asked.id, asked.digest))).rejects.toThrow('access.denied');
  await run((s) => decide(s, asked.id, asked.digest, true));
  const done = await Promise.allSettled(
    [1, 2, 3].map(() => run((s) => execute(s, asked.id, asked.digest))),
  );
  expect(done.every((one) => one.status === 'fulfilled')).toBe(true);
  const [row, more] = await run((s) => orders(s));
  expect(more).toBeUndefined();
  expect(row).toMatchObject({ status: 'draft', channel: 'agent', total: 20_000_000n });
  expect((await run((s) => orderById(s, row!.id))).note).toBe('سفارش از گفت‌وگو');
  // Only a draft: it holds nothing, and nobody was asked for money.
  expect(await shelf(variantId)).toEqual(holding(4));

  const old = await run((s) => propose(s, order()));
  await run((s) => editVariants(s, { productId, changes: [{ variantId, price: 15_000_000n }] }));
  expect(await run((s) => requests(s))).toHaveLength(2);
  expect(await run((s) => orderPreview(s, order().payload))).toMatchObject({ isOld: true });
  expect((await run((s) => decide(s, old.id, old.digest, true))).state).toBe('superseded');
  expect(await run((s) => orders(s))).toHaveLength(1);
});

it('asks for the rights of the person, and is silent while it is stopped or the module is off', async () => {
  const { run, ask, member, order, as } = await fixture();
  const weak = await member({ role: 'custom', customActions: ['agent.view', 'agent.edit'] });
  await expect(ask('find_product', { text: 'آوا' }, weak)).rejects.toThrow('access.denied');
  await expect(as(weak, (s) => propose(s, order()))).rejects.toThrow('access.denied');
  for (const name of ['order', 'constructor', 'delete_product'])
    await expect(ask(name, {})).rejects.toThrow('not_found');
  await expect(ask('find_product', { text: 'آوا', businessId: 'x' })).rejects.toThrow();
  await run((s) => switchModule(s, { module: 'shop', isOn: false }));
  await expect(ask('find_product', { text: 'آوا' })).rejects.toThrow('module.off');
  await expect(run((s) => propose(s, order()))).rejects.toThrow('module.off');
  await run((s) => switchModule(s, { module: 'shop', isOn: true }));
  await run((s) => setPolicy(s, { name: 'all', level: 'approve', stopped: true, monthlyCap: 100 }));
  await expect(ask('find_product', { text: 'آوا' })).rejects.toThrow('agent.stopped');
  await expect(run((s) => propose(s, order()))).rejects.toThrow('agent.stopped');
});

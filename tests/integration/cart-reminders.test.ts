import type { Client } from 'pg';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { newToken } from '@/lib/accounts/token';
import { configure } from '@/lib/shop/store';
import { adjust, checkout, choice, reminderChoice } from '@/lib/shop/web-cart';
import { CART_REMINDER, remindCart, stopped } from '@/lib/shop/cart-reminders';
import { connect, testDatabase } from '../support/database';
import { newShop } from '../support/shop';

const clock = vi.hoisted(() => ({ now: '' }));
vi.mock('@/lib/db', async (orig) => {
  const real = await orig<typeof import('@/lib/db')>();
  return {
    ...real,
    databaseNow: (tx: Parameters<typeof real.databaseNow>[0]) =>
      clock.now ? Promise.resolve(new Date(clock.now)) : real.databaseNow(tx),
  };
});
const db = testDatabase(6);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterEach(() => {
  clock.now = '';
  vi.unstubAllEnvs();
});
afterAll(async () => {
  await db.close();
  await owner.end();
});
const start = { mode: 'start', consent: 'yes', phone: '09121234567' } as const;
async function basket() {
  const a = await newShop(db, owner);
  const address = { host: '', slug: a.businessId };
  await a.as(a.boss, (s) =>
    configure(s, {
      slug: a.businessId,
      name: 'آوا',
      branchId: a.branchId,
      theme: 'simple',
      intro: '',
      keywords: '',
      enabled: true,
      domain: '',
      version: 0,
    }),
  );
  const token = newToken();
  const { variantId } = await a.goods(4);
  const change = (version: number, delta: number) =>
    a.system((s) => adjust(s, address, token, variantId, delta, version), 'store');
  await change(0, 1);
  const read = () => a.system((s) => s.tx.cart.findFirstOrThrow());
  const opt = (version: number, key = token) =>
    a.system((s) => reminderChoice(s, address, key, version, start), 'store');
  const run = ({ id, version }: { id: string; version: number }) =>
    a.system((s) => remindCart(s, { id, version }), 'worker');
  const jobs = () =>
    a.system((s) => s.tx.outboxEvent.findMany({ where: { topic: CART_REMINDER } }));
  return { ...a, token, address, read, change, opt, run, jobs, initial: await read() };
}
it('requires explicit consent from this browser and honors cancellation even from an older tab', async () => {
  const a = await basket();
  const { version } = a.initial;
  expect(choice.safeParse({ mode: 'start', phone: start.phone }).success).toBe(false);
  await expect(a.opt(version, newToken())).rejects.toThrow('not_found');
  await expect(
    a.system(
      (s) => reminderChoice(s, a.address, a.token, version, { ...start, phone: '02112345678' }),
      'store',
    ),
  ).rejects.toThrow();
  await a.run(a.initial);
  expect(await a.jobs()).toHaveLength(0);
  expect(await a.read()).toMatchObject({ ...stopped, reminded: 0 });
  await a.opt(version);
  const active = await a.read();
  expect((await a.jobs()).map((j) => j.payload)).toEqual([
    { id: active.id, version: active.version },
  ]);
  await a.change(active.version, 1);
  const changed = await a.read();
  await a.system(
    (s) => reminderChoice(s, a.address, a.token, active.version, { mode: 'stop' }),
    'store',
  );
  clock.now = '2036-01-02T06:00:00Z';
  await a.run(changed);
  expect(await a.read()).toMatchObject({ ...stopped, reminded: 0 });
});
it('delays after edits, defers at 21 Tehran time and delivers once at 09 under concurrent retries', async () => {
  const a = await basket();
  const b = await basket();
  clock.now = '2036-01-01T14:30:00Z';
  await a.opt(a.initial.version);
  const first = await a.read();
  clock.now = '2036-01-01T15:30:00Z';
  await a.change(first.version, 1);
  const active = await a.read();
  expect(active.remindAt).toEqual(new Date('2036-01-01T17:30:00Z'));
  clock.now = '2036-01-01T17:30:00Z';
  await a.run(first);
  expect((await a.read()).version).toBe(active.version);
  await a.run(active);
  const next = await a.read();
  expect(next).toMatchObject({ reminded: 0, remindAt: new Date('2036-01-02T05:30:00Z') });
  clock.now = '2036-01-02T05:30:00Z';
  await b.run(next);
  await expect(
    a.system((s) => remindCart(s, { id: next.id, version: next.version }), 'store'),
  ).rejects.toThrow('access.denied');
  expect((await a.read()).reminded).toBe(0);
  await Promise.all([a.run(next), a.run(next)]);
  const sent = await a.read();
  expect(sent).toMatchObject({ ...stopped, reminded: 1, draft: { reminder: expect.any(String) } });
  await expect(a.opt(sent.version)).rejects.toThrow('crm.conflict');
});
it.each(['empty', 'checkout'])('cancels pending reminders on %s', async (mode) => {
  vi.stubEnv('CRM_SHOWCASE', 'on');
  const a = await basket();
  await a.opt(a.initial.version);
  const active = await a.read();
  if (mode === 'empty') await a.change(active.version, -1);
  else
    await a.system(
      (s) =>
        checkout(s, a.address, a.token, {
          version: active.version,
          route: 'pickup',
          total: 10000000n,
          recipient: { name: 'نمونه', phone: start.phone },
        }),
      'store',
    );
  clock.now = '2036-01-02T06:00:00Z';
  await a.run(active);
  expect(await a.read()).toMatchObject({ ...stopped, reminded: 0 });
});

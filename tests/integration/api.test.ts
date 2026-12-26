import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { answer, type Asked } from '@/lib/api/answer';
import { createKey, revokeKey } from '@/lib/api/keys';
import type { Scope } from '@/lib/api/scopes';
import {
  addEndpoint,
  changeEndpoint,
  deliver,
  endpoints,
  post,
  resendAll,
  resendDelivery,
  RETRIES,
  verifies,
  type Post,
  type Sent,
} from '@/lib/api/webhooks';
import { createContact } from '@/lib/crm/contacts';
import { connect, testDatabase } from '../support/database';
import { newOffice, proofOf, type Office } from '../support/invoice';
import { inBusiness } from '../support/members';
import { pump } from '../support/pump';

const db = testDatabase(8);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});

const newKey = (office: Office, scopes: Scope[], more: { isTest?: boolean; by?: string } = {}) => {
  const by = more.by ?? office.boss;
  return office.as(by, (s) =>
    createKey(s, { name: 'کلید', scopes, isTest: more.isTest ?? false, days: 30 }, proofOf(by)),
  );
};
let caller = 0;
const ask = (key: string, method: string, path: string, more: Partial<Asked> = {}) =>
  answer(db, {
    method,
    path,
    query: new URLSearchParams(),
    authorization: `Bearer ${key}`,
    idempotencyKey: null,
    body: null,
    address: `198.51.100.${(caller += 1)}`,
    ...more,
  });
const setLimit = (office: Office, value: number) =>
  inBusiness(owner, office.businessId, () =>
    owner.query(
      `insert into "SubscriptionLimit" ("businessId", name, value) values ($1, 'api_calls', $2)`,
      [office.businessId, value],
    ),
  );

it('a key does only what its scopes say, and only in its own business', async () => {
  const [mine, other] = [await newOffice(db, owner), await newOffice(db, owner)];
  const { key } = await newKey(mine, ['customers.read', 'customers.write']);
  const list = await ask(key, 'GET', 'customers');
  expect(list).toMatchObject({ status: 200, body: { data: [{ id: mine.contactId }], next: null } });
  expect(await ask(key, 'GET', `customers/${other.contactId}`)).toMatchObject({ status: 404 });
  for (const path of ['deals', 'tasks', 'products', 'orders', 'invoices'])
    expect(await ask(key, 'GET', path)).toMatchObject({
      status: 422,
      body: { error: { code: 'api.scope' } },
    });
  expect(await ask(key, 'POST', 'orders', { idempotencyKey: 'a'.repeat(8) })).toMatchObject({
    body: { error: { code: 'api.scope' } },
  });
  // An id of another business in the body finds nothing either.
  const deals = await newKey(mine, ['tasks.write']);
  const strange = await ask(deals.key, 'POST', 'tasks', {
    idempotencyKey: 'task-0001',
    body: { title: 'x', customerId: other.contactId, dueAt: new Date().toISOString() },
  });
  expect(strange.status).toBe(404);
  expect(await ask(key, 'GET', 'nothing')).toMatchObject({ status: 404 });
  expect(await ask(key, 'DELETE', `customers/${mine.contactId}`)).toMatchObject({ status: 405 });
  expect(await ask(key, 'GET', 'me')).toMatchObject({
    body: { data: { business: { id: mine.businessId }, test: false } },
  });
});

it('a key has never more rights than its person, and dies with them', async () => {
  const office = await newOffice(db, owner);
  const seller = await office.member({ role: 'seller' });
  await expect(newKey(office, ['customers.read'], { by: seller })).rejects.toThrow('access.denied');
  const manager = await office.member({ role: 'manager' });
  const { key } = await newKey(office, ['customers.read'], { by: manager });
  expect((await ask(key, 'GET', 'customers')).status).toBe(200);
  // The person becomes a seller, who sees only the own customers.
  await inBusiness(owner, office.businessId, () =>
    owner.query(
      `update "Membership" set role = 'seller', "recordScope" = 'own' where "userId" = $1`,
      [manager],
    ),
  );
  expect(await ask(key, 'GET', 'customers')).toMatchObject({ status: 200, body: { data: [] } });
  await inBusiness(owner, office.businessId, () =>
    owner.query(`update "Membership" set status = 'inactive' where "userId" = $1`, [manager]),
  );
  expect((await ask(key, 'GET', 'customers')).status).toBe(403);
  await office.run(async (s) => revokeKey(s, (await s.tx.apiKey.findFirstOrThrow()).id));
  expect((await ask(key, 'GET', 'customers')).status).toBe(401);
});

it('the same idempotency key has one effect, also at the same moment', async () => {
  const office = await newOffice(db, owner);
  const { key } = await newKey(office, ['customers.read', 'customers.write']);
  const body = { name: 'مشتری تازه', phones: ['09121112233'] };
  const send = (idempotencyKey: string | null, more: object = {}) =>
    ask(key, 'POST', 'customers', { idempotencyKey, body: { ...body, ...more } });
  const all = await Promise.all(Array.from({ length: 5 }, () => send('order-4711')));
  expect(new Set(all.map((one) => JSON.stringify(one.body))).size).toBe(1);
  expect(all[0]).toMatchObject({ status: 201, body: { data: { phones: ['+989121112233'] } } });
  const count = () => office.run((s) => s.tx.contact.count());
  expect(await count()).toBe(2);
  expect(await send('order-4711', { name: 'دیگری' })).toMatchObject({
    status: 409,
    body: { error: { code: 'idempotency.other_request' } },
  });
  expect((await send(null)).body).toEqual({ error: { code: 'idempotency.missing' } });
  expect(await send('order-4712', { wrong: 1 })).toMatchObject({ status: 422 });
  expect(await count()).toBe(2);
});

it('a test key shows the answer and leaves nothing behind', async () => {
  const office = await newOffice(db, owner);
  const { key } = await newKey(office, ['customers.read', 'customers.write'], { isTest: true });
  await office.run((s) =>
    addEndpoint(s, { url, events: ['customer.created'] }, proofOf(office.boss)),
  );
  expect(key).toMatch(/^crm_test_/);
  const made = await ask(key, 'POST', 'customers', {
    idempotencyKey: 'try-00001',
    body: { name: 'آزمایش' },
  });
  expect(made).toMatchObject({
    status: 201,
    headers: { 'X-Test-Mode': 'true' },
    body: { data: { name: 'آزمایش' } },
  });
  expect(await office.run((s) => s.tx.contact.count())).toBe(1);
  expect(await office.run((s) => s.tx.outboxEvent.count())).toBe(0);
});

it('all keys together keep to the number of the plan, and one key to its minute', async () => {
  const office = await newOffice(db, owner);
  const [one, two] = [
    await newKey(office, ['customers.read']),
    await newKey(office, ['customers.read']),
  ];
  await setLimit(office, 3);
  const codes = [];
  for (const { key } of [one, two, one, two, one])
    codes.push((await ask(key, 'GET', 'customers')).status);
  expect(codes).toEqual([200, 200, 200, 429, 429]);

  // At the same moment there is still room for three only.
  const busy = await newOffice(db, owner);
  const third = await newKey(busy, ['customers.read']);
  await setLimit(busy, 3);
  const all = await Promise.all(
    Array.from({ length: 8 }, () => ask(third.key, 'GET', 'customers')),
  );
  expect(all.filter(({ status }) => status === 200)).toHaveLength(3);

  const second = await newOffice(db, owner);
  const { key } = await newKey(second, ['customers.read']);
  const answers = [];
  for (let n = 0; n < 122; n += 1) answers.push(await ask(key, 'GET', 'me'));
  expect(answers.filter(({ status }) => status === 200)).toHaveLength(120);
  expect(answers.at(-1)).toMatchObject({ status: 429, body: { error: { code: 'rate' } } });

  const free = await newOffice(db, owner);
  await setLimit(free, 0);
  await expect(newKey(free, ['customers.read'])).rejects.toThrow('plan.no_api');
});

it('a wrong key is told nothing, and cannot be tried for ever', async () => {
  const wrong = `crm_live_${'x'.repeat(43)}`;
  const codes = [];
  for (let n = 0; n < 32; n += 1)
    codes.push((await ask(wrong, 'GET', 'customers', { address: '203.0.113.9' })).status);
  expect([codes[0], codes.at(-1)]).toEqual([401, 429]);
  expect((await ask('x', 'GET', 'customers', { authorization: null })).status).toBe(401);
});

it('pages have an end and no double rows', async () => {
  const office = await newOffice(db, owner);
  for (let n = 0; n < 4; n += 1)
    await office.run((s) => createContact(s, { name: `c${n}`, branchId: office.branchId }));
  const { key } = await newKey(office, ['customers.read']);
  const seen: string[] = [];
  let after: string | null = null;
  do {
    const { body } = await ask(key, 'GET', 'customers', {
      query: new URLSearchParams({ limit: '2', ...(after ? { after } : {}) }),
    });
    const found = body as { data: { id: string }[]; next: string | null };
    seen.push(...found.data.map(({ id }) => id));
    after = found.next;
  } while (after);
  expect([seen.length, new Set(seen).size]).toEqual([5, 5]);
});

const url = 'https://receiver.example.com/crm';
type Call = Parameters<Post>[1] & { url: string };
/** A receiver that can be down, and what it has heard. */
function receiver() {
  const calls: Call[] = [];
  let next: Sent = { code: 200 };
  const send: Post = async (to, init) => {
    calls.push({ ...init, url: to });
    return next;
  };
  return { calls, send, answers: (with_: Sent) => void (next = with_) };
}
async function hooked() {
  const office = await newOffice(db, owner);
  const { secret } = await office.run((s) =>
    addEndpoint(s, { url, events: ['customer.created'] }, proofOf(office.boss)),
  );
  const waiting = () =>
    office.run((s) => s.tx.webhookDelivery.findMany({ orderBy: { id: 'asc' } }));
  const due = () =>
    inBusiness(owner, office.businessId, () =>
      owner.query(`update "WebhookDelivery" set "nextAt" = now() where "nextAt" is not null`),
    );
  const signal = new AbortController().signal;
  const go = (id: string, send: Post) => deliver(office.system, id, signal, send);
  /** Plans the deliveries. The sending itself is done by the test. */
  const plan = async () => {
    const { planDeliveries } = await import('@/lib/api/webhooks');
    const { happened } = await import('@/lib/events');
    const events = await office.run((s) =>
      s.tx.outboxEvent.findMany({ where: { topic: 'event.happened' } }),
    );
    for (const { payload } of events)
      await office.system((s) => planDeliveries(s, happened.parse(payload)));
  };
  const happens = () =>
    office.run((s) => createContact(s, { name: 'محرمانه', branchId: office.branchId }));
  return { ...office, secret, waiting, due, go, plan, happens };
}

it('a receiver that is down gets the event later, signed, with the same number', async () => {
  const office = await hooked();
  await office.happens();
  await office.plan();
  await office.plan();
  const all = await office.waiting();
  expect(all).toHaveLength(1);
  const { id } = all[0]!;
  const { calls, send, answers } = receiver();
  answers({ problem: 'unreachable' });
  await office.go(id, send);
  // Too early: nothing is sent.
  await office.go(id, send);
  expect(calls).toHaveLength(1);
  const [first] = await office.waiting();
  expect(first).toMatchObject({ state: 'waiting', attempts: 1, problem: 'unreachable' });
  const wait = first!.nextAt!.getTime() - Date.now();
  expect(Math.abs(wait - RETRIES[0])).toBeLessThan(5000);
  await office.due();
  answers({ code: 503 });
  await office.go(id, send);
  await office.due();
  answers({ code: 204 });
  await office.go(id, send);
  await office.go(id, send);
  expect((await office.waiting())[0]).toMatchObject({ state: 'sent', attempts: 3, code: 204 });
  expect(calls).toHaveLength(3);
  expect(new Set(calls.map(({ headers }) => headers['x-crm-delivery']))).toEqual(new Set([id]));

  const { headers, body } = calls[2]!;
  const signed = headers['x-crm-signature']!;
  const now = new Date();
  expect(verifies(signed, office.secret, body, now)).toBe(true);
  expect(verifies(signed, office.secret, body + ' ', now)).toBe(false);
  expect(verifies(signed, 'whsec_other', body, now)).toBe(false);
  expect(verifies(signed, office.secret, body, new Date(now.getTime() + 600_000))).toBe(false);
  // Nothing personal leaves with it.
  expect(body).not.toContain('محرمانه');
  expect(Object.keys(JSON.parse(body))).toEqual(['id', 'type', 'createdAt', 'data']);
});

it('after three days it stops, says so, and can be sent again by hand', async () => {
  expect(RETRIES.reduce((sum, wait) => sum + wait, 0) / 3_600_000).toBeGreaterThan(68);
  const office = await hooked();
  await office.happens();
  await office.plan();
  const { id } = (await office.waiting())[0]!;
  const { calls, send, answers } = receiver();
  answers({ code: 500 });
  /** So long ago the address stopped answering. */
  const downFor = (hours: number) =>
    inBusiness(owner, office.businessId, () =>
      owner.query(
        `update "WebhookEndpoint" set "failingSince" = now() - make_interval(hours => $1)`,
        [hours],
      ),
    );
  for (let n = 0; n <= RETRIES.length; n += 1) {
    if (n === RETRIES.length) await downFor(68);
    await office.go(id, send);
    await office.due();
  }
  expect(calls).toHaveLength(RETRIES.length + 1);
  expect((await office.waiting())[0]).toMatchObject({ state: 'failed', nextAt: null });
  const [endpoint] = await office.run(endpoints);
  expect(endpoint).toMatchObject({ enabled: false, offReason: 'failing' });
  expect(await office.alerts()).toContain('webhook_off');
  await expect(office.run((s) => resendDelivery(s, id))).rejects.toThrow('api.off');
  await office.run((s) =>
    changeEndpoint(s, { id: endpoint!.id, version: endpoint!.version, to: 'on' }),
  );
  await office.run((s) => resendDelivery(s, id));
  answers({ code: 200 });
  await office.go(id, send);
  expect((await office.waiting())[0]).toMatchObject({ state: 'sent' });
});

it('what an address misses after it was switched off is kept, and goes out with one press', async () => {
  const office = await hooked();
  const off = (reason: string | null) =>
    inBusiness(owner, office.businessId, () =>
      owner.query(
        `update "WebhookEndpoint" set enabled = false, "offReason" = $1,
           "failingSince" = now() - interval '4 days'`,
        [reason],
      ),
    );
  // Whoever switches it off by hand wants nothing.
  await off(null);
  await office.happens();
  await office.plan();
  expect(await office.waiting()).toHaveLength(0);
  await off('failing');
  await office.happens();
  await office.plan();
  const missed = await office.waiting();
  expect(missed.length).toBeGreaterThan(0);
  expect(new Set(missed.map(({ state, problem }) => `${state} ${problem}`))).toEqual(
    new Set(['failed off']),
  );
  const [endpoint] = await office.run(endpoints);
  expect(endpoint!._count.deliveries).toBe(missed.length);
  await expect(office.run((s) => resendAll(s, endpoint!.id))).rejects.toThrow('api.off');
  await office.run((s) =>
    changeEndpoint(s, { id: endpoint!.id, version: endpoint!.version, to: 'on' }),
  );
  expect(await office.run((s) => resendAll(s, endpoint!.id))).toBe(missed.length);
  const { calls, send, answers } = receiver();
  answers({ code: 200 });
  for (const { id } of missed) await office.go(id, send);
  expect(calls).toHaveLength(missed.length);
  expect(await office.run((s) => resendAll(s, endpoint!.id))).toBe(0);
});

it('one event that fails to the end does not switch a working address off', async () => {
  const office = await hooked();
  await office.happens();
  await office.plan();
  const { id } = (await office.waiting())[0]!;
  const { send, answers } = receiver();
  answers({ code: 500 });
  for (let n = 0; n <= RETRIES.length; n += 1) {
    await office.go(id, send);
    await office.due();
  }
  expect((await office.waiting())[0]).toMatchObject({ state: 'failed' });
  expect((await office.run(endpoints))[0]).toMatchObject({ enabled: true });
});

it('says how long to wait for the next day, and refuses a day that does not exist', async () => {
  const office = await newOffice(db, owner);
  const { key } = await newKey(office, ['tasks.write']);
  const wrong = await ask(key, 'POST', 'tasks', {
    idempotencyKey: 'b'.repeat(8),
    body: { title: 'x', customerId: office.contactId, dueAt: '0000-01-01T00:00:00Z' },
  });
  expect(wrong).toMatchObject({ status: 422, body: { error: { fields: ['dueAt'] } } });
  await setLimit(office, 1);
  const { status, headers } = await ask(key, 'GET', 'me');
  expect(status).toBe(429);
  const wait = Number(headers?.['Retry-After']);
  expect(wait).toBeGreaterThan(0);
  expect(wait).toBeLessThanOrEqual(86_400);
});

it('no address inside our network is ever called', async () => {
  const office = await newOffice(db, owner);
  for (const bad of [
    'http://receiver.example.com/',
    'https://127.0.0.1/',
    'https://localhost/',
    'https://[::1]/',
    'https://user:pass@example.com/',
    'https://example.com:8443/',
  ])
    await expect(
      office.run((s) => addEndpoint(s, { url: bad, events: ['deal.won'] }, proofOf(office.boss))),
    ).rejects.toThrow('api.address');
  const signal = AbortSignal.timeout(3000);
  expect(await post('https://127.0.0.1/', { headers: {}, body: '', signal })).toEqual({
    problem: 'address',
  });
});

it('the worker plans and tries the deliveries of an event', async () => {
  const office = await hooked();
  // This name exists nowhere, so nothing leaves the computer.
  await inBusiness(owner, office.businessId, () =>
    owner.query(`update "WebhookEndpoint" set url = 'https://receiver.invalid/'`),
  );
  await office.happens();
  await pump(db, owner, office.businessId);
  expect((await office.waiting())[0]).toMatchObject({
    state: 'waiting',
    attempts: 1,
    problem: 'unreachable',
  });
});

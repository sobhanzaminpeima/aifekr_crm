import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readAccount, reportPayment } from '@/lib/resellers/account';
import { openPartnerDatabase, type PartnerDatabase, type PartnerRole } from '@/lib/db';
import {
  proofLine,
  proveDomain,
  readBrand,
  saveBrand,
  seesLine,
  setDomain,
} from '@/lib/resellers/brand';
import {
  answerTalk,
  audienceOf,
  listMailings,
  partnerThread,
  partnerThreads,
  planMailing,
  sendBatch,
  startTalk,
  stopMailing,
} from '@/lib/resellers/messages';
import { partnerProofOf } from '@/lib/resellers/roles';
import { connect, urls } from '../support/database';
import { inBusiness } from '../support/members';
import { newClient, newReseller, type TestReseller } from '../support/reseller';

let owner: Client;
let app: Client;
let db: PartnerDatabase;
let mine: TestReseller;
let other: TestReseller;

beforeAll(async () => {
  [owner, app] = [await connect('owner'), await connect('app')];
  db = openPartnerDatabase(urls.partner);
  [mine, other] = [await newReseller(owner, db), await newReseller(owner, db)];
});
afterAll(async () => {
  await db?.close();
  for (const one of [owner, app]) await one?.end();
});

const id = () => crypto.randomUUID();
const proofFor = (one: TestReseller, role: PartnerRole = 'owner') =>
  partnerProofOf({ userId: one.people[role].userId, provedNow: true });
const face = (name: string) => ({
  name,
  colour: '',
  senderLine: '',
  supportPhone: '',
  supportEmail: '',
  chatLine: '',
  careOff: [],
});

describe('conversations of a reseller', () => {
  it('are seen by this reseller only, and begin once for each id', async () => {
    const { businessId } = await newClient(owner, mine.id);
    const thread = id();
    const input = { id: thread, businessId, subject: 'A question', text: 'Hello', file: null };
    await mine.as('sales', (s) => startTalk(s, input));
    await mine.as('sales', (s) => startTalk(s, input));
    const found = await mine.as('support', (s) => partnerThread(s, thread));
    expect(found.mine).toBe('us');
    expect(found.messages.map(({ side, text }) => [side, text])).toEqual([['us', 'Hello']]);
    const listed = await mine.as('support', (s) => partnerThreads(s, 'businesses'));
    expect(listed.rows.map((row) => row.id)).toContain(thread);

    const theirs = await other.as('owner', (s) => partnerThreads(s, 'businesses'));
    expect(theirs.rows).toEqual([]);
    const no = { code: 'not_found' };
    await expect(other.as('owner', (s) => partnerThread(s, thread))).rejects.toMatchObject(no);
    await expect(
      other.as('owner', (s) => answerTalk(s, thread, { text: 'x', file: null })),
    ).rejects.toMatchObject(no);
    await expect(
      other.as('owner', (s) => startTalk(s, { ...input, id: id() })),
    ).rejects.toMatchObject(no);
  });

  it('with us are marked as the other side, and are closed to the finance role', async () => {
    const thread = id();
    const input = { id: thread, businessId: null, subject: 'For you', text: 'Hi', file: null };
    await mine.as('owner', (s) => startTalk(s, input));
    const { messages, mine: side } = await mine.as('owner', (s) => partnerThread(s, thread));
    expect([side, messages[0]!.side]).toEqual(['them', 'them']);
    await expect(mine.as('finance', (s) => partnerThreads(s, 'platform'))).rejects.toMatchObject({
      code: 'access.denied',
    });
  });
});

describe('a message to many businesses', () => {
  it('reaches each business of this reseller exactly once, also when batches run together', async () => {
    const one = await newReseller(owner, db);
    const clients = [];
    for (let i = 0; i < 25; i++) clients.push((await newClient(owner, one.id)).businessId);
    const to = await one.as('owner', (s) => audienceOf(s, ''));
    expect(to.map((row) => row.id).toSorted()).toEqual(clients.toSorted());
    const mail = { id: id(), title: 'News', text: 'Something', subscription: '' as const };
    const plan = (typed: string, proof = proofFor(one)) =>
      one.as('owner', (s) => planMailing(s, { ...mail, typed }, proof));
    await expect(plan('24')).rejects.toMatchObject({ code: 'mass.typed' });
    await expect(
      one.as('owner', (s) => planMailing(s, { ...mail, typed: '25' })),
    ).rejects.toMatchObject({ code: 'proof.needed' });
    await plan('25');
    await plan('25');
    const batch = () => one.as('owner', (s) => sendBatch(s, mail.id));
    await Promise.all([batch(), batch()]);
    while (await batch());
    const { rows } = await one.as('owner', (s) => partnerThreads(s, 'businesses'));
    expect(rows.map((row) => row.forBusinessId).toSorted()).toEqual(clients.toSorted());
    const [state] = await one.as('owner', (s) => listMailings(s.tx));
    expect(state).toMatchObject({
      state: 'done',
      total: 25,
      sent: 25,
      skipped: 0,
      waiting: 0,
      read: 0,
    });
  });

  it('leaves out who has moved away, and sends nothing after a stop', async () => {
    const one = await newReseller(owner, db);
    const [stays, goes] = [await newClient(owner, one.id), await newClient(owner, one.id)];
    const plan = async () => {
      const mail = { id: id(), title: 'News', text: 'x', subscription: '' as const, typed: '2' };
      return one.as('owner', (s) => planMailing(s, mail, proofFor(one)));
    };
    const [first, second] = [await plan(), await plan()];
    await one.as('owner', (s) => stopMailing(s, second));
    await inBusiness(owner, goes.businessId, () =>
      owner.query('update "Business" set "resellerId" = null where id = $1', [goes.businessId]),
    );
    for (const mail of [first, second])
      expect(await one.as('owner', (s) => sendBatch(s, mail))).toBe(false);
    const { rows } = await one.as('owner', (s) => partnerThreads(s, 'businesses'));
    expect(rows.map((row) => row.forBusinessId)).toEqual([stays.businessId]);
    const list = await one.as('owner', (s) => listMailings(s.tx));
    expect(list.map(({ state, sent, skipped }) => [state, sent, skipped])).toEqual([
      ['stopped', 0, 0],
      ['done', 1, 1],
    ]);
  });
});

describe('a reported payment', () => {
  it('waits for us, once for each reference, and does not change the balance', async () => {
    const report = (reference: string, role: PartnerRole = 'finance') =>
      mine.as(role, (s) => reportPayment(s, { amount: 5_000n, reference }));
    const before = await mine.as('finance', readAccount);
    await expect(report('7788', 'sales')).rejects.toMatchObject({ code: 'access.denied' });
    await expect(report('77')).rejects.toMatchObject({ code: 'partner.reference' });
    const both = await Promise.allSettled([report('7788'), report('7788')]);
    expect(both.map(({ status }) => status).toSorted()).toEqual(['fulfilled', 'rejected']);
    await expect(report('7788')).rejects.toMatchObject({ code: 'partner.reference_used' });
    await other.as('finance', (s) => reportPayment(s, { amount: 1n, reference: '7788' }));
    const after = await mine.as('finance', readAccount);
    expect(after.payments.map(({ status, amount }) => [status, amount])).toEqual([
      ['reported', 5_000n],
    ]);
    expect(after.account.balance).toBe(before.account.balance);
  });
});

describe('the brand', () => {
  it('refuses our name and colours that cannot be read, and belongs to the owner', async () => {
    const save = (input: Partial<ReturnType<typeof face>>, role: PartnerRole = 'owner') =>
      mine.as(role, (s) => saveBrand(s, { ...face('Shop help'), ...input }));
    for (const name of ['AI Fekr', 'ai-fekr plus', 'AIFekr'])
      await expect(save({ name }), name).rejects.toMatchObject({ code: 'brand.ours' });
    await expect(save({ colour: '#ffff99' })).rejects.toThrow(/brand\.colour_/);
    await expect(save({ chatLine: 'http://x' })).rejects.toMatchObject({ code: 'brand.chatLine' });
    await expect(save({}, 'sales')).rejects.toMatchObject({ code: 'access.denied' });
    await save({});
    expect(await mine.as('sales', readBrand)).toMatchObject({ name: 'Shop help' });
  });

  it('has a domain only after the line was seen, and one reseller at a time', async () => {
    const domain = `crm.${id()}.ir`;
    const begin = async (one: TestReseller) => {
      await one.as('owner', (s) => saveBrand(s, face('Brand')));
      await one.as('owner', (s) => setDomain(s, `https://${domain.toUpperCase()}/`, proofFor(one)));
      const brand = await one.as('owner', readBrand);
      expect(brand).toMatchObject({ domain, domainProvedAt: null });
      return { domain, token: brand!.domainToken! };
    };
    const [a, b] = [await begin(mine), await begin(other)];
    expect(a.token).not.toBe(b.token);
    const { name, value } = proofLine(a.domain, a.token);
    const dns = async (asked: string) => (asked === name ? ['v=spf1', value] : []);
    expect(await seesLine(a.domain, a.token, dns)).toBe(true);
    expect(await seesLine(b.domain, b.token, dns)).toBe(false);

    await expect(mine.as('owner', (s) => proveDomain(s, a))).rejects.toMatchObject({
      code: 'proof.needed',
    });
    // A token that was seen before the domain was written again counts no more.
    await expect(
      mine.as('owner', (s) => proveDomain(s, { ...a, token: b.token }, proofFor(mine))),
    ).rejects.toMatchObject({ code: 'brand.changed' });
    await mine.as('owner', (s) => proveDomain(s, a, proofFor(mine)));
    await expect(
      other.as('owner', (s) => proveDomain(s, b, proofFor(other))),
    ).rejects.toMatchObject({ code: 'brand.domain_taken' });
    const { rows } = await app.query('select "resellerId"::text as id from brand_of($1)', [domain]);
    expect(rows).toEqual([{ id: mine.id }]);
    await mine.as('owner', (s) => setDomain(s, domain, proofFor(mine)));
    expect((await mine.as('owner', readBrand))!.domainProvedAt).toBeNull();
  });
});

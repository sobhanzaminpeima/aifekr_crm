import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { supportContact } from '@/lib/announcements/contact';
import { billingOverview, choosePlan, preview } from '@/lib/billing/plan';
import {
  openDatabase,
  openPartnerDatabase,
  type Database,
  type PartnerDatabase,
  type TenantScope,
} from '@/lib/db';
import {
  answerProvider,
  newsForOwner,
  readInbox,
  readTalk,
  writeToProvider,
} from '@/lib/resellers/inbox';
import { partnerThread, startTalk } from '@/lib/resellers/messages';
import { addressFor } from '@/lib/resellers/provider';
import { connect, urls } from '../support/database';
import { inBusiness, newMember } from '../support/members';
import { asPlatform, newClient, newReseller, type TestReseller } from '../support/reseller';

let owner: Client;
let db: Database;
let partners: PartnerDatabase;
let mine: TestReseller;
let client: { businessId: string; boss: string };

beforeAll(async () => {
  owner = await connect('owner');
  db = openDatabase(urls.app);
  partners = openPartnerDatabase(urls.partner);
  mine = await newReseller(owner, partners);
  client = await newClient(owner, mine.id);
  await asPlatform(owner, () =>
    owner.query(
      `insert into "ResellerBrand" ("resellerId", name, "supportPhone", domain, "domainToken", "domainProvedAt", "updatedAt")
       values ($1, 'Sunny', '+982112345678', 'crm.sunny-provider.ir', 'x', now(), now())`,
      [mine.id],
    ),
  );
});
afterAll(async () => {
  await partners.close();
  await db.close();
  await owner.end();
});

const id = () => crypto.randomUUID();
const as = <T>(
  one: { businessId: string; boss: string },
  fn: (s: TenantScope) => Promise<T>,
  user = one.boss,
) => db.withTenant({ businessId: one.businessId, actor: { type: 'user', id: user } }, fn);
const code = (name: string) => ({ code: name });

describe('a customer of a reseller', () => {
  it('sees the contact and the address of its reseller, and no price of ours', async () => {
    expect(await as(client, supportContact)).toEqual({ phone: '+982112345678', email: null });
    expect(await as(client, (s) => addressFor(s, '/pay/x'))).toMatch(
      /^https?:\/\/crm\.sunny-provider\.ir\/pay\/x$/,
    );
    const { items, canTry } = await as(client, billingOverview);
    expect([items, canTry]).toEqual([[], false]);
    const { rows } = await owner.query(
      `select x.id::text from "PlanPrice" x join "Plan" p on p.id = x."planId"
       where p.code = 'basic' and x.region = 'iran' and x.period = 'month' limit 1`,
    );
    const refused = code('billing.from_provider');
    await expect(as(client, (s) => preview(s, rows[0].id))).rejects.toMatchObject(refused);
    await expect(as(client, (s) => choosePlan(s, rows[0].id))).rejects.toMatchObject(refused);
  });

  it('talks with its reseller, and only its owners do', async () => {
    const thread = id();
    const input = { id: thread, subject: 'A question', text: 'Hello', file: null };
    await as(client, (s) => writeToProvider(s, input));
    const seen = await mine.as('support', (s) => partnerThread(s, thread));
    expect(seen.messages.map(({ side, text }) => [side, text])).toEqual([['them', 'Hello']]);
    const talk = id();
    await mine.as('support', (s) =>
      startTalk(s, { ...input, id: talk, businessId: client.businessId }),
    );
    expect(await as(client, newsForOwner)).toEqual({ unread: 1, move: false });
    expect((await as(client, (s) => readTalk(s, talk))).canAnswer).toBe(true);
    expect((await as(client, newsForOwner))?.unread).toBe(0);

    const manager = await newMember(owner, client.businessId, { role: 'manager' });
    expect(await as(client, newsForOwner, manager)).toBeNull();
    await expect(as(client, (s) => readInbox(s), manager)).rejects.toMatchObject(
      code('access.denied'),
    );
    const stranger = await newClient(owner, mine.id);
    expect((await as(stranger, (s) => readInbox(s))).rows).toEqual([]);
    await expect(as(stranger, (s) => readTalk(s, talk))).rejects.toMatchObject(code('not_found'));
  });

  it('keeps the old conversations after a move, but writes to the new side', async () => {
    const one = await newClient(owner, mine.id);
    const thread = id();
    await as(one, (s) =>
      writeToProvider(s, { id: thread, subject: 'Before', text: 'x', file: null }),
    );
    await inBusiness(owner, one.businessId, () =>
      owner.query('update "Business" set "resellerId" = null where id = $1', [one.businessId]),
    );
    const { canAnswer, messages } = await as(one, (s) => readTalk(s, thread));
    expect([canAnswer, messages.length]).toEqual([false, 1]);
    await expect(
      as(one, (s) => answerProvider(s, thread, { text: 'y', file: null })),
    ).rejects.toMatchObject(code('talk.over'));
    await as(one, (s) => writeToProvider(s, { id: id(), subject: 'After', text: 'x', file: null }));
    const { rows } = await as(one, (s) => readInbox(s));
    expect(rows.map((row) => [row.subject, row.resellerId])).toEqual([
      ['After', null],
      ['Before', mine.id],
    ]);
  });
});

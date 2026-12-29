import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { unzipSync } from 'fflate';
import type { Client } from 'pg';
import { readSheet } from 'read-excel-file/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { requireProof } from '@/lib/accounts/proof';
import { newToken } from '@/lib/accounts/token';
import { sendCare } from '@/lib/care/send';
import { connectChannel } from '@/lib/channels/receipts';
import { archiveContact, createContact } from '@/lib/crm/contacts';
import { openPlatform, type Database, type Platform, type TenantScope } from '@/lib/db';
import type { Transactions } from '@/lib/files/customer';
import { privateStore, type Store } from '@/lib/files/storage';
import {
  dailyCopy,
  dropExpired,
  makeCopy,
  makeExport,
  readCopy,
  readExport,
  requestExport,
} from '@/lib/pilot/archive';
import { requireClosedOwner } from '@/lib/pilot/closed';
import { requireOwner } from '@/lib/pilot/owners';
import { planDaily, runDaily } from '@/lib/pilot/daily';
import { cancelErasure, requestErasure } from '@/lib/pilot/erasure';
import { journeys } from '@/lib/pilot/journeys';
import { previewCopy, recoverCopy } from '@/lib/pilot/recovery';
import { COPIED, NOT_COPIED } from '@/lib/pilot/tables';
import { numbersOf, setWeekly } from '@/lib/pilot/week';
import {
  look,
  problemsOf,
  settle,
  signatureOf,
  tellOutside,
} from '@/lib/platform/operations/watch';
import { eraseBusiness } from '../../tools/erase-business';
import { approveErasure } from '@/lib/platform/operations/erasures';
import type { PlatformProof } from '@/lib/platform/proof';
import { connect, newBusinesses, testDatabase, urls } from '../support/database';
import { WITHOUT_BUSINESS_ID } from '../support/isolation-registry';
import { newBranch, newMember } from '../support/members';
import { emptyPlatform, newStaff } from '../support/platform';

let owner: Client;
let db: Database;
let store: Store;
const DAY = 86_400_000;

beforeAll(async () => {
  owner = await connect('owner');
  db = testDatabase(4);
  store = privateStore();
  await store.ensureLocal();
});
afterAll(async () => {
  store.close();
  await db.close();
  await owner.end();
});

async function shop() {
  const [businessId] = (await newBusinesses(owner, 1)) as [string];
  const branchId = await newBranch(owner, businessId);
  const boss = await newMember(owner, businessId, { role: 'owner' });
  const as =
    (id: string): Transactions =>
    (fn, need) =>
      db.withTenant({ businessId, actor: { type: 'user', id } }, fn, need);
  const run = as(boss);
  const system: Transactions = (fn) =>
    db.withTenant({ businessId, actor: { type: 'system', id: 'worker' } }, fn);
  const proof = requireProof({
    sessionId: 's',
    userId: boss,
    name: null,
    businessId: null,
    provedNow: true,
  });
  const plan = (code: string) =>
    asOwner(businessId, () =>
      owner.query(
        `insert into "Subscription" ("businessId", "planId", "status")
         values ($1, (select "id" from "Plan" where "code" = $2), 'active')`,
        [businessId, code],
      ),
    );
  return { businessId, branchId, boss, as, run, system, proof, plan };
}
/** The owner of the tables sees no row of a business without its context. */
async function asOwner<T>(businessId: string, work: () => Promise<T>): Promise<T> {
  await owner.query('begin');
  try {
    await owner.query("select set_config('app.tenant_id', $1, true)", [businessId]);
    const result = await work();
    await owner.query('commit');
    return result;
  } catch (error) {
    await owner.query('rollback');
    throw error;
  }
}
/** The alerts of a person, which only this person can read. */
const kindsOf = (userId: string) =>
  db.withAccounts(async ({ actAs }) =>
    (await (await actAs(userId)).alert.findMany({ where: { userId } })).map(({ kind }) => kind),
  );
const everything = async (run: Transactions) =>
  run(async (s) => ({
    contacts: await s.tx.contact.findMany({ orderBy: { id: 'asc' } }),
    identities: await s.tx.contactIdentity.findMany({ orderBy: { id: 'asc' } }),
    audits: await s.tx.auditLog.count(),
    events: await s.tx.outboxEvent.count(),
    messages: await s.tx.inboxMessage.count(),
    requests: await s.tx.agentRequest.count(),
    credits: await s.tx.agentCredit.count(),
  }));

describe('the copy of a business', () => {
  it('knows every table of a business: it is copied, or there is a reason', async () => {
    const { rows } = await owner.query(`
      select c.relname as name from pg_class c join pg_attribute a on a.attrelid = c.oid
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
        and a.attname = 'businessId' and not a.attisdropped`);
    const known = new Set([...Object.keys(COPIED), ...Object.keys(NOT_COPIED)]);
    const missing = rows
      .map(({ name }) => name[0].toLowerCase() + name.slice(1))
      .filter((name) => !known.has(name));
    // MassActionItem and the like name a business but belong to the platform.
    expect(
      missing.filter((name) => !(name[0].toUpperCase() + name.slice(1) in WITHOUT_BUSINESS_ID)),
    ).toEqual([]);
  });

  it('brings back a deleted list while another business keeps working unchanged', async () => {
    const [a, b] = [await shop(), await shop()];
    for (let i = 0; i < 3; i++)
      await a.run((s) =>
        createContact(s, {
          branchId: a.branchId,
          name: `customer ${i}`,
          phones: [`+98912000000${i}`],
        }),
      );
    await b.run((s) => createContact(s, { branchId: b.branchId, name: 'neighbour' }));
    const copy = await makeCopy(a.system, store, 'daily');
    const raw = Buffer.from(await store.read(`${a.businessId}/copies/${copy.id}`)).toString();
    expect(raw).toMatch(/^v1\./);

    const [first, second, third] = await a.run((s) =>
      s.tx.contact.findMany({ orderBy: { id: 'asc' } }),
    );
    // One is archived, one is archived after a change, and one is gone from the database.
    await a.run((s) => archiveContact(s, { id: first!.id, version: 1 }, true, true));
    await a.run((s) =>
      s.tx.contact.update({ where: { id: second!.id }, data: { version: { increment: 1 } } }),
    );
    await a.run((s) => archiveContact(s, { id: second!.id, version: 2 }, true, true));
    await asOwner(a.businessId, async () => {
      await owner.query('alter table "ContactActivity" disable trigger user');
      for (const table of ['ContactActivity', 'ContactIdentity'])
        await owner.query(`delete from "${table}" where "contactId" = $1`, [third!.id]);
      await owner.query('delete from "Contact" where "id" = $1', [third!.id]);
      await owner.query('alter table "ContactActivity" enable trigger user');
    });
    const neighbour = await everything(b.run);
    const before = await everything(a.run);
    expect(before.contacts.filter((c) => !c.deletedAt)).toHaveLength(0);

    const plan = await previewCopy(a.run, store, a.proof, copy.id);
    expect(plan.restore).toHaveLength(2);
    expect(plan.add).toHaveLength(1);
    await expect(recoverCopy(a.run, store, a.proof, copy.id, 'other')).rejects.toThrow();
    const done = await recoverCopy(a.run, store, a.proof, copy.id, plan.digest);
    expect(done.restored).toBe(3);

    const after = await everything(a.run);
    expect(after.contacts.filter((c) => !c.deletedAt).map((c) => c.name)).toEqual([
      'customer 0',
      'customer 1',
      'customer 2',
    ]);
    expect(after.identities.map((i) => i.value).toSorted()).toEqual([
      '+989120000000',
      '+989120000001',
      '+989120000002',
    ]);
    // No message, no work for the worker, no work of an agent and nothing in the ledger.
    for (const key of ['events', 'messages', 'requests', 'credits'] as const)
      expect(after[key], key).toBe(before[key]);
    expect(await everything(b.run)).toEqual(neighbour);
    // The state from before is itself a copy that can be read.
    expect((await readCopy(a.run, store, done.before, ['contact'])).contact).toHaveLength(2);
    // The same approval does not work twice.
    await expect(recoverCopy(a.run, store, a.proof, copy.id, plan.digest)).rejects.toThrow(
      'crm.conflict',
    );
  });

  it('opens for nobody else, and not when a byte is damaged', async () => {
    const [a, b] = [await shop(), await shop()];
    const { id } = await makeCopy(a.system, store, 'daily');
    await expect(readCopy(b.run, store, id, ['contact'])).rejects.toThrow('not_found');
    await expect(previewCopy(a.run, store, b.proof, id)).rejects.toThrow('proof.needed');
    const manager = await newMember(owner, a.businessId, { role: 'manager' });
    const own = requireProof({
      sessionId: 's',
      userId: manager,
      name: null,
      businessId: null,
      provedNow: true,
    });
    await expect(previewCopy(a.as(manager), store, own, id)).rejects.toThrow('access.denied');
    const key = `${a.businessId}/copies/${id}`;
    const bytes = await store.read(key);
    bytes[bytes.length - 5]! ^= 1;
    await store.write(key, bytes);
    await expect(readCopy(a.run, store, id, ['contact'])).rejects.toThrow('copy.damaged');
  });

  it('is made once a day by the plan, and goes when its time is over', async () => {
    const [free, basic] = [await shop(), await shop()];
    await basic.plan('basic');
    expect(await dailyCopy(free.system, store)).toBeNull();
    const row = await dailyCopy(basic.system, store);
    expect(Math.round((row!.expiresAt.getTime() - row!.createdAt.getTime()) / DAY)).toBe(7);
    expect(await dailyCopy(basic.system, store)).toBeNull();
    expect(await dropExpired(basic.system, store)).toBe(0);
    await asOwner(basic.businessId, () =>
      owner.query(
        `update "BusinessCopy" set "expiresAt" = now() - interval '1 minute' where "id" = $1`,
        [row!.id],
      ),
    );
    expect(await dropExpired(basic.system, store)).toBe(1);
    await expect(store.read(`${basic.businessId}/copies/${row!.id}`)).rejects.toThrow();
    await expect(readCopy(basic.run, store, row!.id, ['contact'])).rejects.toThrow('not_found');
  });

  it('holds many customers, more than a file for the browser', async () => {
    const a = await shop();
    await asOwner(a.businessId, () =>
      owner.query(
        `insert into "Contact" ("businessId", "branchId", "ownerId", "name", "searchName", "source")
         select $1, $2, $3, 'many ' || n, 'many ' || n, 'manual' from generate_series(1, 2500) n`,
        [a.businessId, a.branchId, a.boss],
      ),
    );
    const copy = await makeCopy(a.system, store, 'daily');
    await a.run(
      (s) =>
        s.tx.$executeRaw`update "Contact" set "deletedAt" = now(), "version" = "version" + 1
          where "businessId" = ${a.businessId}::uuid`,
    );
    const plan = await previewCopy(a.run, store, a.proof, copy.id);
    expect((await recoverCopy(a.run, store, a.proof, copy.id, plan.digest)).restored).toBe(2500);
  });
});

describe('the export', () => {
  it('gives JSON and Excel without keys, tells the owners, and ends', async () => {
    const [a, b] = [await shop(), await shop()];
    await a.run((s) => createContact(s, { branchId: a.branchId, name: '=1+1 & <b>' }));
    await a.run((s) =>
      connectChannel(s, {
        medium: 'telegram',
        branchId: a.branchId,
        label: 'bot',
        token: 'secret-token-of-a-bot',
      }),
    );
    await a.run(requestExport);
    await a.run(requestExport);
    expect(
      await a.run((s) => s.tx.outboxEvent.count({ where: { topic: 'pilot.export' } })),
    ).toBeLessThanOrEqual(2);
    const row = await makeExport(a.system, store, a.boss);
    await expect(readExport(b.run, store, row.id)).rejects.toThrow('not_found');
    const files = unzipSync(await readExport(a.run, store, row.id));
    expect(Object.keys(files).toSorted()).toEqual(['contents.json', 'data.json', 'data.xlsx']);
    const text = Buffer.from(files['data.json']!).toString();
    expect(text).not.toMatch(/tokenBox|secretHash|buttonHash|secret-token/);
    const data = JSON.parse(text);
    expect(data.tables.contact[0].name).toBe('=1+1 & <b>');
    const sheet = await readSheet(Buffer.from(files['data.xlsx']!), 'contact');
    expect(sheet.flat()).toContain('=1+1 & <b>');
    expect(await kindsOf(a.boss)).toEqual(
      expect.arrayContaining(['export_requested', 'export_ready']),
    );
  });
});

describe('a business that is suspended', () => {
  it('still gives its data to an owner, and to nobody else', async () => {
    const [a, b] = [await shop(), await shop()];
    const seller = await newMember(owner, a.businessId, { role: 'seller', branches: [a.branchId] });
    await a.run((s) => createContact(s, { branchId: a.branchId, name: 'مشتری نمونه' }));
    // As long as the business is open, this way in stays shut.
    await expect(a.run((s) => requireClosedOwner(s, a.proof))).rejects.toThrow('access.denied');
    await asOwner(a.businessId, () =>
      owner.query(`update "Business" set "status" = 'suspended' where "id" = $1`, [a.businessId]),
    );
    // Nothing of the program itself is open to the owner now.
    await expect(a.run((s) => requireOwner(s, a.proof))).rejects.toThrow('access.denied');
    await a.run(async (s) => {
      await requireClosedOwner(s, a.proof);
      await requestExport(s);
    });
    const proofOf = (userId: string) =>
      requireProof({ sessionId: 's', userId, name: null, businessId: null, provedNow: true });
    await expect(a.as(seller)((s) => requireClosedOwner(s, proofOf(seller)))).rejects.toThrow(
      'access.denied',
    );
    await expect(a.as(b.boss)((s) => requireClosedOwner(s, b.proof))).rejects.toThrow(
      'access.denied',
    );
    const row = await makeExport(a.system, store, a.boss);
    const files = unzipSync(await readExport(a.run, store, row.id));
    expect(Buffer.from(files['data.json']!).toString()).toContain('مشتری نمونه');
    await expect(readExport(b.run, store, row.id)).rejects.toThrow('not_found');
  });
});

describe('the numbers of a week', () => {
  /** Messages at chosen times. `position` gives the order. */
  async function talk(
    { businessId, branchId, boss, run }: Awaited<ReturnType<typeof shop>>,
    lines: { direction: 'in' | 'out'; at: Date; dedupe?: string }[],
  ) {
    const { id } = await run((s) =>
      connectChannel(s, {
        medium: 'web',
        branchId,
        label: 'site',
        origins: ['https://shop.example.com'],
      }),
    );
    await asOwner(businessId, async () => {
      const { rows } = await owner.query(
        `insert into "Conversation" ("businessId", "connectionId", "sender", "name", "branchId", "ownerId")
         values ($1, $2, $3, 'visitor', $4, $5) returning "id"`,
        [businessId, id, randomUUID(), branchId, boss],
      );
      for (const [i, { direction, at, dedupe }] of lines.entries())
        await owner.query(
          `insert into "InboxMessage" ("businessId", "conversationId", "position", "direction",
             "dedupe", "content", "status", "createdAt")
           values ($1, $2, $3, $4, $5, '{"type":"text","body":"x"}', $6, $7)`,
          [
            businessId,
            rows[0].id,
            i + 1,
            direction,
            dedupe ?? `n${i}`,
            direction === 'in' ? 'received' : 'sent',
            at,
          ],
        );
    });
  }

  it('equal a separate count, at the edges of the week too', async () => {
    const a = await shop();
    const until = new Date('2026-12-19T00:00:00Z');
    const from = new Date(until.getTime() - 7 * DAY);
    const at = (minutes: number) => new Date(from.getTime() + minutes * 60_000);
    // Two questions, one answer after 180 minutes: counted from the first question.
    await talk(a, [
      { direction: 'in', at: at(0) },
      { direction: 'in', at: at(179) },
      { direction: 'out', at: at(180) },
    ]);
    // Asked before the week and answered in it, then asked again and left without an answer.
    await talk(a, [
      { direction: 'in', at: at(-60) },
      { direction: 'out', at: at(60) },
      { direction: 'in', at: at(500) },
    ]);
    // Only the automatic text outside of the hours: nobody has answered.
    await talk(a, [
      { direction: 'in', at: at(10) },
      { direction: 'out', at: at(10), dedupe: 'away' },
    ]);
    // Wholly before and exactly at the end: not of this week.
    await talk(a, [
      { direction: 'in', at: at(-300) },
      { direction: 'out', at: at(-1) },
    ]);
    await talk(a, [{ direction: 'in', at: until }]);
    const { numbers } = await a.run((s) => numbersOf(s, from, until));
    expect(numbers).toMatchObject({
      answered: 2,
      unanswered: 2,
      seconds: ((180 + 120) / 2) * 60,
      channels: 5,
      deals: 0,
      approved: 0,
      resolutions: 0,
      corrections: 0,
    });
    // The same from the raw rows, without any of the code of the report.
    const rows = await a.run((s) =>
      s.tx.inboxMessage.findMany({ orderBy: [{ conversationId: 'asc' }, { position: 'asc' }] }),
    );
    let answered = 0,
      unanswered = 0;
    const waits: number[] = [];
    for (const id of new Set(rows.map((r) => r.conversationId))) {
      let asked: Date | null = null,
        last: Date | null = null,
        good = false;
      for (const row of rows.filter((r) => r.conversationId === id && r.createdAt < until)) {
        if (row.dedupe === 'away') continue;
        if (row.direction === 'in') {
          asked ??= row.createdAt;
          last = row.createdAt;
        } else if (asked) {
          if (row.createdAt >= from) {
            good = true;
            waits.push((row.createdAt.getTime() - asked.getTime()) / 1000);
          }
          asked = null;
        }
      }
      if (good) answered++;
      if (asked && last! >= from) unanswered++;
    }
    expect([numbers.answered, numbers.unanswered, numbers.seconds]).toEqual([
      answered,
      unanswered,
      Math.round(waits.reduce((x, y) => x + y, 0) / waits.length),
    ]);
  });

  it('tell a weak week as weak, once, and not to those who turned it off', async () => {
    const [weak, off] = [await shop(), await shop()];
    for (const { businessId } of [weak, off])
      await asOwner(businessId, () =>
        owner.query(
          `update "Business" set "createdAt" = now() - interval '30 days' where "id" = $1`,
          [businessId],
        ),
      );
    await off.run((s) => setWeekly(s, false));
    for (const { system } of [weak, weak, off]) await system(journeys);
    // They wait in the queue of all journeys until it is day where the business is.
    const noon = new Date(new Date().setUTCHours(9, 0, 0, 0) + DAY);
    for (const { system } of [weak, weak, off]) await system((s) => sendCare(s, noon));
    const kinds = async (userId: string) =>
      (await kindsOf(userId)).filter((kind) => kind.startsWith('weekly'));
    expect(await kinds(weak.boss)).toEqual(['weekly_weak']);
    expect(await kinds(off.boss)).toEqual([]);
    const signals = await weak.run((s) => s.tx.businessSignal.findMany());
    expect(signals.map((r) => r.kind).toSorted()).toEqual(['health', 'weekly']);
    expect(signals.find((r) => r.kind === 'health')!.data).toMatchObject({ colour: 'red' });
  });
});

describe('the daily work', () => {
  it('is one event for each business and day, and one failure stops nobody', async () => {
    const [a, b] = [await shop(), await shop()];
    const wrong: string[] = [];
    const broken: Pick<Database, 'activeBusinesses' | 'withTenant'> = {
      activeBusinesses: async (after) => (after ? [] : [a.businessId, b.businessId]),
      withTenant: (ctx, fn) =>
        ctx.businessId === a.businessId
          ? Promise.reject(new Error('broken'))
          : db.withTenant(ctx, fn),
    };
    const options = {
      signal: new AbortController().signal,
      onError: (id: string) => wrong.push(id),
    };
    await planDaily(broken, options);
    await planDaily(broken, options);
    expect(wrong).toEqual([a.businessId, a.businessId]);
    const hour = Number(
      new Intl.DateTimeFormat('en', {
        hour: '2-digit',
        hourCycle: 'h23',
        timeZone: 'UTC',
      }).format(),
    );
    const events = await b.run((s) => s.tx.outboxEvent.count({ where: { topic: 'pilot.daily' } }));
    expect(events).toBe(hour >= 2 ? 1 : 0);
    // The night of this business may not have begun; the work itself does not ask for the hour.
    await runDaily(b.system, store, options.signal);
    expect(await b.run((s) => s.tx.businessSignal.count({ where: { kind: 'health' } }))).toBe(1);
    const ids = await db.activeBusinesses(undefined, 500);
    expect(ids).toEqual(ids.toSorted());
  });
});

describe('the erasure', () => {
  it('waits 30 days, needs the name, and every owner can take it back', async () => {
    const a = await shop();
    const partner = await newMember(owner, a.businessId, { role: 'owner' });
    const { name } = await a.run((s) =>
      s.tx.business.findUniqueOrThrow({ where: { id: a.businessId }, select: { name: true } }),
    );
    await expect(a.run((s) => requestErasure(s, a.proof, 'other'))).rejects.toThrow(
      'business.typed',
    );
    await a.run((s) => requestErasure(s, a.proof, name));
    await expect(a.run((s) => requestErasure(s, a.proof, name))).rejects.toThrow('crm.conflict');
    // The database itself refuses a shorter time, and another step than taking it back.
    const steps = (work: (s: TenantScope) => Promise<unknown>) =>
      expect(a.run(work)).rejects.toThrow();
    await steps((s) => s.tx.erasureRequest.updateMany({ data: { status: 'approved' } }));
    await steps((s) =>
      s.tx.erasureRequest.updateMany({ data: { readyAt: new Date(), status: 'cancelled' } }),
    );
    await a.as(partner)(cancelErasure);
    expect(await a.run((s) => s.tx.erasureRequest.findMany({ select: { status: true } }))).toEqual([
      { status: 'cancelled' },
    ]);
    await steps((s) =>
      s.tx.erasureRequest.createMany({
        data: [{ businessId: a.businessId, requestedBy: a.boss, readyAt: new Date() }],
      }),
    );
  });
});

describe('the deletion for good', () => {
  it('needs the wish, the time and a yes, and takes only this business', async () => {
    await emptyPlatform(owner);
    const [a, b] = [await shop(), await shop()];
    for (const { run, branchId } of [a, b]) {
      const { id } = await run((s) => createContact(s, { branchId, name: 'person' }));
      await run((s) => createContact(s, { branchId, name: 'firm', kind: 'company' }));
      await run((s) => archiveContact(s, { id, version: 1 }, true, true));
    }
    await makeCopy(a.system, store, 'daily');
    await makeCopy(b.system, store, 'daily');
    const neighbour = await everything(b.run);
    const { name } = await a.run((s) =>
      s.tx.business.findUniqueOrThrow({ where: { id: a.businessId }, select: { name: true } }),
    );
    await a.run((s) => requestErasure(s, a.proof, name));
    const { id } = await a.run((s) => s.tx.erasureRequest.findFirstOrThrow());
    const erase = (forGood: boolean, askedAgain = false) =>
      eraseBusiness(owner, store, id, forGood, askedAgain);
    await expect(erase(true)).rejects.toThrow('The request is waiting');

    const staffId = await newStaff(owner, { role: 'owner' });
    const platform = openPlatform(urls.platform, 1);
    try {
      const actor = { type: 'support', id: staffId } as const;
      const proof = { staffId } as PlatformProof;
      await expect(
        platform.withPlatform(actor, (scope) => approveErasure(scope, id)),
      ).rejects.toThrow('proof.needed');
      await platform.withPlatform(actor, (scope) => approveErasure(scope, id, proof));
    } finally {
      await platform.close();
    }
    expect(await kindsOf(a.boss)).toContain('erasure_approved');
    await expect(erase(true)).rejects.toThrow('The waiting time is not over');
    await asOwner(a.businessId, async () => {
      await owner.query('alter table "ErasureRequest" disable trigger user');
      await owner.query(
        `update "ErasureRequest" set "readyAt" = now(), "counts" = '{"restored": true}' where "id" = $1`,
        [id],
      );
      await owner.query('alter table "ErasureRequest" enable trigger user');
    });
    // The mark of a restore: the owner may have taken the wish back since.
    await expect(erase(true)).rejects.toThrow('from before a restore');
    expect((await everything(a.run)).contacts).toHaveLength(2);

    const plan = await erase(false, true);
    expect(plan).toMatchObject({ businessId: a.businessId, files: 1, counts: { Contact: 2 } });
    expect((await everything(a.run)).contacts).toHaveLength(2);
    await erase(true, true);
    expect((await everything(a.run)).contacts).toEqual([]);
    expect(await a.run((s) => s.tx.business.count())).toBe(0);
    expect(await store.list(`${a.businessId}/`)).toEqual([]);
    expect(await store.list(`${b.businessId}/`)).toHaveLength(1);
    expect(await everything(b.run)).toEqual(neighbour);
    const [proofOfIt] = await a.run((s) => s.tx.erasureRequest.findMany());
    expect(proofOfIt).toMatchObject({ status: 'done', counts: { Contact: 2, files: 1 } });
    // The logs refuse a deletion again.
    const { rows } = await owner.query(
      `select tgrelid::regclass::text as name from pg_trigger where not tgisinternal and tgenabled = 'D'`,
    );
    expect(rows).toEqual([]);
    await expect(erase(true)).rejects.toThrow('The request is done');
  });
});

describe('the watch', () => {
  it('opens one incident, tells it on both ways, tries again, and closes it', async () => {
    await emptyPlatform(owner);
    await owner.query('truncate "OperationIncident"');
    const boss = await newStaff(owner, { role: 'owner' });
    const finance = await newStaff(owner, { role: 'finance' });
    const platform: Platform = openPlatform(urls.platform, 2);
    const got: { body: string; time: string; signature: string }[] = [];
    let isUp = false;
    const sink = createServer((request, response) => {
      let body = '';
      request.on('data', (part) => (body += part));
      request.on('end', () => {
        if (isUp)
          got.push({
            body,
            time: String(request.headers['x-crm-time']),
            signature: String(request.headers['x-crm-signature']),
          });
        response.writeHead(isUp ? 204 : 500).end();
      });
    });
    await new Promise<void>((resolve) => sink.listen(0, '127.0.0.1', resolve));
    const { port } = sink.address() as { port: number };
    const secret = newToken();
    const route = { url: `http://127.0.0.1:${port}/`, secret };
    const signal = new AbortController().signal;
    const outside = {
      services: { redis: 'ok', storage: 'ok' } as const,
      jobsFailed: 0,
      eventsDead: 0,
      diskFree: 0.5,
    };
    const round = (change: object = {}) =>
      platform.withPlatform({ type: 'system', id: 'watch' }, async (scope) => {
        const seen = await look(scope, { ...outside, ...change });
        const only = problemsOf(seen).filter(({ key }) => ['disk_low', 'redis_down'].includes(key));
        return settle(scope, only, seen.now);
      });
    try {
      expect(await round()).toEqual({ opened: [], resolved: [] });
      expect((await round({ diskFree: 0.05 })).opened).toEqual(['disk_low']);
      expect((await round({ diskFree: 0.04 })).opened).toEqual([]);
      const { rows } = await owner.query(`select "staffId"::text, "data" from "PlatformAlert"
        where "kind" = 'incident'`);
      expect(rows).toEqual([{ staffId: boss, data: { incident: 'disk_low' } }]);
      expect(finance).not.toBe(boss);
      expect(await tellOutside(platform, route, signal)).toEqual({ sent: 0, failed: 1 });
      isUp = true;
      expect(await tellOutside(platform, route, signal)).toEqual({ sent: 1, failed: 0 });
      expect(await tellOutside(platform, route, signal)).toEqual({ sent: 0, failed: 0 });
      expect(JSON.parse(got[0]!.body)).toMatchObject({ incident: 'disk_low', resolvedAt: null });
      expect(got[0]!.signature).toBe(signatureOf(secret, got[0]!.time, got[0]!.body));
      expect((await round()).resolved).toEqual(['disk_low']);
      expect((await round({ diskFree: 0.01 })).opened).toEqual(['disk_low']);
    } finally {
      sink.close();
      await platform.close();
    }
  });

  it('counts errors by their names and refuses everything else', async () => {
    await db.recordError('app/page', 'TypeError');
    await db.recordError('app/page', 'TypeError');
    const { rows } = await owner.query(
      `select sum("count")::int as count from "OperationError" where "source" = 'app/page'`,
    );
    expect(rows[0].count).toBeGreaterThanOrEqual(2);
    await expect(db.recordError('app/page', 'customer said 0912 000')).rejects.toThrow();
  });
});

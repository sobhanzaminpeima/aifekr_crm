import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  openDatabase,
  openPartnerDatabase,
  openPlatform,
  type Database,
  type PartnerDatabase,
  type PlatformRole,
  type PlatformScope,
  type TenantScope,
} from '@/lib/db';
import { announcementsFor } from '@/lib/announcements';
import { requireProof } from '@/lib/accounts/proof';
import type { SignedIn } from '@/lib/accounts/session';
import {
  answerFromUs,
  mailingPreview,
  ourMailings,
  planOurMailing,
  platformThread,
  platformThreads,
  runMailings,
  stopOurMailing,
  writeTo,
  type MailFilter,
} from '@/lib/platform/messages';
import { readMoney } from '@/lib/platform/money';
import { publishAnnouncement, saveAnnouncement } from '@/lib/platform/product/announcements';
import { platformProofOf } from '@/lib/platform/proof';
import {
  askMove,
  correctAccount,
  createReseller,
  decideResellerPayment,
  listResellers,
  moveState,
  offerTerms,
  readReseller,
  setResellerStatus,
  USUAL_TERMS,
  withdrawMove,
} from '@/lib/platform/resellers';
import { reportPayment } from '@/lib/resellers/account';
import { decideMove, leaveProvider, providerOf, readMoves } from '@/lib/resellers/provider';
import { partnerThread, startTalk } from '@/lib/resellers/messages';
import { connect, urls } from '../support/database';
import { inBusiness } from '../support/members';
import { emptyPlatform, newStaff } from '../support/platform';
import { asPlatform, newClient, newReseller, type TestReseller } from '../support/reseller';

const platform = openPlatform(urls.platform, 4);
let owner: Client;
let db: Database;
let partners: PartnerDatabase;
let staff: Record<PlatformRole, string>;
let mine: TestReseller;

beforeAll(async () => {
  owner = await connect('owner');
  db = openDatabase(urls.app);
  partners = openPartnerDatabase(urls.partner);
  await emptyPlatform(owner);
  staff = {
    owner: await newStaff(owner, { role: 'owner' }),
    support: await newStaff(owner, { role: 'support' }),
    finance: await newStaff(owner, { role: 'finance' }),
    technical: await newStaff(owner, { role: 'technical' }),
  };
  mine = await newReseller(owner, partners);
});
afterAll(async () => {
  await emptyPlatform(owner);
  await platform.close();
  await partners.close();
  await db.close();
  await owner.end();
});

const id = () => crypto.randomUUID();
const as = <T>(role: PlatformRole, fn: (scope: PlatformScope) => Promise<T>) =>
  platform.withPlatform({ type: 'support', id: staff[role] }, fn);
const proof = (role: PlatformRole, provedNow = true) =>
  platformProofOf({
    sessionId: 's',
    staffId: staff[role],
    name: 'x',
    role,
    isEmergency: false,
    provedNow,
  });
const asBoss = <T>(
  { businessId, boss }: { businessId: string; boss: string },
  fn: (s: TenantScope) => Promise<T>,
) => db.withTenant({ businessId, actor: { type: 'user', id: boss } }, fn);
const bossProof = (boss: string, provedNow = true) =>
  requireProof({ userId: boss, provedNow } as SignedIn);
const code = (name: string) => ({ code: name });
const audits = async (action: string, targetId: string) =>
  Number(
    (
      await owner.query(
        'select count(*) from "PlatformAuditLog" where action = $1 and "targetId" = $2',
        [action, targetId],
      )
    ).rows[0].count,
  );

describe('a reseller in /admin', () => {
  it('begins once for each id, with a proof, and only by the right people', async () => {
    const input = {
      id: id(),
      name: 'Sunny',
      region: 'iran' as const,
      person: 'Somebody',
      phone: `+98912${String(Date.now()).slice(-7)}`,
      note: '',
    };
    await expect(as('owner', (s) => createReseller(s, input))).rejects.toMatchObject(
      code('proof.needed'),
    );
    await expect(
      as('finance', (s) => createReseller(s, input, proof('finance'))),
    ).rejects.toMatchObject(code('access.denied'));
    const make = () => as('owner', (s) => createReseller(s, input, proof('owner')));
    expect([await make(), await make()]).toEqual([input.id, input.id]);
    expect(await audits('reseller.create', input.id)).toBe(1);
    await expect(
      as('owner', (s) => createReseller(s, { ...input, id: id() }, proof('owner'))),
    ).rejects.toMatchObject(code('reseller.elsewhere'));
    const page = await as('finance', (s) => readReseller(s, input.id));
    expect(page.members.map(({ role }) => role)).toEqual(['owner']);
    expect(page.may).toMatchObject({ edit: false, confirm: true });

    const to = (status: 'stopped' | 'ended' | 'refused' | 'active') =>
      as('owner', (s) =>
        setResellerStatus(s, { id: input.id, status, reason: 'a good reason' }, proof('owner')),
      );
    await expect(to('refused')).rejects.toMatchObject(code('reseller.changed'));
    await to('stopped');
    await to('active');
    await to('ended');
    await expect(to('active')).rejects.toMatchObject(code('reseller.changed'));
  });

  it('gets new terms that fit together and count only after its yes', async () => {
    const one = await newReseller(owner, partners);
    const terms = {
      ...USUAL_TERMS,
      steps: [...USUAL_TERMS.steps],
      level: 'silver' as const,
      minFrom: new Date(),
      creditLimit: 5n,
      note: '',
    };
    const offer = (more: object = {}) =>
      as('owner', (s) => offerTerms(s, one.id, { ...terms, ...more }, proof('owner')));
    for (const wrong of [
      { percent: 45 },
      { lowPercent: 31 },
      { percent: NaN },
      {
        steps: [
          { from: 9, percent: 35 },
          { from: 8, percent: 36 },
        ],
      },
      { creditLimit: -1n },
    ])
      await expect(offer(wrong)).rejects.toMatchObject(code('reseller.terms'));
    await offer();
    const { terms: rows } = await as('owner', (s) => readReseller(s, one.id));
    expect(rows.map(({ agreedAt }) => agreedAt !== null)).toEqual([false, true]);
    expect((await one.as('owner', (s) => s.account())).percent).toBe(30);
  });

  it('has an account that a confirmed payment and a correction change once', async () => {
    const one = await newReseller(owner, partners);
    await one.as('finance', (s) => reportPayment(s, { amount: 5_000n, reference: '9911' }));
    const payment = (await as('finance', (s) => readReseller(s, one.id))).payments[0]!;
    const decide = (role: PlatformRole, yes = true) =>
      as(role, (s) => decideResellerPayment(s, { id: payment.id, yes, reason: '' }, proof(role)));
    await expect(decide('support')).rejects.toMatchObject(code('access.denied'));
    const both = await Promise.allSettled([decide('finance'), decide('owner')]);
    expect(both.map(({ status }) => status).toSorted()).toEqual(['fulfilled', 'rejected']);
    const key = id();
    const fix = () =>
      as('owner', (s) =>
        correctAccount(
          s,
          { id: one.id, amount: -2_000n, reason: 'a wrong sum', key },
          proof('owner'),
        ),
      );
    await fix();
    await fix();
    expect((await one.as('owner', (s) => s.account())).balance).toBe(3_000n);
    const { rows } = await as('finance', listResellers);
    expect(rows.find((row) => row.id === one.id)?.balance).toBe(3_000n);
  });
});

describe('a business that goes to another side', () => {
  it('moves only after a yes of its owner, with its paid time and a history', async () => {
    const to = await newReseller(owner, partners);
    const client = await newClient(owner, mine.id);
    const { businessId, boss } = client;
    const price = (
      await owner.query(
        `select x.id::text from "PlanPrice" x join "Plan" p on p.id = x."planId"
         where p.code = 'basic' and x.period = 'month' and x.region = 'iran' order by x."validFrom" desc limit 1`,
      )
    ).rows[0].id as string;
    const end = new Date(Date.now() + 30 * 86_400_000);
    await mine.as('owner', (s) => s.sell({ businessId, priceId: price, end, key: id() }));
    const subscription = () =>
      asBoss(client, ({ tx }) => tx.subscription.findUniqueOrThrow({ where: { businessId } }));
    const before = await subscription();
    const balance = async (one: TestReseller) =>
      (await one.as('owner', (s) => s.account())).balance;
    const sums = [await balance(mine), await balance(to)];

    const ask = (toId: string | null) =>
      as('owner', (s) => askMove(s, { businessId, toId, reason: 'they asked' }, proof('owner')));
    await expect(ask(mine.id)).rejects.toMatchObject(code('move.same'));
    await ask(to.id);
    await expect(ask(null)).rejects.toMatchObject(code('move.waits'));
    expect((await as('support', (s) => moveState(s, businessId))).asked?.toId).toBe(to.id);
    expect((await asBoss(client, providerOf))?.resellerId).toBe(mine.id);
    const first = (await asBoss(client, readMoves)).waiting!;
    await asBoss(client, (s) => decideMove(s, first.id, false, bossProof(boss)));
    expect((await asBoss(client, providerOf))?.resellerId).toBe(mine.id);

    await ask(to.id);
    await as('owner', (s) => withdrawMove(s, businessId, proof('owner')));
    await ask(to.id);
    const { waiting } = await asBoss(client, readMoves);
    await expect(
      asBoss(client, (s) => decideMove(s, waiting!.id, true, bossProof(boss, false))),
    ).rejects.toMatchObject(code('proof.needed'));
    const yes = () => asBoss(client, (s) => decideMove(s, waiting!.id, true, bossProof(boss)));
    await yes();
    await expect(yes()).rejects.toMatchObject(code('provider.over'));
    expect((await asBoss(client, providerOf))?.resellerId).toBe(to.id);
    const after = await subscription();
    expect([after.status, after.endsAt]).toEqual([before.status, before.endsAt]);
    // No money moves between the two.
    expect([await balance(mine), await balance(to)]).toEqual(sums);
    const seen = (one: TestReseller) => one.as('owner', (s) => s.businesses({ limit: 200 }));
    expect((await seen(mine)).map((row) => row.id)).not.toContain(businessId);
    expect((await seen(to)).map((row) => row.id)).toContain(businessId);
    const { moves } = await as('finance', (s) => readReseller(s, mine.id));
    expect(moves.map(({ state }) => state)).toEqual(['done', 'withdrawn', 'refused']);
  });

  it('leaves without asking only when the reseller did not pay for long', async () => {
    const one = await newReseller(owner, partners);
    const client = await newClient(owner, one.id);
    const leave = () => asBoss(client, (s) => leaveProvider(s, bossProof(client.boss)));
    await expect(leave()).rejects.toMatchObject(code('provider.over'));
    await asPlatform(owner, () =>
      owner.query(`update "Reseller" set stage = 'released' where id = $1`, [one.id]),
    );
    await leave();
    expect(await asBoss(client, providerOf)).toBeNull();
  });
});

describe('our messages', () => {
  const mail = (filter: MailFilter, typed: number, more: object = {}) => ({
    id: id(),
    filter,
    title: 'Work on the servers',
    text: 'Tonight',
    sendAt: null,
    typed: String(typed),
    team: 'The team',
    ...more,
  });
  const work = () => {
    const errors: unknown[] = [];
    const options = {
      signal: new AbortController().signal,
      onError: (_: string, error: unknown) => errors.push(error),
    };
    return runMailings(platform, options).then(() => expect(errors).toEqual([]));
  };
  const got = async (mailing: string) =>
    as('owner', async ({ tx }) =>
      tx.partnerMessage.findMany({ where: { mailingId: mailing }, include: { thread: true } }),
    );

  it('go to resellers and to our own customers, never to a customer of a reseller', async () => {
    const [theirs, ours] = [await newClient(owner, mine.id), await newClient(owner, null)];
    const write = (box: 'businesses' | 'resellers', toId: string, role: PlatformRole = 'support') =>
      as(role, (s) =>
        writeTo(s, {
          id: id(),
          box,
          toId,
          subject: 'Hello',
          text: 'Hi',
          file: null,
          team: 'The team',
        }),
      );
    await expect(write('businesses', theirs.businessId)).rejects.toMatchObject(
      code('message.nobody'),
    );
    await expect(write('businesses', ours.businessId, 'technical')).rejects.toMatchObject(
      code('access.denied'),
    );
    const direct = await write('businesses', ours.businessId);
    const thread = await write('resellers', mine.id);
    expect(await audits('message.send', thread)).toBe(1);
    const seen = await mine.as('owner', (s) => partnerThread(s, thread));
    expect(seen.messages.map(({ side, authorName }) => [side, authorName])).toEqual([
      ['us', 'The team'],
    ]);
    // What a reseller and its customer write is not shown to us.
    const own = id();
    const talk = { businessId: theirs.businessId, subject: 'Private', text: 'x', file: null };
    await mine.as('owner', (s) => startTalk(s, { ...talk, id: own }));
    await expect(as('owner', (s) => platformThread(s, own))).rejects.toMatchObject(
      code('not_found'),
    );
    const boxes = [
      await as('owner', (s) => platformThreads(s, 'businesses')),
      await as('owner', (s) => platformThreads(s, 'resellers')),
    ].map(({ rows }) => rows.map((row) => row.id));
    expect(boxes[0]).toContain(direct);
    expect(boxes[1]).toContain(thread);
    expect(boxes.flat()).not.toContain(own);
    // It went to a reseller meanwhile: we do not write there any more.
    await inBusiness(owner, ours.businessId, () =>
      owner.query('update "Business" set "resellerId" = $2 where id = $1', [
        ours.businessId,
        mine.id,
      ]),
    );
    await expect(
      as('support', (s) => answerFromUs(s, direct, { text: 'x', file: null, team: 'T' })),
    ).rejects.toMatchObject(code('talk.over'));
  });

  it('for one region and level reach exactly that group, once', async () => {
    const gold = [await newReseller(owner, partners), await newReseller(owner, partners)];
    const abroad = await newReseller(owner, partners);
    await asPlatform(owner, async () => {
      await owner.query(`update "Reseller" set level = 'gold' where id = any($1)`, [
        [...gold, abroad].map((one) => one.id),
      ]);
      await owner.query(`update "Reseller" set region = 'international' where id = $1`, [
        abroad.id,
      ]);
    });
    const filter: MailFilter = { target: 'resellers', region: 'iran', level: 'gold' };
    const wanted = await asPlatform(owner, async () =>
      (
        await owner.query(
          `select id::text from "Reseller" where level = 'gold' and region = 'iran' and status in ('active', 'stopped')`,
        )
      ).rows.map((row) => row.id as string),
    );
    expect(wanted).toEqual(expect.arrayContaining(gold.map((one) => one.id)));
    const { total } = await as('owner', (s) => mailingPreview(s, filter));
    expect(total).toBe(wanted.length);
    const input = mail(filter, total);
    const plan = (one = input, role: PlatformRole = 'owner') =>
      as(role, (s) => planOurMailing(s, one, proof(role)));
    await expect(plan(mail(filter, total + 1))).rejects.toMatchObject(code('mass.typed'));
    await expect(plan(input, 'finance')).rejects.toMatchObject(code('access.denied'));
    await expect(as('owner', (s) => planOurMailing(s, input))).rejects.toMatchObject(
      code('proof.needed'),
    );
    await plan();
    await plan();
    await Promise.all([work(), work()]);
    await work();
    const rows = await got(input.id);
    expect(rows.map(({ thread }) => thread.resellerId).toSorted()).toEqual(wanted.toSorted());
  });

  it('for businesses leave out customers of resellers, wait for their time and can be stopped', async () => {
    const [direct, theirs, gone] = [
      await newClient(owner, null),
      await newClient(owner, mine.id),
      await newClient(owner, null),
    ];
    const filter: MailFilter = { target: 'businesses', region: 'iran' };
    const { total } = await as('owner', (s) => mailingPreview(s, filter));
    const plan = (more: object = {}) => {
      const input = mail(filter, total, more);
      return as('owner', (s) => planOurMailing(s, input, proof('owner')));
    };
    const now = await plan();
    const later = await plan({ sendAt: new Date(Date.now() + 3_600_000) });
    const stopped = await plan();
    await as('owner', (s) => stopOurMailing(s, stopped));
    await expect(as('owner', (s) => stopOurMailing(s, stopped))).rejects.toMatchObject(
      code('mass.over'),
    );
    await inBusiness(owner, gone.businessId, () =>
      owner.query('update "Business" set "resellerId" = $2 where id = $1', [
        gone.businessId,
        mine.id,
      ]),
    );
    await work();
    const to = (await got(now)).map(({ forBusinessId }) => forBusinessId);
    expect(to).toHaveLength(total - 1);
    expect(new Set(to).size).toBe(to.length);
    expect(to).toContain(direct.businessId);
    expect(to).not.toContain(theirs.businessId);
    expect(to).not.toContain(gone.businessId);
    expect([await got(later), await got(stopped)]).toEqual([[], []]);
    const list = await as('owner', ourMailings);
    const stateOf = (one: string) => list.find((row) => row.id === one);
    expect(stateOf(now)).toMatchObject({ state: 'done', sent: total - 1, skipped: 1 });
    expect(stateOf(later)?.state).toBe('planned');
    expect(stateOf(stopped)).toMatchObject({ state: 'stopped', sent: 0 });
  });
});

describe('the income of the platform', () => {
  it('counts what a reseller owes and pays, without its discount', async () => {
    const one = await newReseller(owner, partners);
    const { businessId } = await newClient(owner, one.id);
    const sums = async () => {
      const found = await as('finance', readMoney);
      const of = (rows: { currency: string; amount: bigint }[]) =>
        rows.find(({ currency }) => currency === 'IRR')?.amount ?? 0n;
      return [of(found.monthly), of(found.got)] as const;
    };
    const before = await sums();
    const { rows } = await owner.query(
      `select x.id::text, x.amount::text from "PlanPrice" x join "Plan" p on p.id = x."planId"
       where p.code = 'basic' and x.period = 'month' and x.region = 'iran' order by x."validFrom" desc limit 1`,
    );
    const end = new Date(Date.now() + 30 * 86_400_000);
    await one.as('owner', (s) => s.sell({ businessId, priceId: rows[0].id, end, key: id() }));
    await one.as('finance', (s) => reportPayment(s, { amount: 7_000n, reference: '5544' }));
    const { payments } = await as('finance', (s) => readReseller(s, one.id));
    await as('finance', (s) =>
      decideResellerPayment(s, { id: payments[0]!.id, yes: true, reason: '' }, proof('finance')),
    );
    const after = await sums();
    expect(after[0] - before[0]).toBe((BigInt(rows[0].amount) * 70n) / 100n);
    expect(after[1] - before[1]).toBe(7_000n);
  });
});

describe('an announcement', () => {
  it('is hidden from customers of resellers unless it says so, and then does not name us', async () => {
    const [direct, theirs] = [await newClient(owner, null), await newClient(owner, mine.id)];
    const words = { titleFa: 'خبر', titleEn: 'News', textFa: 'متن', textEn: 'Text' };
    const make = async (toResellers: boolean, more: object = {}) => {
      const made = await as('owner', (s) =>
        saveAnnouncement(s, null, {
          kind: 'news',
          ...words,
          regions: [],
          planIds: [],
          ownersOnly: false,
          toResellers,
          // A minute ago, because the clocks of the test and of the database differ a little.
          startsAt: new Date(Date.now() - 60_000),
          endsAt: null,
          ...more,
        }),
      );
      await as('owner', (s) => publishAnnouncement(s, made, proof('owner')));
      return made;
    };
    await expect(make(true, { textFa: 'از AI فکر' })).rejects.toMatchObject(
      code('announcement.ours'),
    );
    const [ours, all] = [await make(false), await make(true)];
    const seen = async (client: typeof direct) =>
      (await asBoss(client, announcementsFor)).map((row) => row.id);
    expect(await seen(direct)).toEqual(expect.arrayContaining([ours, all]));
    expect(await seen(theirs)).toContain(all);
    expect(await seen(theirs)).not.toContain(ours);
  });
});

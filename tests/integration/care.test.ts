import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dismissTip, readChoices, saveChoices } from '@/lib/care/choices';
import { careDay } from '@/lib/care/plan';
import { queueTouch, sendCare } from '@/lib/care/send';
import type { Journey } from '@/lib/care/journeys';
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
import { journeys } from '@/lib/pilot/journeys';
import {
  careRules,
  decideTouch,
  markFixed,
  readCare,
  readJourneys,
  renewals,
  retentionDay,
  saveCareRules,
  saveJourney,
  todayOf,
  weeksOf,
} from '@/lib/platform/care';
import { platformProofOf } from '@/lib/platform/proof';
import { writeToProvider } from '@/lib/resellers/inbox';
import { dayIn } from '@/lib/time';
import { connect, urls } from '../support/database';
import { inBusiness, newMember } from '../support/members';
import { emptyPlatform, newStaff } from '../support/platform';
import { asPlatform, newClient, newReseller } from '../support/reseller';

type One = { businessId: string; boss: string };
const platform = openPlatform(urls.platform, 4);
let owner: Client;
let db: Database;
let partners: PartnerDatabase;
let staff: Record<PlatformRole, string>;
const DAY = 86_400_000;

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
});
afterAll(async () => {
  await owner.query(`update "CareJourney" set "isOn" = true, "textFa" = null, "textEn" = null,
    "needsYes" = code in ('unused_feature', 'use_falls', 'bad_experience', 'reason_fixed'),
    holdout = case when code in ('unused_feature', 'use_falls') then 10 else 0 end`);
  await owner.query(`delete from "PlatformSetting" where name = 'care.rules'`);
  await emptyPlatform(owner);
  await platform.close();
  await partners.close();
  await db.close();
  await owner.end();
});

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
const system = <T>({ businessId }: One, fn: (s: TenantScope) => Promise<T>) =>
  db.withTenant({ businessId, actor: { type: 'system', id: 'worker' } }, fn);
const asBoss = <T>({ businessId, boss }: One, fn: (s: TenantScope) => Promise<T>, user = boss) =>
  db.withTenant({ businessId, actor: { type: 'user', id: user } }, fn);
const code = (name: string) => ({ code: name });
const change = ({ businessId }: One, sql: string, more: unknown[] = []) =>
  inBusiness(owner, businessId, () => owner.query(sql, [businessId, ...more]));
/** The next noon in Tehran, never more than a day away whatever the time is now, and some days on. */
const HALF_PAST_EIGHT = 8.5 * 3_600_000;
const noon = (days = 0) =>
  new Date(Math.ceil((Date.now() - HALF_PAST_EIGHT) / DAY) * DAY + HALF_PAST_EIGHT + days * DAY);
const night = (days = 0) => new Date(noon(days).getTime() + 12 * 3_600_000);
/** Alerts belong to one person, so they are read as this person. */
const alerts = async (userId: string) => {
  await owner.query('begin');
  await owner.query("select set_config('app.user_id', $1, true)", [userId]);
  const { rows } = await owner.query('select kind, data from "Alert" order by id');
  await owner.query('commit');
  return rows as { kind: string; data: Record<string, string> }[];
};
const kinds = async (userId: string) => (await alerts(userId)).map(({ kind }) => kind);
const touches = (one: One) =>
  system(one, (s) => s.tx.careTouch.findMany({ orderBy: [{ priority: 'desc' }, { id: 'asc' }] }));
const states = async (one: One) =>
  (await touches(one)).map(({ journey, state, reason }) => [journey, state, reason]);

const KINDS = {
  weekly: 'weekly_weak',
  monthly: 'monthly_weak',
  first_result: 'first_result',
  anniversary: 'anniversary',
  after_leaving: 'after_leaving',
  welcome: 'welcome',
  first_steps: 'first_steps_channel',
} as const;
const NUMBERS = {
  answered: '0',
  unanswered: '1',
  approved: '0',
  deals: '0',
  before: '0',
  years: '1',
};
const put = (one: One, journey: keyof typeof KINDS, now: Date) =>
  system(one, (s) =>
    queueTouch(s, { journey, key: `${journey}:x`, kind: KINDS[journey], data: NUMBERS }, now),
  );
/** A proposal of a journey that waits for a yes. Its comparison group is left out here. */
const propose = async (
  one: One,
  journey: Journey,
  now: Date,
  data: Record<string, string> = {},
) => {
  await owner.query(`update "CareJourney" set holdout = 0 where code = $1`, [journey]);
  const kind = { use_falls: 'use_falls', bad_experience: 'sorry_late' }[journey as 'use_falls'];
  await system(one, (s) =>
    queueTouch(s, { journey, key: `${journey}:x`, kind: kind as 'use_falls', data }, now),
  );
  return (await touches(one)).find((row) => row.journey === journey)!.id;
};

describe('the queue of all journeys', () => {
  it('sends two in a week when many come at once, and the most important ones', async () => {
    const one = await newClient(owner, null);
    for (const name of ['anniversary', 'weekly', 'first_result', 'monthly'] as const)
      await put(one, name, noon());
    await put(one, 'after_leaving', noon());
    // Two workers at the same moment.
    await Promise.all([1, 2].map(() => system(one, (s) => sendCare(s, noon()))));
    // What the owner has to know does not count.
    expect((await kinds(one.boss)).toSorted()).toEqual([
      'after_leaving',
      'first_result',
      'monthly_weak',
    ]);
    await system(one, (s) => sendCare(s, noon(6)));
    expect(await kinds(one.boss)).toHaveLength(3);
    // After seven days there is place again. The report of the week is too old by then.
    await system(one, (s) => sendCare(s, noon(7.1)));
    expect(await states(one)).toEqual([
      ['after_leaving', 'sent', null],
      ['first_result', 'sent', null],
      ['monthly', 'sent', null],
      ['weekly', 'skipped', 'late'],
      ['anniversary', 'skipped', 'late'],
    ]);
  });

  it('looks at quiet hours and at the choice of the person when it sends', async () => {
    const one = await newClient(owner, null);
    await put(one, 'weekly', noon());
    await system(one, (s) => sendCare(s, night()));
    expect(await kinds(one.boss)).toEqual([]);
    // Turned off after it was queued.
    const choice = { off: ['weekly'], marketing: false, quietFrom: 21, quietTo: 9 };
    await asBoss(one, (s) => saveChoices(s, choice));
    await put(one, 'monthly', noon());
    await system(one, (s) => sendCare(s, noon(1)));
    expect(await kinds(one.boss)).toEqual(['monthly_weak']);
    expect(await states(one)).toContainEqual(['weekly', 'skipped', 'choice']);
    // One owner said no, the other did not.
    const other = await newMember(owner, one.businessId, { role: 'owner' });
    await system(one, (s) =>
      queueTouch(s, { journey: 'weekly', key: 'w2', kind: 'weekly_weak', data: NUMBERS }, noon(1)),
    );
    await system(one, (s) => sendCare(s, noon(2)));
    expect([await kinds(other), await kinds(one.boss)]).toEqual([
      ['weekly_weak'],
      ['monthly_weak'],
    ]);
    const wrong = { ...choice, off: ['welcome'] };
    await expect(asBoss(one, (s) => saveChoices(s, wrong))).rejects.toThrow();
  });

  it('tells every owner outside of the own quiet hours, once, and counts it as one message', async () => {
    const one = await newClient(owner, null);
    const other = await newMember(owner, one.businessId, { role: 'owner' });
    const quiet = { off: [], marketing: false };
    // No hour of the day suits both.
    await asBoss(one, (s) => saveChoices(s, { ...quiet, quietFrom: 21, quietTo: 9 }));
    await asBoss({ ...one, boss: other }, (s) =>
      saveChoices(s, { ...quiet, quietFrom: 9, quietTo: 21 }),
    );
    await put(one, 'weekly', noon());
    await system(one, (s) => sendCare(s, noon()));
    await system(one, (s) => sendCare(s, noon()));
    expect([await kinds(one.boss), await kinds(other)]).toEqual([['weekly_weak'], []]);
    await system(one, (s) => sendCare(s, night()));
    await system(one, (s) => sendCare(s, night()));
    expect([await kinds(one.boss), await kinds(other)]).toEqual([['weekly_weak'], ['weekly_weak']]);
    expect(await states(one)).toEqual([['weekly', 'sent', null]]);
  });

  it('stops at once when the goal is reached or the business writes', async () => {
    const [done, wrote] = [await newClient(owner, null), await newClient(owner, null)];
    for (const one of [done, wrote]) {
      await put(one, 'first_steps', noon());
      await put(one, 'monthly', noon());
    }
    await change(
      done,
      `insert into "AuditLog" ("businessId", "actorType", "actorId", action, "targetType", "targetId", after)
       values ($1, 'user', '${done.boss}', 'agent.transition', 'AgentRequest', 'x', '{"state":"approved"}')`,
    );
    await asBoss(wrote, (s) =>
      writeToProvider(s, {
        id: crypto.randomUUID(),
        subject: 'A question',
        text: 'How?',
        file: null,
      }),
    );
    expect(await states(wrote)).toContainEqual(['first_steps', 'stopped', 'answer']);
    for (const one of [done, wrote]) await system(one, (s) => sendCare(s, noon()));
    expect(await states(done)).toContainEqual(['first_steps', 'stopped', 'goal']);
    // A report asks for nothing, so an answer does not stop it.
    for (const { boss } of [done, wrote]) expect(await kinds(boss)).toEqual(['monthly_weak']);
  });

  it('cannot be sent by the program of a business without a yes', async () => {
    const one = await newClient(owner, null);
    const touch = await propose(one, 'use_falls', noon());
    await system(one, (s) => sendCare(s, noon()));
    expect(await kinds(one.boss)).toEqual([]);
    for (const data of [{ state: 'sent', sentAt: new Date() }, { state: 'waiting' }, { text: 'x' }])
      await expect(
        system(one, (s) => s.tx.careTouch.update({ where: { id: touch }, data })),
      ).rejects.toThrow();
    const row = { businessId: one.businessId, journey: 'use_falls', key: 'y', state: 'waiting' };
    await expect(
      system(one, (s) => s.tx.careTouch.create({ data: { ...row, expiresAt: noon(5) } })),
    ).rejects.toThrow(/no yes/);
  });

  it('leaves out the comparison group and still sees its result', async () => {
    await owner.query(`update "CareJourney" set holdout = 50 where code = 'use_falls'`);
    // One after the other: they share the connection of the owner of the database.
    const all: One[] = [];
    for (let i = 0; i < 8; i += 1) all.push(await newClient(owner, null));
    for (const one of all)
      await system(one, (s) =>
        queueTouch(
          s,
          { journey: 'use_falls', key: 'f', kind: 'use_falls', data: { days: '0' } },
          noon(),
        ),
      );
    const found = (await Promise.all(all.map(touches))).map(([row]) => row!.state);
    expect(new Set(found).size).toBeLessThanOrEqual(2);
    for (const state of found) expect(['held', 'proposed']).toContain(state);
    await owner.query(`update "CareJourney" set holdout = 0 where code = 'use_falls'`);
  });
});

describe('the reseller', () => {
  it('turns a journey off for its customers', async () => {
    const mine = await newReseller(owner, partners);
    const one = await newClient(owner, mine.id);
    await asPlatform(owner, () =>
      owner.query(
        `insert into "ResellerBrand" ("resellerId", name, "careOff", "updatedAt")
         values ($1, 'Sunny', '{monthly}', now())`,
        [mine.id],
      ),
    );
    for (const name of ['monthly', 'first_result'] as const) await put(one, name, noon());
    await system(one, (s) => sendCare(s, noon()));
    expect(await kinds(one.boss)).toEqual(['first_result']);
    expect(await states(one)).toContainEqual(['monthly', 'skipped', 'provider']);
  });
});

describe('the yes of a person of ours', () => {
  it('sends the changed text, with credit only after a proof and within the limit', async () => {
    const one = await newClient(owner, null);
    const touch = await propose(one, 'bad_experience', noon(), { cause: 'answers' });
    const send = (units: number, role: PlatformRole = 'support', proved = true) =>
      as(role, (s) =>
        decideTouch(s, touch, { kind: 'send', text: 'Sorry!', units }, proof(role, proved)),
      );
    await expect(send(0, 'finance')).rejects.toMatchObject(code('access.denied'));
    await expect(send(50, 'support', false)).rejects.toMatchObject(code('proof.needed'));
    await expect(send(101)).rejects.toMatchObject(code('care.too_much'));
    await send(50);
    await expect(send(50)).rejects.toMatchObject(code('care.over'));
    const { rows } = await inBusiness(owner, one.businessId, () =>
      owner.query(`select kind, units from "WalletEntry" where "businessId" = $1`, [
        one.businessId,
      ]),
    );
    expect(rows).toEqual([{ kind: 'gift', units: 50 }]);
    expect(await system(one, (s) => sendCare(s, noon()))).toBe(1);
    // Two connections wrote them, so their order is that of two clocks and says nothing.
    const got = await alerts(one.boss);
    expect(got.map(({ kind }) => kind).toSorted()).toEqual(['care_note', 'gift_given']);
    expect(got).toContainEqual({ kind: 'care_note', data: { text: 'Sorry!' } });
    const { rows: log } = await owner.query(
      `select action from "PlatformAuditLog" where "targetId" = $1`,
      [touch],
    );
    expect(log).toEqual([{ action: 'care.gift' }]);
  });

  it('gives no credit for another journey, and nothing goes out after a no or a call', async () => {
    const [a, b] = [await newClient(owner, null), await newClient(owner, null)];
    const [first, second] = [
      await propose(a, 'use_falls', noon()),
      await propose(b, 'use_falls', noon()),
    ];
    await expect(
      as('owner', (s) =>
        decideTouch(s, first, { kind: 'send', text: '', units: 10 }, proof('owner')),
      ),
    ).rejects.toMatchObject(code('care.no_gift'));
    await as('support', (s) => decideTouch(s, first, { kind: 'dismiss' }));
    await as('support', (s) => decideTouch(s, second, { kind: 'call' }));
    for (const one of [a, b]) {
      await system(one, (s) => sendCare(s, noon()));
      expect(await kinds(one.boss)).toEqual([]);
    }
  });

  it('is needed for the text and the rules of a journey, with a proof and a line in the log', async () => {
    const input = { isOn: true, needsYes: false, holdout: 0, textFa: '', textEn: '' };
    const save = (role: PlatformRole, more: object = {}, proved = true) =>
      as(role, (s) => saveJourney(s, 'weekly', { ...input, ...more }, proof(role, proved)));
    await expect(save('support')).rejects.toMatchObject(code('access.denied'));
    await expect(save('owner', {}, false)).rejects.toMatchObject(code('proof.needed'));
    await expect(save('owner', { textFa: '{phone}' })).rejects.toMatchObject(code('care.number'));
    await expect(save('owner', { holdout: 51 })).rejects.toMatchObject(code('care.holdout'));
    await save('owner', { textFa: 'جواب داده شد: {answered}' });
    const one = await newClient(owner, null);
    await put(one, 'weekly', noon());
    await system(one, (s) => sendCare(s, noon()));
    expect(await alerts(one.boss)).toMatchObject([
      { kind: 'care_note', data: { text: 'جواب داده شد: 0' } },
    ]);
    await save('owner', { isOn: false });
    expect(
      await system(one, (s) =>
        queueTouch(s, { journey: 'weekly', key: 'z', kind: 'weekly' }, noon()),
      ),
    ).toBe(false);
    await save('owner');
    const rules = { referralUnits: 200, referralMonth: 5, giftUnits: 100, bigFrom: 1000 };
    await as('owner', (s) => saveCareRules(s, rules, proof('owner')));
    expect((await as('owner', careRules)).bigFrom).toBe(10_000n);
    expect((await as('finance', readJourneys)).canEdit).toBe(false);
  });
});

describe('the daily plan', () => {
  it('helps to the first result, tells a birthday, and says it once', async () => {
    const [fresh, old] = [await newClient(owner, null), await newClient(owner, null)];
    const now = noon();
    await change(
      fresh,
      `update "Business" set "createdAt" = now() - interval '2 days' where id = $1`,
    );
    const born = new Date(now);
    born.setUTCFullYear(born.getUTCFullYear() - 1);
    await change(old, `update "Business" set "createdAt" = $2 where id = $1`, [born]);
    for (const one of [fresh, fresh, old, old]) await system(one, (s) => careDay(s, now));
    expect((await touches(fresh)).map(({ key }) => key)).toEqual(['first_steps:1']);
    const kept = (await touches(old)).map(({ journey }) => journey);
    // In a leap year of one of the two calendars the day may differ by one.
    const isSame = (day: Date) =>
      new Intl.DateTimeFormat('en-u-ca-persian', {
        month: 'numeric',
        day: 'numeric',
        timeZone: 'Asia/Tehran',
      }).format(day);
    if (isSame(born) === isSame(now))
      expect(kept.filter((name) => name === 'anniversary')).toHaveLength(1);
  });

  it('sees that the use has fallen, and asks once', async () => {
    const one = await newClient(owner, null);
    const now = noon();
    await change(
      one,
      `update "Business" set "createdAt" = now() - interval '90 days' where id = $1`,
    );
    await inBusiness(owner, one.businessId, () =>
      owner.query(
        `insert into "AuditLog" ("businessId", "actorType", "actorId", action, "targetType", "targetId", "createdAt")
         select $1, 'user', $2, 'contact.edit', 'Customer', 'x', $3::timestamptz - make_interval(days => 8 + n % 19)
         from generate_series(1, 90) n`,
        [one.businessId, one.boss, now],
      ),
    );
    await system(one, (s) => careDay(s, now));
    await system(one, (s) => careDay(s, new Date(now.getTime() + DAY)));
    const falls = (await touches(one)).filter(({ journey }) => journey === 'use_falls');
    expect(falls).toHaveLength(1);
    expect(falls[0]).toMatchObject({ state: 'proposed', data: { days: '0' } });
    const today = (await as('support', todayOf)).find(
      ({ businessId }) => businessId === one.businessId,
    );
    expect(today).toMatchObject({ journey: 'use_falls', why: { reason: 'use_falls' } });
  });

  it('gives a tip for what is really done, until it is used or refused twice', async () => {
    await owner.query(
      `update "CareJourney" set holdout = 0, "needsYes" = false where code = 'unused_feature'`,
    );
    const one = await newClient(owner, null);
    const now = noon();
    await change(
      one,
      `update "Business" set "createdAt" = now() - interval '20 days' where id = $1`,
    );
    await change(
      one,
      `insert into "AuditLog" ("businessId", "actorType", "actorId", action, "targetType", "targetId", after)
       values ($1, 'user', '${one.boss}', 'agent.transition', 'AgentRequest', 'x', '{"state":"approved"}')`,
    );
    const tips = async () =>
      (await touches(one)).filter(({ journey }) => journey === 'unused_feature');
    // Nothing is done yet that a feature could help with.
    await system(one, (s) => careDay(s, now));
    expect(await tips()).toEqual([]);
    await system(one, (s) =>
      queueTouch(
        s,
        {
          journey: 'unused_feature',
          key: 'tip:target:1',
          kind: 'tip_target',
          data: { feature: 'target' },
        },
        now,
      ),
    );
    await system(one, (s) => sendCare(s, now));
    const [tip] = await tips();
    const { sent } = await asBoss(one, readChoices);
    expect(sent.map(({ id }) => id)).toContain(tip!.id);
    const stranger = await newClient(owner, null);
    await expect(asBoss(stranger, (s) => dismissTip(s, tip!.id))).rejects.toMatchObject(
      code('not_found'),
    );
    await asBoss(one, (s) => dismissTip(s, tip!.id));
    expect((await tips())[0]!.reason).toBe('dismissed');
    await owner.query(`update "CareJourney" set "needsYes" = true where code = 'unused_feature'`);
  });
});

describe('the numbers of /admin', () => {
  it('are the same as a second question to the database', async () => {
    const one = await newClient(owner, null);
    const events = (rows: [string, number, number][]) =>
      Promise.all(
        rows.map(([ago, before, monthly]) =>
          change(
            one,
            `insert into "SubscriptionEvent" ("businessId", kind, "planId", monthly, before, currency, reason, "createdAt")
             select $1, 'cancelled', id, ${monthly}, ${before}, 'IRR', 'price', now() - interval '${ago}' from "Plan" where code = 'basic'`,
          ),
        ),
      );
    for (const row of [
      ['3 minutes', 0, 100],
      ['2 minutes', 100, 0],
      ['1 minute', 0, 100],
    ] as const)
      await events([[...row]]);
    const now = new Date();
    const [week] = await as('finance', (s) => weeksOf(s, now, 1));
    const from = `(date_trunc('day', now() at time zone 'Asia/Tehran')
      - make_interval(days => (extract(dow from now() at time zone 'Asia/Tehran')::int + 1) % 7)) at time zone 'Asia/Tehran'`;
    const { rows } = await asPlatform(owner, async () => {
      for (const name of ['Business', 'SubscriptionEvent'])
        await owner.query(`alter table "${name}" no force row level security`);
      const found = await owner.query(`select
        (select count(*)::int from "Business" where "createdAt" >= ${from}) as fresh,
        (select count(*)::int from (select 1 from "SubscriptionEvent" where before > 0 and monthly = 0
          and "createdAt" >= ${from} group by "businessId") x) as "gone"`);
      for (const name of ['Business', 'SubscriptionEvent'])
        await owner.query(`alter table "${name}" force row level security`);
      return found;
    });
    expect(week).toMatchObject(rows[0]);
    expect(week!.back).toBeGreaterThanOrEqual(1);
    const { all, parts } = await as('finance', (s) =>
      renewals(s, dayIn(now, 'Asia/Tehran'), 'plan'),
    );
    expect(parts.reduce((sum, { renewal }) => sum + renewal.start, 0)).toBe(all.start);
    const page = await as('finance', readCare);
    expect(page.canDecide).toBe(false);
    expect(page.reasons.some(({ reason }) => reason === 'price')).toBe(true);
    await expect(as('technical', readCare)).rejects.toMatchObject(code('access.denied'));
  });

  it('come once a day from the agent, which writes nothing else', async () => {
    const before = await owner.query(`select count(*)::int as n from "CareTouch"`);
    await retentionDay(platform);
    await retentionDay(platform);
    const { rows } = await owner.query(`select data from "PlatformBrief" where kind = 'retention'`);
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0].data).toSorted()).toEqual(['calls', 'gone', 'risk', 'waiting']);
    expect((await owner.query(`select count(*)::int as n from "CareTouch"`)).rows).toEqual(
      before.rows,
    );
  });
});

it('a reason that was put right leads to one proposal, only for who left for it', async () => {
  const [left, other] = [await newClient(owner, null), await newClient(owner, null)];
  for (const [one, reason] of [
    [left, 'price'],
    [other, 'hard'],
  ] as const) {
    await change(one, `update "Subscription" set status = 'ended' where "businessId" = $1`);
    await change(
      one,
      `insert into "SubscriptionEvent" ("businessId", kind, "planId", monthly, before, currency, reason, "createdAt")
       select $1, 'cancelled', id, 0, 100, 'IRR', $2, now() - interval '20 days' from "Plan" where code = 'basic'`,
      [reason],
    );
  }
  await as('support', (s) => markFixed(s, 'price'));
  for (const one of [left, left, other]) await system(one, (s) => careDay(s, noon()));
  const of = async (one: One) =>
    (await touches(one)).filter(({ journey }) => journey === 'reason_fixed');
  expect([(await of(left)).length, (await of(other)).length]).toEqual([1, 0]);
  const [row] = await of(left);
  expect(row).toMatchObject({ state: 'proposed', marketing: true });
  await as('support', (s) => decideTouch(s, row!.id, { kind: 'send', text: '', units: 0 }));
  // Such news needs the consent of the person, also after our yes.
  await system(left, (s) => sendCare(s, noon()));
  expect((await of(left))[0]).toMatchObject({ state: 'skipped', reason: 'choice' });
  expect(await kinds(left.boss)).toEqual([]);
  await journeysStay(left);
});
/** The first daily part still runs for a business that has left. */
const journeysStay = (one: One) => system(one, journeys);

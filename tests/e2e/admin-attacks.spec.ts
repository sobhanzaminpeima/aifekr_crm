import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { Client } from 'pg';
import { hashToken, newToken } from '../../src/lib/accounts/token';
import { createBusiness } from '../../src/lib/business/create';
import { LIMITS } from '../../src/lib/plans/limits';
import { messagesOf } from '../../src/messages';
import { connect, newUser, testDatabase, urls } from '../support/database';
import { inBusiness, newMember } from '../support/members';
import { emptyPlatform, newStaff } from '../support/platform';
import { PLATFORM_TABLE } from '../support/platform-table';

// What somebody can send to /admin without its pages: raw requests to the real server, to every page
// and every server action. The names and numbers of the actions come from the build itself, so an
// action that a later stage adds is among them, and has no line in CASES until somebody writes one.
const PORT = 3117;
const APP = `http://localhost:${PORT}`;
const SOMEBODY = '01900000-0000-7000-8000-00000000abcd';
const DENIED = messagesOf.fa.platform.problems.denied;

test.describe.configure({ timeout: 240_000 });

type Role = 'owner' | 'support' | 'finance' | 'technical';
const ROLES: Role[] = ['owner', 'support', 'finance', 'technical'];
/** `pages`: where the build has put it. An action that is sent to another page does not run. */
type Action = { id: string; name: string; file: string; pages: string[] };

let server: ChildProcess;
let output = '';
let owner: Client;
let actions: Action[] = [];
const staff = {} as Record<Role, { id: string; cookie: string }>;
let business = '';
let boss = '';
let bossCookie = '';
let managerCookie = '';
const ids = {} as Record<
  'plan' | 'announcement' | 'mass' | 'access' | 'reseller' | 'thread',
  string
>;

const adminCookie = (token: string) => `__Secure-crm-admin=${token}`;

async function newAppSession(userId: string) {
  const token = newToken();
  const { rows } = await owner.query(
    `insert into "Session" ("userId", "currentBusinessId", "expiresAt", "provedAt", "provedWith")
     values ($1, $2, now() + interval '1 day', now(), 'passkey') returning "id"::text`,
    [userId, business],
  );
  await owner.query('insert into "SessionToken" ("sessionId", "tokenHash") values ($1, $2)', [
    rows[0].id,
    hashToken(token),
  ]);
  return token;
}

test.beforeAll(async () => {
  owner = await connect('owner');
  await emptyPlatform(owner);
  await owner.query('truncate "PlatformRateCount"');
  for (const role of ROLES) {
    const id = await newStaff(owner, { role });
    const token = newToken();
    await owner.query(
      `insert into "PlatformSession" ("staffId", "tokenHash", "provedWith", "expiresAt")
       values ($1, $2, 'passkey', now() + interval '1 hour')`,
      [id, hashToken(token)],
    );
    staff[role] = { id, cookie: adminCookie(token) };
  }
  // A customer with an owner and a manager.
  boss = await newUser(owner);
  const db = testDatabase(1);
  ({ businessId: business } = await createBusiness(db, {
    userId: boss,
    name: 'حمله',
    region: 'iran',
    industry: 'clinic',
    branch: 'یک',
  }));
  await db.close();
  const manager = await newMember(owner, business, { role: 'manager' });
  bossCookie = await newAppSession(boss);
  managerCookie = await newAppSession(manager);

  ids.plan = (await owner.query(`select "id"::text from "Plan" where "code" = 'basic'`)).rows[0].id;
  const platform = await connect('platform');
  await platform.query("select set_config('app.staff_id', $1, false)", [staff.owner.id]);
  ids.announcement = (
    await platform.query(
      `insert into "Announcement" ("kind", "titleFa", "titleEn", "textFa", "textEn", "startsAt",
         "publishedAt", "createdById")
       values ('important', '<img src=x onerror=window.hacked=1>', '<b>x</b>',
         '<script>window.hacked=1</script> javascript:alert(1)', '<script>window.hacked=1</script>',
         now(), now(), $1) returning "id"::text`,
      [staff.owner.id],
    )
  ).rows[0].id;
  ids.mass = (
    await platform.query(
      `insert into "MassAction" ("action", "details", "total", "createdById") values
       ('business.suspend', $1, 1, $2) returning "id"::text`,
      [
        JSON.stringify({ filter: {}, change: { kind: 'business.suspend' }, reason: 'نمونه' }),
        staff.owner.id,
      ],
    )
  ).rows[0].id;
  await platform.query(
    `update "MassAction" set "status" = 'done', "endedAt" = now() where "id" = $1`,
    [ids.mass],
  );
  ids.reseller = (
    await platform.query(
      `insert into "Reseller" ("name", "region", "status") values ('<b>x</b>', 'iran', 'active')
       returning "id"::text`,
    )
  ).rows[0].id;
  ids.thread = (
    await platform.query(
      `insert into "PartnerThread" ("resellerId", "subject", "lastSide", "updatedAt")
       values ($1, '<img src=x onerror=window.hacked=1>', 'us', now()) returning "id"::text`,
      [ids.reseller],
    )
  ).rows[0].id;
  ids.access = (
    await platform.query(`select request_support($1, 'read', 2, 'کمک')::text as id`, [business])
  ).rows[0].id;
  await platform.end();

  const manifest = JSON.parse(
    readFileSync('.next/server/server-reference-manifest.json', 'utf8'),
  ) as {
    node: Record<string, { exportedName: string; filename: string; workers: object }>;
  };
  actions = Object.entries(manifest.node).map(([id, { exportedName, filename, workers }]) => ({
    id,
    pages: Object.keys(workers),
    name: exportedName,
    file: filename,
  }));

  const args = ['tools/local.mjs', 'tools/next.mjs', 'start', '-H', 'localhost', '-p', `${PORT}`];
  server = spawn(process.execPath, args, {
    env: {
      ...process.env,
      CRM_APP_URL: APP,
      CRM_LOG_LEVEL: 'debug',
      CRM_DATABASE_URL: urls.app,
      CRM_ADMIN: 'on',
      CRM_ADMIN_DATABASE_URL: urls.platform,
      CRM_ADMIN_ADDRESSES: '127.0.0.1,::1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const stream of [server.stdout!, server.stderr!]) {
    stream.on('data', (chunk: Buffer) => (output += chunk.toString()));
  }
  await expect
    .poll(
      () =>
        fetch(`${APP}/api/health/live`).then(
          (r) => r.status,
          () => 0,
        ),
      { timeout: 60_000 },
    )
    .toBe(200);
});
test.afterAll(async () => {
  if (process.platform === 'win32' && server) {
    spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  } else server?.kill();
  await emptyPlatform(owner);
  // Without a person of the platform there is no reference that would remove these with them.
  await owner.query('truncate "Announcement" cascade');
  await owner.query(`delete from "FeatureFlag" where "name" in ('ab', 'x')`);
  await owner.end();
});

type Asked = { cookie?: string; from?: string; path?: string };
const get = (path: string, { cookie, from }: Asked = {}, more: RequestInit = {}) =>
  fetch(APP + path, {
    redirect: 'manual',
    ...more,
    headers: {
      ...(cookie && { cookie }),
      ...(from && { 'x-forwarded-for': from }),
      ...more.headers,
    },
  });

/** A page that holds this action, with a target that exists. */
function pageOf(id: string): string {
  const pages = actions.find((one) => one.id === id)!.pages;
  const page = pages.find((one) => one.includes('[id]')) ?? pages[0]!;
  const kind = page.split('/')[3] ?? '';
  const targets: Record<string, string> = {
    businesses: business,
    staff: staff.support.id,
    plans: ids.plan,
    announcements: ids.announcement,
    mass: ids.mass,
    support: ids.access,
    messages: ids.thread,
    resellers: ids.reseller,
  };
  return page
    .replace(/^app|\/page$/g, '')
    .replace('/(work)', '')
    .replace('[id]', targets[kind] ?? '');
}

/**
 * A page is sent while it is made, so a redirect or an unknown page may stand inside an answer that
 * began with 200. The answer to a browser is the same as with a header.
 */
async function open(path: string, asked: Asked = {}) {
  const answer = await get(path, asked);
  const html = await answer.text();
  const inside = /http-equiv="refresh" content="\d+;url=([^"]+)"/.exec(html)?.[1];
  const to = (answer.headers.get('location') ?? inside ?? '').replace(APP, '');
  const isMissing = answer.status === 404 || html.includes('NEXT_HTTP_ERROR_FALLBACK;404');
  const status = isMissing ? 404 : to ? 307 : answer.status;
  return { status, to: to.replaceAll('&amp;', '&'), html };
}

/** As React writes the arguments of a server action. */
function bodyOf(args: readonly unknown[]): FormData {
  const body = new FormData();
  let parts = 0;
  const written = args.map((arg) => {
    if (arg === undefined) return '$undefined';
    if (!(arg instanceof FormData)) return arg;
    const part = (++parts).toString(16);
    for (const [name, value] of arg.entries()) body.append(`_${part}_${name}`, value);
    return `$K${part}`;
  });
  body.append('0', JSON.stringify(written));
  return body;
}
async function send(id: string, args: readonly unknown[], { cookie, from, path }: Asked = {}) {
  const answer = await get(
    path ?? pageOf(id),
    { cookie, from },
    {
      method: 'POST',
      headers: { 'next-action': id, origin: APP, accept: 'text/x-component' },
      body: bodyOf(args),
    },
  );
  return {
    status: answer.status,
    to: answer.headers.get('x-action-redirect') ?? answer.headers.get('location') ?? '',
    cookies: answer.headers.getSetCookie(),
    text: await answer.text(),
  };
}

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
};
const why = { reason: 'حمله‌ی آزمایشی' };
const empty = { startDay: '', startTime: '', endDay: '', endTime: '' };
const words = { titleFa: 'خبر', titleEn: 'News', textFa: 'متن', textEn: 'Text' };
const plan = {
  ...{ nameFa: 'ن', nameEn: 'n', position: '9', modules: '' },
  ...Object.fromEntries(LIMITS.map((name) => [name, '1'])),
};
/** Every action of /admin that belongs to a role: the file, the name, what it needs, what is sent. */
const CASES: readonly [file: string, name: string, needs: string, args: () => unknown[]][] = [
  ['accounts', 'lookUp', 'account.view', () => [form({ phone: '+12025550199' })]],
  ['accounts', 'setStatus', 'account.close', () => ['+12025550199', false, form(why)]],
  [
    'announcements',
    'create',
    'announcement.edit',
    () => [form({ kind: 'news', ...words, regions: '', planIds: SOMEBODY, ...empty })],
  ],
  [
    'announcements',
    'save',
    'announcement.edit',
    () => [SOMEBODY, form({ kind: 'news', ...words, regions: '', planIds: '', ...empty })],
  ],
  ['announcements', 'publish', 'announcement.publish', () => [SOMEBODY]],
  ['announcements', 'withdraw', 'announcement.publish', () => [SOMEBODY]],
  ['approvals', 'answerApproval', 'approval.decide', () => [SOMEBODY, true]],
  ['approvals', 'takeBackApproval', 'approval.view', () => [SOMEBODY]],
  [
    'messages',
    'start',
    'message.send',
    () => ['businesses', form({ id: SOMEBODY, toId: SOMEBODY, subject: 'Hello', text: 'x' })],
  ],
  [
    'coupons',
    'addCoupon',
    'coupon.edit',
    () => [form({ code: 'ATTACK01', percent: '10', maxUses: '1', endDay: '', planIds: '' })],
  ],
  ['agents', 'setStopped', 'agent.stop', () => ['agent', 'all', false]],
  [
    'agents',
    'setCeiling',
    'agent.stop',
    () => ['industries', 'insurance', form({ level: 'suggest' })],
  ],
  ['settings', 'setMaintenance', 'maintenance.switch', () => [true, form({ minutes: '1' })]],
  ['coupons', 'retire', 'coupon.edit', () => [SOMEBODY]],
  ['messages', 'reply', 'message.send', () => [SOMEBODY, form({ text: 'x' })]],
  ['messages', 'close', 'message.send', () => [SOMEBODY]],
  // Whoever may send may stop, and without a new proof: the same people as here.
  ['messages', 'stopMany', 'message.send', () => [SOMEBODY]],
  [
    'messages',
    'sendMany',
    'mailing.send',
    () => [
      form({
        ...{ id: SOMEBODY, target: 'resellers', region: '', plan: '', subscription: '' },
        ...{ level: 'gold', subject: 'Hello', text: 'x', day: '', time: '', typed: '0' },
      }),
    ],
  ],
  [
    'resellers',
    'create',
    'reseller.edit',
    () => [form({ id: SOMEBODY, name: 'x', region: 'iran', person: 'x', phone: 'x', note: '' })],
  ],
  ['resellers', 'setStatus', 'reseller.edit', () => [SOMEBODY, 'stopped', form(why)]],
  [
    'resellers',
    'offer',
    'reseller.edit',
    () => [
      SOMEBODY,
      form({
        ...{ level: 'start', percent: '30', maxPercent: '40', lowPercent: '20' },
        ...{ minBusinesses: '5', dueDays: '10', blockDays: '10', graceDays: '30', trialDays: '14' },
        ...{ steps: '', minFrom: '', creditLimit: '1000', currency: 'IRR', note: '' },
      }),
    ],
  ],
  ['resellers', 'decidePayment', 'money.confirm', () => [ids.reseller, SOMEBODY, false, form(why)]],
  [
    'resellers',
    'correct',
    'reseller.correct',
    () => [SOMEBODY, SOMEBODY, form({ direction: 'less', amount: '10', currency: 'IRR', ...why })],
  ],
  ['resellers', 'move', 'business.move', () => [SOMEBODY, form({ toId: 'us', ...why })]],
  ['resellers', 'takeBack', 'business.move', () => [SOMEBODY]],
  ['retention', 'approve', 'care.decide', () => [SOMEBODY, form({ text: '', units: '' })]],
  ['retention', 'put', 'care.decide', () => [SOMEBODY, 'dismiss']],
  ['retention', 'fixed', 'care.decide', () => ['price']],
  [
    'retention',
    'edit',
    'care.edit',
    () => ['weekly', form({ isOn: 'on', holdout: '0', textFa: '', textEn: '' })],
  ],
  [
    'retention',
    'editRules',
    'care.edit',
    () => [
      form({ referralUnits: '200', referralMonth: '5', giftUnits: '100', bigFrom: '5000000' }),
    ],
  ],
  ['erasures', 'askForErasure', 'business.erase', () => [SOMEBODY, form(why)]],
  ['erasures', 'acceptErasure', 'business.erase', () => [SOMEBODY]],
  ['health', 'retryEvents', 'jobs.retry', () => []],
  [
    'businesses',
    'create',
    'business.create',
    () => [
      form({
        id: SOMEBODY,
        phone: 'x',
        owner: 'x',
        name: 'x',
        region: 'iran',
        industry: 'clinic',
        branch: 'x',
      }),
    ],
  ],
  [
    'businesses',
    'search',
    'business.view',
    () => [form({ q: '+12025550199', status: '', plan: '', region: '', subscription: '' })],
  ],
  ['businesses', 'suspend', 'business.suspend', () => [SOMEBODY, form(why)]],
  ['businesses', 'reopen', 'business.suspend', () => [SOMEBODY, form(why)]],
  ['businesses', 'askClosing', 'business.close', () => [SOMEBODY, form(why)]],
  ['businesses', 'close', 'business.close', () => [SOMEBODY, form({ ...why, typed: 'x' })]],
  [
    'businesses',
    'savePlan',
    'business.plan',
    () => [
      SOMEBODY,
      form({ planId: SOMEBODY, price: 'none', status: 'active', endDay: '', ...why }),
    ],
  ],
  [
    'businesses',
    'saveLimit',
    'business.limits',
    () => [SOMEBODY, 'users', form({ source: 'own', value: '5', ...why })],
  ],
  ['businesses', 'flipModule', 'business.modules', () => [SOMEBODY, 'projects', true]],
  [
    'businesses',
    'saveChoice',
    'flag.edit',
    () => [SOMEBODY, 'x.y', form({ choice: 'on', ...why })],
  ],
  ['businesses', 'saveNote', 'business.note', () => [SOMEBODY, form({ text: 'x' })]],
  ['businesses', 'dropNote', 'business.note', () => [SOMEBODY, SOMEBODY]],
  ['flags', 'addFlag', 'flag.edit', () => [form({ name: '!', percent: '5' })]],
  ['flags', 'saveShare', 'flag.edit', () => ['not.there', form({ percent: '5' })]],
  [
    'mass',
    'start',
    'mass.run',
    () => [{ status: 'active' }, 'business.suspend', '', form({ ...why, typed: 'x' })],
  ],
  ['mass', 'stop', 'mass.stop', () => [SOMEBODY]],
  ['plans', 'create', 'plan.edit', () => [form({ ...plan, code: '!' })]],
  ['plans', 'save', 'plan.edit', () => [SOMEBODY, form(plan)]],
  ['plans', 'setRetired', 'plan.edit', () => [SOMEBODY, true]],
  [
    'plans',
    'savePrice',
    'plan.edit',
    () => [SOMEBODY, form({ period: 'month', currency: 'IRR', amount: '1000', fromDay: '' })],
  ],
  ['money', 'confirm', 'money.confirm', () => [SOMEBODY, form({ receipt: '12345' })]],
  ['money', 'refuse', 'money.confirm', () => [SOMEBODY, form(why)]],
  ['money', 'askRefund', 'money.refund_large', () => [SOMEBODY, form(why)]],
  ['money', 'returned', 'money.refund', () => [SOMEBODY, form({ trace: '12345' })]],
  ['money', 'decide', 'dispute.decide', () => [SOMEBODY, true, form(why)]],
  [
    'money',
    'rules',
    'money.rules',
    // Wrong on purpose: the owner may do it, and nothing changes.
    () => [form({ graceDays: '0', trialDays: '0', refundDays: '0', noticeDays: '0' })],
  ],
  [
    'money',
    'add',
    'money.rules',
    () => [
      form({ kind: 'credit', nameFa: '', nameEn: '', units: '0', currency: 'IRR', amount: '0' }),
    ],
  ],
  ['money', 'retire', 'money.rules', () => [SOMEBODY]],
  [
    'settings',
    'saveSms',
    'setting.edit',
    () => [
      form({
        provider: 'bad',
        line: '',
        template: '',
        priority: '',
        price: '',
        credit: '',
        limit: '',
        type: '',
        mode: '',
        key: '',
        revision: '',
      }),
    ],
  ],
  [
    'settings',
    'saveRelease',
    'setting.edit',
    () => [form({ target: 'invalid', revision: '', op: 'rollback' })],
  ],
  ['settings', 'save', 'setting.edit', () => [form({ phone: 'x', email: '' })]],
  [
    'staff',
    'inviteColleague',
    'staff.edit',
    () => [form({ login: '!', name: 'x', phone: '', role: 'support' })],
  ],
  ['staff', 'makeNewLink', 'staff.edit', () => [SOMEBODY]],
  ['staff', 'saveRole', 'staff.edit', () => [SOMEBODY, form({ role: 'finance' })]],
  ['staff', 'makeOwner', 'staff.make_owner', () => [SOMEBODY]],
  ['staff', 'closeAccount', 'staff.edit', () => [SOMEBODY]],
  ['staff', 'openAccount', 'staff.edit', () => [SOMEBODY]],
  ['staff', 'askSecondPerson', 'staff.make_owner', () => [SOMEBODY, 'role', form(why)]],
  ['staff', 'makeEmergency', 'staff.emergency', () => [form({ login: '!' })]],
  ['staff', 'replaceEmergencyCodes', 'staff.emergency', () => []],
  ['staff', 'closeEmergency', 'staff.emergency', () => []],
  [
    'support',
    'ask',
    'support.request',
    () => [SOMEBODY, form({ ...why, hours: '1', scope: 'read' })],
  ],
  ['support', 'take', 'support.enter', () => [SOMEBODY]],
  ['support', 'end', 'support.view', () => [SOMEBODY]],
];
const WORK = 'src/app/admin/(work)/';
const idOf = (file: string, name: string) => {
  const found = actions.find(
    (one) => one.name === name && one.file.startsWith(`${WORK}${file}/actions.ts`),
  );
  if (!found) throw new Error(`No action ${file}/${name}`);
  return found.id;
};

const TABLE = new Map(
  PLATFORM_TABLE.trim()
    .split('\n')
    .slice(1)
    .map((line) => {
      const [name, ...rest] = line.trim().split(/\s+/);
      const roles = ROLES.filter((_, i) => rest[i] === 'x');
      return [name!, { roles, proof: rest.includes('proof') }] as const;
    }),
);

/** Everything that differs from one request to the next, or repeats the asked address. */
const plain = (html: string) =>
  html
    .replaceAll(/nonce="[^"]*"/g, '')
    .replaceAll(/'nonce-[^']*'/g, '')
    .replaceAll(/\\?"nonce\\?":\\?"[^"\\]*\\?"/g, '');
const headersOf = (answer: Response) =>
  Object.fromEntries(
    [...answer.headers]
      .filter(([name]) => !['date', 'content-length', 'etag'].includes(name))
      .map(([name, value]) => [name, plain(value).replaceAll(/nonce-[\w+/=]+/g, '')]),
  );

const STRANGER = '203.0.113.9';
const ADDRESSES = [
  '/admin',
  '/admin/',
  '/admin/staff',
  '/admin/signin',
  '/admin/signin/second',
  '/admin/signin/emergency',
  '/admin/signin/setup',
  '/admin/prove?next=/admin',
  '/%61dmin/signin',
  '/%2561dmin/signin',
  '/ADMIN/signin',
  '//admin/signin',
  '/admin%2fsignin',
  '/x/../admin/signin',
  '/admin/there-is-nothing',
];

test('closed for this address: every page is an unknown page, in every way of asking', async () => {
  const found: string[] = [];
  const nothing = await get('/there-is-nothing', { from: STRANGER });
  const text = plain(await nothing.text()).replaceAll('there-is-nothing', 'admin');
  for (const path of ADDRESSES) {
    for (const from of [STRANGER, `127.0.0.1, ${STRANGER}`, `127.0.0.1,::1,${STRANGER}`, 'x']) {
      const answer = await get(path, { from, cookie: staff.owner.cookie });
      const body = plain(await answer.text());
      // Next.js itself makes one slash of two, for every address.
      if (answer.status === 308) continue;
      if (answer.status !== 404) found.push(`${path} from ${from}: ${answer.status}`);
      if (/ورود همکاران|crm-admin/.test(body)) found.push(`${path}: words of /admin`);
      if (path === '/admin' && body.length !== text.length) {
        found.push(`${path}: ${body.length} letters, an unknown page has ${text.length}`);
      }
      const [is, other] = [headersOf(answer), headersOf(nothing)];
      const differs = [...new Set([...Object.keys(is), ...Object.keys(other)])].filter(
        (name) => is[name] !== other[name],
      );
      if (differs.length) found.push(`${path} from ${from}: header ${differs.join(', ')}`);
    }
    for (const [method, headers] of [
      ['HEAD', {}],
      ['OPTIONS', {}],
      ['GET', { rsc: '1' }],
      ['GET', { rsc: '1', 'next-router-prefetch': '1' }],
      ['GET', { 'x-middleware-subrequest': 'src/proxy:src/proxy:src/proxy:src/proxy:src/proxy' }],
      ['GET', { 'x-middleware-rewrite': '/admin/signin' }],
      ['GET', { 'x-forwarded-host': 'localhost', forwarded: 'for=127.0.0.1', 'x-real-ip': '::1' }],
      ['POST', { origin: APP }],
      ['PUT', { origin: APP }],
    ] as [string, Record<string, string>][]) {
      const more = { method, headers };
      const asked = { from: STRANGER, cookie: staff.owner.cookie };
      const is = await get(path, asked, more);
      const other = await get('/there-is-nothing', { from: STRANGER }, more);
      await other.text();
      const body = await is.text();
      if (is.status === 308) continue;
      if (is.status < 400 || /ورود همکاران/.test(body)) {
        if (is.status !== other.status) found.push(`${method} ${path}: ${is.status}`);
      }
    }
  }
  expect([...new Set(found)]).toEqual([]);
});

test('closed or not signed in: no server action does anything, from any address of the site', async () => {
  const count = async () =>
    Number((await owner.query('select count(*) from "PlatformAuditLog"')).rows[0].count);
  const before = await count();
  const found: string[] = [];
  const mine = actions.filter(({ file }) => file.startsWith('src/app/admin/'));
  expect(mine.length).toBeGreaterThan(60);
  for (const { id, name, file } of mine) {
    const known = CASES.find(
      ([place, one]) => file.startsWith(`${WORK}${place}/a`) && one === name,
    );
    const args = known ? known[3]() : [form({ code: '123456' }), form({ code: '123456' })];
    const tries: [string, Asked][] = [
      ['closed, owner', { from: STRANGER, cookie: staff.owner.cookie }],
      ['closed, through /signin', { from: STRANGER, cookie: staff.owner.cookie, path: '/signin' }],
      ['closed, through /', { from: STRANGER, cookie: staff.owner.cookie, path: '/' }],
    ];
    if (!file.includes('/signin/')) {
      tries.push(
        ['nobody', {}],
        ['session of /app', { cookie: `__Host-crm-session=${bossCookie}` }],
        ['token of /app in the cookie of /admin', { cookie: adminCookie(bossCookie) }],
        ['nobody, through /signin', { path: '/signin' }],
      );
    }
    for (const [who, asked] of tries) {
      const answer = await send(id, args, asked);
      // "{}": the page does not hold this action, so it did not run.
      const isRefused =
        answer.status === 404 || answer.text === '{}' || (name === 'signOutOfAdmin' && !asked.from);
      if (!isRefused) found.push(`${file} ${name}, ${who}: ${answer.status} ${answer.to}`);
    }
  }
  expect(found).toEqual([]);
  expect(await count()).toBe(before);
});

test('a session of /admin opens nothing in /app', async () => {
  const token = staff.owner.cookie.split('=')[1]!;
  for (const cookie of [staff.owner.cookie, `__Host-crm-session=${token}`]) {
    const answer = await open('/app/audit', { cookie });
    expect(answer.status).toBe(307);
    expect(answer.to).toContain('/signin');
  }
  const here = await get('/app/audit', { cookie: `__Host-crm-session=${bossCookie}` });
  expect(here.status).toBe(200);
});

test('every role against every action, with and without a fresh proof', async () => {
  const missing = actions
    .filter(({ file }) => file.startsWith(WORK) && !/\/(?:me|prove)\//.test(file))
    .filter(({ file, name }) => file !== `${WORK}actions.ts` && name !== 'endSession')
    .filter(
      ({ file, name }) =>
        !CASES.some(([place, one]) => file.startsWith(`${WORK}${place}/a`) && one === name),
    );
  expect(missing).toEqual([]);

  const found: string[] = [];
  for (const isFresh of [true, false]) {
    for (const role of ROLES) {
      for (const [file, name, needs, args] of CASES) {
        await owner.query(
          `update "PlatformSession" set "lastSeenAt" = now(),
             "provedAt" = now() - make_interval(mins => $1)`,
          [isFresh ? 0 : 6],
        );
        const { roles, proof } = TABLE.get(needs)!;
        const answer = await send(idOf(file, name), args(), { cookie: staff[role].cookie });
        const isDenied = answer.text.includes(DENIED) || answer.to.includes('/admin/no-access');
        const wantsProof = answer.to.includes('/admin/prove');
        if (answer.text === '{}') found.push(`${file}/${name}: was not run`);
        const label = `${role} ${file}/${name} ${isFresh ? 'fresh' : 'old'}`;
        if (answer.status >= 500) found.push(`${label}: ${answer.status}`);
        if (roles.includes(role) ? isDenied : !isDenied) {
          found.push(
            `${label}: ${isDenied ? 'denied' : 'not denied'} ${answer.status} ${answer.to}`,
          );
        }
        if (roles.includes(role) && wantsProof !== (proof && !isFresh)) {
          found.push(`${label}: proof ${wantsProof ? 'asked' : 'not asked'}`);
        }
      }
    }
  }
  expect(found).toEqual([]);
});

const PAGES: readonly [path: () => string, needs?: string][] = [
  [() => ''],
  [() => '/me'],
  [() => '/me/alerts'],
  [() => '/me/authenticator'],
  [() => '/me/codes'],
  [() => '/me/passkeys'],
  [() => '/me/password'],
  [() => '/me/sessions'],
  [() => '/no-access'],
  [() => '/accounts', 'account.view'],
  [() => '/adviser', 'adviser.view'],
  [() => '/agents', 'agent.view'],
  [() => '/announcements', 'announcement.view'],
  [() => '/announcements/new', 'announcement.edit'],
  [() => '/coupons', 'money.view'],
  [() => `/announcements/${ids.announcement}`, 'announcement.view'],
  [() => '/approvals', 'approval.view'],
  [() => '/audit', 'audit.view'],
  [() => '/businesses', 'business.view'],
  [() => '/businesses/new', 'business.create'],
  [() => `/businesses/${business}`, 'business.view'],
  [() => '/copies', 'backup.view'],
  [() => '/erasures', 'erasure.view'],
  [() => '/flags', 'flag.view'],
  [() => '/health', 'health.view'],
  [() => '/mass', 'mass.stop'],
  [() => '/mass/new', 'mass.run'],
  [() => `/mass/${ids.mass}`, 'mass.stop'],
  [() => '/money', 'money.view'],
  [() => '/money/sale', 'money.view'],
  [() => '/disputes', 'dispute.view'],
  [() => '/plans', 'plan.view'],
  [() => '/plans/new', 'plan.edit'],
  [() => `/plans/${ids.plan}`, 'plan.view'],
  [() => '/messages', 'message.view'],
  [() => '/messages/new', 'message.send'],
  [() => '/messages/many', 'mailing.send'],
  [() => `/messages/${ids.thread}`, 'message.view'],
  [() => '/resellers', 'reseller.view'],
  [() => '/resellers/new', 'reseller.edit'],
  [() => `/resellers/${ids.reseller}`, 'reseller.view'],
  [() => '/retention', 'retention.view'],
  [() => '/retention/journeys', 'retention.view'],
  [() => '/retention/renewals', 'retention.view'],
  [() => '/security', 'security.view'],
  [() => '/settings', 'setting.view'],
  [() => '/staff', 'staff.view'],
  [() => '/staff/invite', 'staff.edit'],
  [() => '/staff/emergency', 'staff.emergency'],
  [() => `/staff/${staff.support.id}`, 'staff.view'],
  [() => '/support', 'support.view'],
  [() => '/support/new', 'support.request'],
  [() => `/support/${ids.access}`, 'support.enter'],
];

test('every role against every page', async () => {
  const found: string[] = [];
  await owner.query('update "PlatformSession" set "lastSeenAt" = now(), "provedAt" = now()');
  for (const role of ROLES) {
    for (const [path, needs] of PAGES) {
      const place = `/admin${path()}`;
      const { status, to, html } = await open(place, { cookie: staff[role].cookie });
      const may = !needs || TABLE.get(needs)!.roles.includes(role);
      const isRight = may ? status === 200 : to.endsWith('/admin/no-access');
      if (!isRight) found.push(`${role} ${place}: ${status} ${to}`);
      // The number of a customer only for who calls them, and never a hash or a secret.
      if (/\$argon2|"passwordHash"|tokenHash/.test(html)) found.push(`${role} ${place}: a hash`);
    }
  }
  expect(found).toEqual([]);
});

test('strange addresses and texts break no page', async () => {
  const found: string[] = [];
  /** An error in the middle of a page stands inside an answer that began with 200. */
  const isBroken = async (answer: Response) =>
    /data-dgst="(?!NEXT_)/.test(await answer.text()) || answer.status >= 500;
  const cookie = staff.owner.cookie;
  const strange = [
    'a%00b',
    '%25%5F',
    "'%22;--",
    '%F0%9F%92%A9',
    '%ED%A0%80',
    'x'.repeat(6000),
    '99999999999999_' + SOMEBODY,
    '9007199254740993',
    '-1',
    '0001-01-01',
    '9999-99-99',
    '۱۴۰۴/۱۳/۴۰',
  ];
  const names: Record<string, string[]> = {
    '/admin/businesses': ['q', 'status', 'plan', 'way'],
    [`/admin/businesses/${business}`]: ['history'],
    '/admin/audit': ['action', 'from', 'until', 'older', 'newer', 'staff', 'who', 'business'],
    '/admin/messages': ['box', 'way'],
    '/admin/messages/new': ['box', 'to'],
    '/admin/messages/many': ['target', 'region', 'level', 'plan', 'subscription'],
    [`/admin/resellers/${ids.reseller}`]: ['before'],
    '/admin/adviser': ['day'],
    '/admin/retention/renewals': ['month', 'by'],
    '/admin/mass/new': ['kind', 'status', 'region', 'plan', 'subscription'],
    [`/admin/mass/${ids.mass}`]: ['only', 'after'],
    '/admin/support/new': ['q', 'business'],
    '/admin/prove': ['next'],
  };
  for (const [path, fields] of Object.entries(names)) {
    for (const field of fields) {
      for (const value of strange) {
        for (const query of [`${field}=${value}`, `${field}=${value}&${field}=2`]) {
          const answer = await get(`${path}?${query}`, { cookie });
          if (await isBroken(answer)) found.push(`${path}?${query.slice(0, 40)}: ${answer.status}`);
        }
      }
    }
  }
  const app = { cookie: `__Host-crm-session=${bossCookie}` };
  for (const [path, fields] of Object.entries({
    '/app/audit': ['who', 'kind', 'from', 'until', 'older', 'newer'],
    '/app/support-access': ['older', 'newer'],
  })) {
    for (const field of fields) {
      for (const value of strange) {
        const answer = await get(`${path}?${field}=${value}`, app);
        if (await isBroken(answer)) found.push(`${path}?${field}=${value.slice(0, 30)}`);
      }
    }
  }
  for (const place of ['businesses', 'plans', 'announcements', 'mass', 'staff', 'support']) {
    for (const id of [SOMEBODY, 'x', "'", '%00', '..%2f..', SOMEBODY.toUpperCase()]) {
      const answer = await get(`/admin/${place}/${id}`, { cookie });
      if (await isBroken(answer)) found.push(`/admin/${place}/${id}: ${answer.status}`);
    }
  }
  expect(found).toEqual([]);
});

test('strange texts in the forms are refused in words and not with an error', async () => {
  await owner.query('update "PlatformSession" set "lastSeenAt" = now(), "provedAt" = now()');
  const cookie = staff.owner.cookie;
  const found: string[] = [];
  const texts = [
    'a\u0000b',
    '\u202E\u2066x',
    'ا'.repeat(1900),
    '\uFDFA'.repeat(600),
    '😀'.repeat(300),
  ];
  for (const value of texts) {
    const tries: [string, string, unknown[]][] = [
      ['businesses', 'saveNote', [business, form({ text: value })]],
      ['businesses', 'suspend', [SOMEBODY, form({ reason: value })]],
      [
        'businesses',
        'search',
        [form({ q: value, status: '', plan: '', region: '', subscription: '' })],
      ],
      ['flags', 'addFlag', [form({ name: value.slice(0, 200), percent: '5' })]],
      ['settings', 'save', [form({ phone: '', email: value.slice(0, 400) })]],
      [
        'announcements',
        'create',
        [
          form({
            kind: 'news',
            ...words,
            textFa: value,
            titleFa: value,
            regions: '',
            planIds: '',
            ...empty,
          }),
        ],
      ],
      [
        'plans',
        'savePrice',
        [ids.plan, form({ period: 'month', currency: 'IRR', amount: value, fromDay: '' })],
      ],
      [
        'plans',
        'savePrice',
        [ids.plan, form({ period: 'month', currency: 'IRR', amount: '9'.repeat(40), fromDay: '' })],
      ],
    ];
    for (const [file, name, args] of tries) {
      const answer = await send(idOf(file, name), args, { cookie });
      if (answer.status >= 500) {
        found.push(`${file}/${name} with ${JSON.stringify(value.slice(0, 4))}: ${answer.status}`);
      }
    }
  }
  expect(found).toEqual([]);
});

test('the way back after a proof never leaves /admin', async () => {
  const { cookie } = staff.owner;
  await owner.query('update "PlatformSession" set "lastSeenAt" = now(), "provedAt" = now()');
  for (const next of [
    '//evil.example',
    'https://evil.example',
    '/\\evil.example',
    '/admin/../../evil',
    '/admin//evil.example',
    '/admin/%2f%2fevil.example',
    'javascript:alert(1)',
    '/app',
    '/admin/signin',
    '/admin\n//evil.example',
  ]) {
    const { to } = await open(`/admin/prove?next=${encodeURIComponent(next)}`, { cookie });
    expect(to, next).toMatch(/^\/admin(?:\/me)?$/);
  }
});

test('typed HTML in an announcement stays text, for us and for the customer', async ({ page }) => {
  const [adminValue] = staff.owner.cookie.split('=').slice(1);
  const cookie = { domain: 'localhost', secure: true, httpOnly: true } as const;
  await page.context().addCookies([
    { ...cookie, name: '__Secure-crm-admin', value: adminValue!, path: '/admin' },
    { ...cookie, name: '__Host-crm-session', value: bossCookie, path: '/' },
  ]);
  for (const path of ['/app', `/admin/announcements/${ids.announcement}`, '/admin/announcements']) {
    await page.goto(APP + path);
    await expect(page.getByText('<img src=x onerror=window.hacked=1>').first()).toBeVisible();
    expect(await page.locator('img[src="x"]').count()).toBe(0);
    expect(await page.evaluate(() => 'hacked' in window)).toBe(false);
  }
});

test('a manager decides nothing about support access, with the real actions', async () => {
  const place = 'src/app/app/support-access/actions.ts';
  const actionOf = (name: string) => actions.find((a) => a.file === place && a.name === name)!.id;
  const asked = { cookie: `__Host-crm-session=${managerCookie}`, path: '/app/support-access' };
  const denied = messagesOf.fa.support.problems.denied;
  const given = { hours: '1', scope: 'read' };
  for (const [name, args] of [
    ['accept', [ids.access, form(given)]],
    ['refuse', [ids.access]],
    ['open', [form({ ...given, reason: 'کمک لازم داریم' })]],
    ['end', [ids.access]],
  ] as const) {
    expect((await send(actionOf(name), args, asked)).text, name).toContain(denied);
  }
  const { rows } = await inBusiness(owner, business, () =>
    owner.query('select "status"::text from "SupportAccess"'),
  );
  expect(rows).toEqual([{ status: 'requested' }]);
});

/** A new session of the owner of the platform in this browser, so that no test ends that of another. */
async function enter(page: Page) {
  const token = newToken();
  await owner.query(
    `insert into "PlatformSession" ("staffId", "tokenHash", "provedWith", "expiresAt")
     values ($1, $2, 'passkey', now() + interval '1 hour')`,
    [staff.owner.id, hashToken(token)],
  );
  await page.context().addCookies([
    {
      name: '__Secure-crm-admin',
      value: token,
      domain: 'localhost',
      path: '/admin',
      secure: true,
      httpOnly: true,
    },
  ]);
}

test('a real passkey: made, used for the sign-in alone and as a new proof', async ({ page }) => {
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('WebAuthn.enable');
  await devtools.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await enter(page);
  await owner.query('update "PlatformSession" set "lastSeenAt" = now(), "provedAt" = now()');
  await page.goto(`${APP}/admin/me/passkeys`);
  await page.getByRole('textbox').first().fill('کلید آزمایش');
  await page.getByRole('main').getByRole('button').first().click();
  await expect(page.getByRole('heading', { name: 'کلید آزمایش' })).toBeVisible();

  await page.getByRole('button', { name: 'خروج از مدیریت' }).click();
  await expect(page).toHaveURL(`${APP}/admin/signin`);
  await page.getByRole('button', { name: 'استفاده از کلید عبور' }).click();
  await expect(page).toHaveURL(`${APP}/admin`);

  await owner.query(`update "PlatformSession" set "provedAt" = now() - interval '6 minutes'`);
  await page.goto(`${APP}/admin/prove?next=/admin/staff`);
  await page.getByRole('main').getByRole('button').first().click();
  await expect(page).toHaveURL(`${APP}/admin/staff`);

  // The same key does not open /app.
  await page.goto(`${APP}/signin/passkey`);
  await page.getByRole('main').getByRole('button').first().click();
  await expect(page.getByRole('alert').filter({ hasText: /./ }).first()).toBeVisible();
  await page.goto(`${APP}/app`);
  await expect(page).toHaveURL(/\/signin/);
});

test('a colleague in the middle of work is out at once', async () => {
  const note = idOf('businesses', 'saveNote');
  const { id, cookie } = staff.finance;
  const work = async () => {
    const page = await open('/admin/businesses', { cookie });
    const action = await send(note, [business, form({ text: 'یادداشت' })], { cookie });
    return [page.status, action.status, action.text.includes(DENIED)];
  };
  const set = (sql: string) =>
    owner.query(`update "PlatformSession" set ${sql} where "staffId" = $1`, [id]);
  const fresh = `"lastSeenAt" = now(), "expiresAt" = now() + interval '1 hour', "endedAt" = null`;
  await set(fresh);
  expect(await work()).toEqual([200, 200, false]);

  await set(`"lastSeenAt" = now() - interval '31 minutes'`);
  expect(await work()).toEqual([404, 404, false]);
  await set(`"lastSeenAt" = now(), "expiresAt" = now() - interval '1 second'`);
  expect(await work()).toEqual([404, 404, false]);
  await set(fresh);
  const change = async (sql: string) => {
    await owner.query('begin');
    await owner.query("select set_config('app.staff_id', $1, true)", [staff.owner.id]);
    await owner.query(`update "PlatformStaff" set ${sql} where "id" = $1`, [id]);
    await owner.query('commit');
  };
  await change(`"role" = 'technical'`);
  expect(await work()).toEqual([200, 200, true]);
  await change(`"role" = 'finance', "status" = 'disabled', "disabledAt" = now()`);
  expect(await work()).toEqual([404, 404, false]);
  // The session does not come back with the account.
  await change(`"status" = 'active', "disabledAt" = null`);
  expect(await work()).toEqual([404, 404, false]);
});

test('the question of publishing does not turn into the one of withdrawing', async ({ page }) => {
  const platform = await connect('platform');
  await platform.query("select set_config('app.staff_id', $1, false)", [staff.owner.id]);
  const { rows } = await platform.query(
    `insert into "Announcement" ("kind", "titleFa", "titleEn", "textFa", "textEn", "startsAt",
       "createdById") values ('news', 'خبر', 'News', 'متن', 'Text', now(), $1) returning "id"::text`,
    [staff.owner.id],
  );
  await platform.end();
  await enter(page);
  await page.goto(`${APP}/admin/announcements/${rows[0].id}`);
  await page.getByRole('button', { name: 'انتشار', exact: true }).click();
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    new MutationObserver(() => {
      const dialog = document.querySelector('[role="dialog"], [role="alertdialog"]');
      const label = dialog?.querySelector('button[type="submit"]')?.textContent;
      if (label && !seen.includes(label)) seen.push(label);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await page
    .getByRole('dialog')
    .or(page.getByRole('alertdialog'))
    .getByRole('button', { name: 'انتشار' })
    .click();
  await expect(page.getByText('در حال نمایش')).toBeVisible();
  await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0);
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  expect(seen).not.toContain('برداشتن اطلاعیه');
});

test('a wrong name of the branch is shown at the branch', async () => {
  await owner.query('update "PlatformSession" set "lastSeenAt" = now(), "provedAt" = now()');
  const fields = { phone: '+12025550199', owner: 'نگار', name: 'کلینیک', region: 'iran' };
  const data = form({ id: SOMEBODY, ...fields, industry: 'clinic', branch: ' ' });
  const answer = await send(idOf('businesses', 'create'), [data], { cookie: staff.support.cookie });
  expect(answer.text).toContain('"errors":{"branch"');
});

test('the business is suspended while its owner has a page open', async () => {
  await owner.query('update "PlatformSession" set "lastSeenAt" = now(), "provedAt" = now()');
  const cookie = `__Host-crm-session=${bossCookie}`;
  const access = 'src/app/app/support-access/actions.ts';
  const grant = actions.find((a) => a.file === access && a.name === 'open')!.id;
  const suspended = await send(idOf('businesses', 'suspend'), [business, form(why)], {
    cookie: staff.support.cookie,
  });
  expect(suspended.status).toBe(200);
  const page = await open('/app', { cookie });
  expect(page.status).toBe(307);
  expect(page.to).toContain('/signin/business');
  const args = [form({ hours: '1', scope: 'read', reason: 'کمک لازم داریم' })];
  const action = await send(grant, args, { cookie, path: '/app/support-access' });
  expect(action.to).toContain('/signin/business');
  const { rows } = await inBusiness(owner, business, () =>
    owner.query('select "status"::text from "SupportAccess"'),
  );
  expect(rows).toEqual([{ status: 'withdrawn' }]);
  const choice = await (await get('/signin/business', { cookie })).text();
  expect(choice).toContain(messagesOf.fa.signin.suspended);
});

test('the output of the server holds no token, no password and no whole number', async () => {
  const password = 'a very typed password';
  const enter = actions.find(
    (a) => a.file === 'src/app/admin/signin/actions.ts' && a.name === 'enterPassword',
  )!;
  await send(enter.id, [form({ login: 'log.name', password })], { path: '/admin/signin' });
  for (const secret of [
    ...ROLES.map((role) => staff[role].cookie.split('=')[1]!),
    bossCookie,
    managerCookie,
    password,
    '+12025550199',
  ]) {
    expect(output.includes(secret)).toBe(false);
  }
});

import { choose, expectNoSideScroll, expectAccessible } from './support';
for (const theme of ['light', 'dark'])
  for (const width of [360, 1440]) {
    test(`SMS settings keep the gateway key private at ${width} in ${theme}`, async ({
      page,
      context,
    }) => {
      await enter(page);
      await choose(context, APP, { theme });
      await page.setViewportSize({ width, height: width === 360 ? 740 : 900 });
      await page.goto(APP + '/admin/settings');
      const panel = page
        .locator('details')
        .filter({ has: page.locator('summary').filter({ hasText: 'smsir' }) })
        .last();
      await panel.locator('summary').click();
      const secret = newToken();
      for (const [name, value] of Object.entries({
        line: '10001',
        template: 'login',
        price: '100',
        credit: '50000',
        limit: '20',
        priority: '1',
        key: secret,
      }))
        await panel.locator('input[name=' + name + ']').fill(value);
      await panel.locator('select[name=mode]').selectOption('disabled');
      await panel.locator('button[type=submit]').click();
      await expect(panel.locator('summary')).toBeVisible();
      await expect(panel.locator('input[name=key]')).toHaveValue('');
      if (!(await panel.locator('input[name=key]').isVisible()))
        await panel.locator('summary').click();
      await expect(panel.getByText(/کلید ذخیره شده است/)).toBeVisible();
      expect((await page.content()).includes(secret)).toBe(false);
      await expectNoSideScroll(page);
      await expectAccessible(page);
      await page.screenshot({
        path: 'test-results/look/sms-' + width + '-' + theme + '.png',
        fullPage: true,
      });
    });
  }

for (const theme of ['light', 'dark'])
  for (const width of [360, 1440]) {
    test(`model evaluation and rollback at ${width} in ${theme}`, async ({ page, context }) => {
      await enter(page);
      await choose(context, APP, { theme });
      await page.setViewportSize({ width, height: width === 360 ? 740 : 900 });
      await page.goto(APP + '/admin/settings');
      const panel = page
        .locator('details')
        .filter({ has: page.locator('input[name=target][value=recorder]') })
        .last();
      await panel.locator('summary').click();
      const name = 'trial-' + theme + width;
      await panel.locator('input[name=version]').fill(name);
      await panel.locator('button[type=submit]').first().click();
      await expect(panel.locator('summary')).toContainText(name);
      if (!(await panel.locator('input[name=version]').isVisible()))
        await panel.locator('summary').click();
      await expect(panel.getByText(/آزمون شبیه‌ساز/)).toBeVisible();
      await expectNoSideScroll(page);
      await expectAccessible(page);
      await page.screenshot({
        path: 'test-results/look/release-' + width + '-' + theme + '.png',
        fullPage: true,
      });
      await panel.getByRole('button', { name: /بازگردانی به نسخه/ }).click();
      await expect(panel.locator('summary')).not.toContainText(name);
    });
  }

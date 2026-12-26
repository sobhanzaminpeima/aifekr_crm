import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { request } from 'node:http';
import { expect, test } from '@playwright/test';
import type { Client } from 'pg';
import { hashToken, newToken } from '@/lib/accounts/token';
import { openPartnerDatabase, type PartnerDatabase } from '@/lib/db';
import { messagesOf } from '@/messages';
import { connect, urls } from '../support/database';
import { newMember } from '../support/members';
import { asPlatform, newClient, newReseller } from '../support/reseller';

// The domain of a reseller, asked as a browser asks it: with another name in the header "host". On it
// nothing of ours and nothing of another reseller may be seen, whoever is signed in.
const PORT = 3118;
const APP = `http://localhost:${PORT}`;
const DOMAIN = `crm.sunny-site.ir:${PORT}`;
const OUR_NAME = /AI ?فکر|AI ?Fekr/i;

let server: ChildProcess;
let owner: Client;
let partners: PartnerDatabase;
let theirs: { businessId: string; boss: string };
let ours: { businessId: string; boss: string };

type Answer = { status: number; to: string; text: string };
const ask = (
  path: string,
  { host = DOMAIN, cookie, ...more }: Record<string, string | undefined> = {},
  method = 'GET',
) =>
  new Promise<Answer>((resolve, reject) => {
    const headers = Object.entries({ host, cookie, ...more }).filter(([, value]) => value);
    const sent = request(
      { host: 'localhost', port: PORT, path, method, headers: Object.fromEntries(headers) },
      (answer) => {
        let text = '';
        answer.setEncoding('utf8');
        answer.on('data', (part: string) => (text += part));
        answer.on('end', () => {
          const inside = /http-equiv="refresh" content="\d+;url=([^"]+)"/.exec(text)?.[1];
          const isMissing =
            answer.statusCode === 404 || text.includes('NEXT_HTTP_ERROR_FALLBACK;404');
          const to = answer.headers.location ?? inside ?? '';
          resolve({ status: isMissing ? 404 : answer.statusCode!, to, text });
        });
      },
    );
    sent.on('error', reject);
    sent.end();
  });

async function session(userId: string, businessId: string) {
  const token = newToken();
  const { rows } = await owner.query(
    `insert into "Session" ("userId", "currentBusinessId", "expiresAt", "provedAt", "provedWith")
     values ($1, $2, now() + interval '1 day', now(), 'passkey') returning "id"::text`,
    [userId, businessId],
  );
  await owner.query('insert into "SessionToken" ("sessionId", "tokenHash") values ($1, $2)', [
    rows[0].id,
    hashToken(token),
  ]);
  return `__Host-crm-session=${token}`;
}

test.beforeAll(async () => {
  owner = await connect('owner');
  partners = openPartnerDatabase(urls.partner);
  const [sunny, other] = [await newReseller(owner, partners), await newReseller(owner, partners)];
  const brand = (id: string, name: string, domain: string, isProved: boolean) =>
    asPlatform(owner, () =>
      owner.query(
        `insert into "ResellerBrand" ("resellerId", name, colour, domain, "domainToken", "domainProvedAt", "updatedAt")
         values ($1, $2, '#0f6b5c', $3, 'x', case when $4 then now() end, now())
         on conflict ("resellerId") do nothing`,
        [id, name, domain, isProved],
      ),
    );
  await asPlatform(owner, () =>
    owner.query(`delete from "ResellerBrand" where domain like '%sunny-site.ir'`),
  );
  await brand(sunny.id, 'Sunny Works', 'crm.sunny-site.ir', true);
  await brand(other.id, 'Other Works', 'waits.sunny-site.ir', false);
  [theirs, ours] = [await newClient(owner, sunny.id), await newClient(owner, null)];
  // One person in both businesses.
  await newMember(owner, ours.businessId, { role: 'manager', userId: theirs.boss });

  const args = ['tools/local.mjs', 'tools/next.mjs', 'start', '-H', 'localhost', '-p', `${PORT}`];
  server = spawn(process.execPath, args, {
    env: {
      ...process.env,
      CRM_APP_URL: APP,
      CRM_PILOT: 'on',
      CRM_DATABASE_URL: urls.app,
      CRM_PARTNER_DATABASE_URL: urls.partner,
      CRM_ADMIN: 'on',
      CRM_ADMIN_DATABASE_URL: urls.platform,
      CRM_ADMIN_ADDRESSES: 'any',
    },
    stdio: 'ignore',
  });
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
  await partners?.close();
  await owner?.end();
});

test('shows the name of the reseller, and nothing of ours', async () => {
  const first = await ask('/');
  expect([first.status, first.to]).toEqual([307, `http://${DOMAIN}/signin`]);
  for (const path of ['/signin', '/signin/password', '/privacy', '/terms', '/help/api']) {
    const { status, text } = await ask(path);
    expect([path, status]).toEqual([path, 200]);
    expect(text).toContain('Sunny Works');
    expect([path, OUR_NAME.exec(text)?.[0]]).toEqual([path, undefined]);
  }
  const { text } = await ask('/signin');
  expect(text).not.toContain(messagesOf.fa.security.ways.passkey);
  for (const path of ['/admin', '/admin/signin', '/partner', '/partner/enter', '/pricing'])
    expect([path, (await ask(path)).status]).toEqual([path, 404]);
  // A name that nobody has proved, or that the visitor only claims, gets no brand.
  for (const headers of [{ host: `waits.sunny-site.ir:${PORT}` }, { host: `localhost:${PORT}` }]) {
    const sent = await ask('/signin', { ...headers, 'x-partner-host': DOMAIN });
    expect(sent.text).not.toMatch(/Sunny Works|Other Works/);
  }
});

test('opens only the businesses of the reseller', async () => {
  const here = await ask('/app', { cookie: await session(theirs.boss, theirs.businessId) });
  expect(here.status).toBe(200);
  expect(here.text).toContain('Sunny Works');
  expect(OUR_NAME.exec(here.text)?.[0]).toBeUndefined();

  // The same person in a business of ours: not on this domain, but on our own address.
  const cookie = await session(theirs.boss, ours.businessId);
  expect((await ask('/app', { cookie })).to).toContain('/signin/business');
  expect((await ask('/app', { cookie, host: `localhost:${PORT}` })).status).toBe(200);
  const list = await ask('/signin/business', { cookie });
  expect(list.text).toContain(theirs.businessId);
  expect(list.text).not.toContain(ours.businessId);
  const create = await ask('/signin/new-business', { cookie });
  expect(create.to).toContain('/signin/business');
  const stranger = await ask('/signin/business', {
    cookie: await session(ours.boss, ours.businessId),
  });
  expect(stranger.status).toBe(200);
  expect(stranger.text).not.toContain(ours.businessId);
});

test('takes a form only from itself, and gets a certificate only when it is proved', async () => {
  const post = (origin: string) => ask('/signin', { origin, 'content-length': '0' }, 'POST');
  expect((await post(APP)).status).toBe(403);
  expect((await post('http://evil.example')).status).toBe(403);
  expect((await post(`http://${DOMAIN}`)).status).not.toBe(403);
  const certificate = async (name: string) =>
    (await ask(`/api/site/domain?domain=${name}`, { host: `localhost:${PORT}` })).status;
  expect(await certificate('crm.sunny-site.ir')).toBe(200);
  expect(await certificate('waits.sunny-site.ir')).toBe(404);
  expect(await certificate('nobody.ir')).toBe(404);
});

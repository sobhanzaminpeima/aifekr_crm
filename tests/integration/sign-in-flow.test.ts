import { NextRequest } from 'next/server';
import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as actions from '@/app/signin/actions';
import { hashToken } from '@/lib/accounts/token';
import { closeDatabase } from '@/lib/db';
import { proxy } from '@/proxy';
import { connect, newBusinesses, urls } from '../support/database';
import { newMember } from '../support/members';
import { newAddress, newPhone, startAt, wrongCode } from '../support/sign-in';

// The server actions and the proxy, with a browser made of a cookie jar. Next.js itself is not here:
// tests/e2e/sign-in.spec.ts has the whole way.

type Cookie = { name: string; value: string; maxAge?: number };
const { browser, nextHeaders, nextNavigation } = vi.hoisted(() => {
  const browser = {
    jar: new Map<string, string>(),
    set: [] as Record<string, unknown>[],
    address: '',
    codes: [] as string[],
  };
  const nextHeaders = () => ({
    headers: async () =>
      new Headers({
        cookie: [...browser.jar].map(([name, value]) => `${name}=${value}`).join('; '),
        'x-forwarded-for': browser.address,
      }),
    cookies: async () => ({
      get: (name: string) => {
        const value = browser.jar.get(name);
        return value === undefined ? undefined : { name, value };
      },
      set: (cookie: Cookie) => {
        browser.set.push(cookie);
        if (cookie.maxAge === 0) browser.jar.delete(cookie.name);
        else browser.jar.set(cookie.name, cookie.value);
      },
    }),
  });
  const nextNavigation = () => ({
    redirect: (to: string) => {
      throw new Error(`to ${to}`);
    },
  });
  return { browser, nextHeaders, nextNavigation };
});

vi.mock('next/headers', nextHeaders);
vi.mock('next/navigation', nextNavigation);
// On Windows a folder can be opened as "Crm" and as "crm". Then the files of src, which come through
// "@", have another path to the same package, and need the same stand-in under it.
vi.mock('@/../node_modules/next/headers.js', nextHeaders);
vi.mock('@/../node_modules/next/navigation.js', nextNavigation);
vi.mock('@/lib/sms', () => ({
  smsFromEnv: () => ({
    send: async ({ code }: { code: string }) => void browser.codes.push(code),
  }),
}));

let owner: Client;
beforeAll(async () => {
  startAt(400);
  process.env.CRM_DATABASE_URL = urls.app;
  owner = await connect('owner');
});
afterAll(async () => {
  await closeDatabase();
  await owner.end();
});
beforeEach(() => {
  browser.jar.clear();
  browser.set.length = 0;
  browser.address = newAddress();
});

const SESSION = '__Host-crm-session';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
/** Where the action leads, or what it answers. */
const run = (work: Promise<unknown>) => work.catch((error: Error) => error.message);
const askFor = (phone: string, next = '/app') => run(actions.askForCode(next, form({ phone })));
const enter = (code: string, next = '/app') => run(actions.enterCode(next, form({ code })));
const persian = (digits: string) =>
  digits.replace(/\d/g, (digit) => String.fromCharCode(0x06f0 + Number(digit)));

describe('the steps', () => {
  it('lead a new person to the choice, with cookies that no script and no other site can use', async () => {
    expect(await askFor(newPhone())).toBe('to /signin/code');
    expect(await enter(persian(browser.codes.at(-1)!))).toBe('to /signin/business');
    expect(browser.set.map((cookie) => cookie.name)).toEqual([
      '__Host-crm-signin',
      SESSION,
      '__Host-crm-device',
      '__Host-crm-signin',
    ]);
    for (const cookie of browser.set) {
      expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
      expect(cookie).not.toHaveProperty('domain');
    }
  });

  it('lead a member of one business straight to the page that was wanted', async () => {
    const [businessId] = await newBusinesses(owner, 1);
    const phone = newPhone();
    const { rows } = await owner.query(
      'insert into "User" ("phone") values ($1) returning "id"::text',
      [phone],
    );
    await newMember(owner, businessId!, { role: 'seller', userId: rows[0].id });
    expect(await askFor(phone, '/app/tasks')).toBe('to /signin/code?next=%2Fapp%2Ftasks');
    expect(await enter(browser.codes.at(-1)!, '/app/tasks')).toBe('to /app/tasks');
  });

  it.each(['//evil.example', '/\\evil.example', 'https://evil.example', '/%2f%2fevil.example'])(
    'never lead to %s',
    async (next) => {
      expect(await askFor(newPhone(), next)).toBe('to /signin/code');
      expect(await enter(browser.codes.at(-1)!, next)).toBe('to /signin/business');
    },
  );

  it('answer the same for a number with and without an account', async () => {
    const known = newPhone();
    await askFor(known);
    await enter(browser.codes.at(-1)!);
    const answers = [];
    for (const phone of [known, newPhone()]) {
      browser.jar.clear();
      browser.set.length = 0;
      browser.address = newAddress();
      const asked = await askFor(phone);
      const answer = await enter(wrongCode(browser.codes.at(-1)!));
      answers.push({
        asked,
        answer,
        cookies: browser.set.map(({ name, maxAge }) => [name, maxAge]),
      });
    }
    expect(answers[0]).toEqual(answers[1]);
  });

  it('refuse fields that the form does not have', async () => {
    const phone = newPhone();
    const more: Record<string, string>[] = [
      { role: 'owner' },
      { businessId: 'x' },
      { userId: 'x' },
    ];
    for (const extra of more) {
      expect(await run(actions.askForCode('/app', form({ phone, ...extra })))).toBe(
        'form.malformed',
      );
      const code = form({ code: '123456', ...extra });
      expect(await run(actions.enterCode('/app', code))).toBe('form.malformed');
    }
    expect(browser.set).toEqual([]);
    const { rowCount } = await owner.query('select from "SignInCode" where "phone" = $1', [phone]);
    expect(rowCount).toBe(0);
  });

  it('another business by a changed id is not open, whether it exists or not', async () => {
    const [foreign] = await newBusinesses(owner, 1);
    await askFor(newPhone());
    await enter(browser.codes.at(-1)!);
    const answers = [];
    for (const businessId of [foreign!, '01900000-0000-7000-8000-0000000000ff', 'x']) {
      answers.push(await run(actions.chooseBusiness('/app', form({ businessId }))));
    }
    expect(answers[0]).toEqual({ message: expect.any(String) });
    expect(new Set(answers.map((answer) => JSON.stringify(answer))).size).toBe(1);
  });

  it('the sign-out ends the session and takes the cookie away', async () => {
    await askFor(newPhone());
    await enter(browser.codes.at(-1)!);
    const token = browser.jar.get(SESSION)!;
    expect(await run(actions.signOut())).toBe('to /signin');
    expect(browser.jar.has(SESSION)).toBe(false);
    // A copy of the cookie is worth nothing now.
    browser.jar.set(SESSION, token);
    expect(await run(actions.chooseBusiness('/app', form({ businessId: 'x' })))).toBe('to /signin');
  });
});

describe('the proxy', () => {
  const APP = process.env.CRM_APP_URL!;
  const send = (path: string, headers: Record<string, string>, method = 'GET') =>
    proxy(new NextRequest(new URL(path, APP), { method, headers }));
  const oldSession = async () => {
    await askFor(newPhone());
    await enter(browser.codes.at(-1)!);
    const token = browser.jar.get(SESSION)!;
    await owner.query(
      `with t as (update "SessionToken" set "createdAt" = "createdAt" - interval '2 hours'
         where "tokenHash" = $1 returning "sessionId")
       update "Session" set "rotatedAt" = "rotatedAt" - interval '2 hours'
       where "id" = (select "sessionId" from t)`,
      [hashToken(token)],
    );
    return `${SESSION}=${token}`;
  };

  it('gives a new token with a page, once, and never with a file, the API or a change', async () => {
    const cookie = await oldSession();
    for (const path of ['/api/health/live', '/_next/static/a.js']) {
      expect((await send(path, { cookie })).headers.get('set-cookie')).toBeNull();
    }
    const change = await send('/app', { cookie, origin: new URL(APP).origin }, 'POST');
    expect(change.headers.get('set-cookie')).toBeNull();

    const pages = await Promise.all([send('/app', { cookie }), send('/app', { cookie })]);
    const set = pages.flatMap((page) => page.headers.get('set-cookie') ?? []);
    expect(set).toHaveLength(1);
    expect(set[0]).toMatch(
      /^__Host-crm-session=[\w-]{43}; Path=\/; .*Secure; HttpOnly; SameSite=lax$/i,
    );
    expect(set[0]).not.toContain(cookie);
  });

  it('refuses a change that another site sends with the cookies of the visitor', async () => {
    const cookie = await oldSession();
    const requests: Record<string, string>[] = [
      { cookie, origin: 'https://evil.example' },
      { cookie, origin: 'null' },
      { cookie, 'sec-fetch-site': 'cross-site' },
      { cookie },
    ];
    for (const headers of requests) {
      for (const path of ['/signin', '/signin/code', '/signin/business', '/app']) {
        expect((await send(path, headers, 'POST')).status).toBe(403);
      }
    }
  });

  it('tells the page its real address, whatever the visitor says', async () => {
    const answer = await send('/app/x?a=1', { 'x-path': '//evil.example' });
    expect(answer.headers.get('x-middleware-request-x-path')).toBe('/app/x?a=1');
  });
});

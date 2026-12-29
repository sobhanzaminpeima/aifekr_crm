import { globSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { ADMIN_ENTRIES, adminMenuOf, type AdminEntry } from '@/app/admin/(work)/menu';
import { adminCookie, hostCookie, sentAdminCookie, sentCookie } from '@/lib/http/cookies';
import { isInside, parseNetworks } from '@/lib/http/networks';
import { createTranslate, type MessageKey } from '@/lib/i18n/translate';
import { infoOfPlatform, mayPlatform, PLATFORM_ACTIONS } from '@/lib/platform/actions';
import type { PlatformAlertKind } from '@/lib/platform/alerts';
import { createDoor, isAdminPath, isUnknownPage, NOWHERE, PAGES } from '@/lib/platform/door';
import { isTypedRight } from '@/lib/text/typed';
import { messagesOf } from '@/messages';
import { PLATFORM_COLUMNS, PLATFORM_TABLE } from '../support/platform-table';

const rows = PLATFORM_TABLE.trim()
  .split('\n')
  .slice(1)
  .map((line) => {
    const [name = '', ...rest] = line.trim().split(/\s+/);
    return { name, marks: rest.slice(0, 4), needs: rest.slice(4) };
  });

describe('the actions of /admin', () => {
  it('are exactly those of the table', () => {
    expect(rows.map(({ name }) => name).toSorted()).toEqual(
      Object.keys(PLATFORM_ACTIONS).toSorted(),
    );
    for (const { marks } of rows) expect(marks.join('')).toMatch(/^[x-]{4}$/);
  });

  it.each(rows)('$name: every role as in the table', ({ name, marks, needs }) => {
    for (const [i, role] of PLATFORM_COLUMNS.entries()) {
      expect(mayPlatform(role, name), role).toBe(marks[i] === 'x');
    }
    const { proof, second } = infoOfPlatform(name as keyof typeof PLATFORM_ACTIONS);
    expect([...(proof ? ['proof'] : []), ...(second ? ['second'] : [])]).toEqual(needs);
  });

  it('refuses unknown actions and roles, also those of a business', () => {
    for (const name of ['', 'x', 'constructor', '__proto__', 'staff.edit ']) {
      expect(mayPlatform('owner', name)).toBe(false);
    }
    for (const role of ['', 'manager', 'cashier', 'constructor']) {
      for (const { name } of rows) expect(mayPlatform(role, name)).toBe(false);
    }
  });

  it('what needs a second person also needs a proof', () => {
    for (const { needs } of rows) {
      if (needs.includes('second')) expect(needs).toContain('proof');
    }
  });
});

describe('the menu of /admin', () => {
  const t = createTranslate<MessageKey>('fa', messagesOf.fa);
  const entry = (name: string, action: AdminEntry['action']): AdminEntry => ({
    href: `/admin/${name}`,
    label: () => name,
    icon: null,
    group: 'platform',
    action,
  });

  it('shows only what the role may open, without empty groups', () => {
    const entries = [entry('staff', 'staff.view'), entry('health', 'health.view')];
    const seen = (role: string) =>
      adminMenuOf(t, role, entries).flatMap(({ items }) => items.map(({ href }) => href));
    expect(seen('owner')).toEqual(['/admin', '/admin/staff', '/admin/health']);
    expect(seen('support')).toEqual(['/admin', '/admin/health']);
    expect(seen('finance')).toEqual(['/admin']);
    expect(adminMenuOf(t, 'finance', entries)).toHaveLength(1);
  });

  it('has no address twice', () => {
    const all = ADMIN_ENTRIES.map(({ href }) => href);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('networks', () => {
  it('reads addresses and networks of both kinds', () => {
    const list = parseNetworks('203.0.113.7, 198.51.100.0/24,2001:db8:1::/48')!;
    for (const [address, inside] of [
      ['203.0.113.7', true],
      ['203.0.113.8', false],
      ['198.51.100.255', true],
      ['198.51.101.0', false],
      ['2001:db8:1:ffff::1', true],
      ['2001:db8:2::1', false],
      ['', false],
      ['localhost', false],
    ] as const) {
      expect(isInside(list, address), address).toBe(inside);
    }
  });

  it.each([
    '',
    'x',
    '203.0.113.7,',
    '203.0.113',
    '203.0.113.0/33',
    '203.0.113.0/',
    '203.0.113.0/2 4',
    '203.0.113.0/24/1',
    '0.0.0.0/0',
    '10.0.0.0/7',
    '::/0',
    '203.0.113.7;198.51.100.1',
  ])('one bad part makes the whole list useless: %j', (text) => {
    expect(parseNetworks(text)).toBeNull();
  });
});

describe('the door of /admin', () => {
  const ON = {
    CRM_ADMIN: 'on' as const,
    CRM_ADMIN_DATABASE_URL:
      'postgresql://crm_platform:x@db.example.com:5432/crm?sslmode=verify-full',
    CRM_ADMIN_ADDRESSES: '203.0.113.0/24',
  };
  const from = (address?: string) => new Headers(address ? { 'x-forwarded-for': address } : {});

  it('opens only for the listed addresses, as our own proxy saw them', () => {
    const { isOpen } = createDoor(ON);
    expect(isOpen(from('203.0.113.9'))).toBe(true);
    expect(isOpen(from('::ffff:203.0.113.9'))).toBe(true);
    expect(isOpen(from('198.51.100.1'))).toBe(false);
    // The left part is what the visitor wrote.
    expect(isOpen(from('203.0.113.9, 198.51.100.1'))).toBe(false);
    expect(isOpen(from('not an address'))).toBe(false);
    expect(isOpen(from())).toBe(false);
    const behindTwo = createDoor({ ...ON, CRM_PROXY_HOPS: 2 });
    expect(behindTwo.isOpen(from('203.0.113.9, 198.51.100.1'))).toBe(true);
  });

  it('opens for everybody only when the setting says so', () => {
    expect(createDoor({ ...ON, CRM_ADMIN_ADDRESSES: 'any' }).isOpen(from())).toBe(true);
  });

  it.each([
    [{ CRM_ADMIN: undefined }],
    [{ CRM_ADMIN_DATABASE_URL: undefined }],
    [{ CRM_ADMIN_ADDRESSES: undefined }],
    [{ CRM_ADMIN_ADDRESSES: '203.0.113.9,oops' }],
    [{ CRM_ADMIN: undefined, CRM_ADMIN_ADDRESSES: 'any' }],
  ])('stays closed with %j', (change) => {
    expect(createDoor({ ...ON, ...change }).isOpen(from('203.0.113.9'))).toBe(false);
  });

  it('knows every way to write an address of /admin', () => {
    for (const path of [
      '/admin',
      '/admin/',
      '/admin/staff',
      '/%61dmin',
      '/%61dmin/staff',
      '/%2561dmin',
      '/admin%2Fstaff',
      '/ADMIN',
      '//admin',
      '/%',
      '/%252525252561dmin',
    ]) {
      expect(isAdminPath(path), path).toBe(true);
    }
    for (const path of [
      '/',
      '/app',
      '/administration',
      '/app/admin',
      '/preview/admin',
      '/%D8%B3',
    ]) {
      expect(isAdminPath(path), path).toBe(false);
    }
  });
});

describe('the proxy in front of /admin', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  async function answer(path: string, env: Record<string, string>, init: object = {}) {
    for (const [name, value] of Object.entries({
      CRM_APP_URL: 'https://crm.example.com',
      CRM_DATABASE_URL: 'postgresql://crm_app:x@db.example.com:5432/crm?sslmode=verify-full',
      CRM_REDIS_URL: 'rediss://redis.example.com:6379',
      CRM_S3_ENDPOINT: 'https://files.example.com',
      CRM_S3_REGION: 'us-east-1',
      CRM_S3_ACCESS_KEY: 'crm-files',
      CRM_S3_SECRET_KEY: 'only-for-this-test',
      CRM_MASTER_KEY: `k1:${Buffer.alloc(32, 7).toString('base64')}`,
      CRM_PROXY_HOPS: '1',
      ...env,
    })) {
      vi.stubEnv(name, value);
    }
    const { proxy } = await import('@/proxy');
    return proxy(new NextRequest(`https://crm.example.com${path}`, init));
  }
  const OPEN = {
    CRM_ADMIN: 'on',
    CRM_ADMIN_DATABASE_URL:
      'postgresql://crm_platform:x@db.example.com:5432/crm?sslmode=verify-full',
    CRM_ADMIN_ADDRESSES: 'any',
  };
  const CLOSED = { CRM_ADMIN: '', CRM_ADMIN_DATABASE_URL: '', CRM_ADMIN_ADDRESSES: '' };
  const same = { origin: 'https://crm.example.com' };

  it('closed: a page is an unknown address, and an action gets nothing', async () => {
    for (const path of ['/admin', '/admin/signin', '/%61dmin/staff']) {
      const page = await answer(path, CLOSED);
      expect(page.headers.get('x-middleware-rewrite')).toBe(
        'https://crm.example.com/there-is-no-such-page',
      );
      // Nothing says that there is something.
      expect(page.headers.has('x-robots-tag')).toBe(false);
      const post = await answer(path, CLOSED, { method: 'POST', headers: same });
      expect(post.status).toBe(404);
      expect(post.headers.has('x-middleware-next')).toBe(false);
    }
  });

  it('open: no index, no store, and no cookie of /app', async () => {
    const page = await answer('/admin', OPEN, {
      headers: { cookie: `__Host-crm-session=${'a'.repeat(43)}` },
    });
    expect(page.headers.get('x-middleware-next')).toBe('1');
    expect(page.headers.get('x-robots-tag')).toContain('noindex');
    expect(page.headers.get('cache-control')).toContain('no-store');
    expect(page.headers.has('set-cookie')).toBe(false);
    const foreign = { method: 'POST', headers: { origin: 'https://evil.example' } };
    expect((await answer('/admin/signin', OPEN, foreign)).status).toBe(403);
  });
});

it('the cookie of /admin goes only to /admin, and is never the one of /app', () => {
  expect(adminCookie('x', 60)).toEqual({
    name: '__Secure-crm-admin',
    value: 'x',
    path: '/admin',
    secure: true,
    httpOnly: true,
    sameSite: 'strict',
    maxAge: 60,
  });
  const app = `${hostCookie('session', 'a').name}=a`;
  expect(sentAdminCookie(app)).toBeUndefined();
  expect(sentCookie('__Secure-crm-admin=b', 'session')).toBeUndefined();
  expect(sentAdminCookie(`${app}; __Secure-crm-admin=b`)).toBe('b');
});

it('every alert to our people has a text', () => {
  expectTypeOf<keyof typeof messagesOf.fa.platform.alerts>().toEqualTypeOf<PlatformAlertKind>();
});

it('a typed confirmation takes every kind of digit, but nothing else', () => {
  expect(isTypedRight('12', '۱۲')).toBe(true);
  expect(isTypedRight('  کافه   رز ', 'کافه رز')).toBe(true);
  for (const typed of ['', 'کافه', 'کافه رزا']) expect(isTypedRight(typed, 'کافه رز')).toBe(false);
  expect(isTypedRight('', '')).toBe(false);
});

describe('an unknown page', () => {
  it('knows the first part of every page, except /admin', () => {
    const found = globSync('src/app/**/{page.tsx,page.preview.tsx,route.ts}')
      .map((file) => file.replaceAll('\\', '/').split('/').slice(2, -1))
      .map((parts) => parts.filter((part) => !part.startsWith('('))[0] ?? '');
    const known = [...new Set(found)].filter((name) => name !== 'admin' && name !== 'api');
    expect(known.toSorted()).toEqual([...PAGES].toSorted());
  });

  it('is told apart from a known one by the first part only', () => {
    for (const path of ['/x', '/apps', '/there-is-nothing/app']) {
      expect(isUnknownPage(path), path).toBe(true);
    }
    for (const path of ['/', NOWHERE, '/app', '/app/nothing', '/signin/code']) {
      expect(isUnknownPage(path), path).toBe(false);
    }
  });
});

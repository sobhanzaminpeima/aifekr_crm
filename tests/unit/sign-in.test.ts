import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { networkOf, visitorAddress } from '@/lib/accounts/address';
import { createKnownDevice, DEVICE_SECONDS } from '@/lib/accounts/known-device';
import { insidePath, withNext } from '@/lib/accounts/redirect';
import { createKeyedHash } from '@/lib/crypto/keyed-hash';
import { parseEnv } from '@/lib/env';
import { hostCookie, noCookie, sentCookie } from '@/lib/http/cookies';
import { readForm } from '@/lib/http/read-form';
import { createLogger } from '@/lib/log';
import { createDevelopmentSms } from '@/lib/sms/development';

const PHONE = '+12025550123';
const key = (id: string) => ({ id, key: randomBytes(32).toString('base64') });

describe('where the sign-in leads', () => {
  it.each([
    ['/app', '/app'],
    ['/app/customers?tab=late&q=a%20b', '/app/customers?tab=late&q=a%20b'],
    ['/app/%D8%A7', '/app/%D8%A7'],
    ['/invite', '/invite'],
    ['/partner', '/partner'],
    ['/partner/money?way=a', '/partner/money?way=a'],
  ])('%s stays', (wanted, path) => expect(insidePath(wanted)).toBe(path));

  it.each([
    undefined,
    null,
    7,
    ['/app/x', '/app/y'],
    '',
    'app',
    '//evil.example',
    '///evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    '/app\\..\\..\\evil.example',
    '/%2f%2fevil.example',
    '/%5Cevil.example',
    '/app/%2F/evil.example',
    '/app/%252f%252fevil.example',
    '/app/..//evil.example',
    '/app/../..//evil.example',
    '/app/%2e%2e//evil.example',
    '/app//evil.example',
    '/invite/',
    '/partnership',
    '/partner/../admin',
    '/partner//evil.example',
    '/invite?next=//evil.example',
    '/invite/../signin',
    '/app/../invite',
    '/invited',
    '//invite',
    '/\t/evil.example',
    '/app/\n/evil.example',
    '/app/%0d%0aLocation:%20https://evil.example',
    ' /app',
    'https://evil.example/app',
    'https:/app',
    'HTTPS:evil.example',
    'javascript:alert(1)',
    'data:text/html,x',
    '@evil.example/app',
    '/app@evil.example',
    '/apple',
    '/admin',
    '/signin',
    '/api/health/live',
    `/app/${'x'.repeat(600)}`,
  ])('%j leads to the first page', (wanted) => expect(insidePath(wanted)).toBe('/app'));

  it('keeps the address between the steps, but only a good one', () => {
    expect(withNext('/signin/code', '/app/x?a=1&b=2')).toBe(
      '/signin/code?next=%2Fapp%2Fx%3Fa%3D1%26b%3D2',
    );
    expect(withNext('/signin/code', '//evil.example')).toBe('/signin/code');
  });
});

describe('the address of a visitor', () => {
  it.each([
    ['203.0.113.7', 1, '203.0.113.7'],
    // Everything before our own proxies is written by the visitor.
    ['1.1.1.1, 203.0.113.7', 1, '203.0.113.7'],
    ['1.1.1.1, 203.0.113.7, 10.0.0.1', 2, '203.0.113.7'],
    ['203.0.113.7', 2, null],
    // An empty setting must not become "the first one", which the visitor writes.
    ['1.1.1.1, 203.0.113.7', 0, '203.0.113.7'],
    ['1.1.1.1, 203.0.113.7', NaN, '203.0.113.7'],
    ['::ffff:203.0.113.7', 1, '203.0.113.7'],
    ['2001:db8:1:2:3:4:5:6', 1, '2001:db8:1:2::/64'],
    ['2001:DB8:1:2::9', 1, '2001:db8:1:2::/64'],
    ['2001:db8::1', 1, '2001:db8:0:0::/64'],
    ['::1', 1, '0:0:0:0::/64'],
    ['unknown', 1, null],
    ['203.0.113.7:4711', 1, null],
    ['', 1, null],
    [null, 1, null],
  ])('%s with %s proxies is %s', (header, hops, address) => {
    expect(visitorAddress(header, hops)).toBe(address);
  });
});

describe('the network around an address', () => {
  it.each([
    ['2001:db8:1:a2c3::/64', '2001:db8:1:a200::/56', '2001:db8:1::/48'],
    ['2001:db8:1:2::/64', '2001:db8:1:0::/56', '2001:db8:1::/48'],
    ['2001:db8:0:ff::/64', '2001:db8:0:0::/56', '2001:db8:0::/48'],
    // One IPv4 address is already what one customer has.
    ['203.0.113.7', '203.0.113.7', '203.0.113.7'],
    ['unknown', 'unknown', 'unknown'],
  ])('%s is in %s and %s', (address, home, site) => {
    expect(networkOf(address, 56)).toBe(home);
    expect(networkOf(address, 48)).toBe(site);
  });
});

describe('the keyed hash', () => {
  const [first, second] = [key('k1'), key('k2')];
  const hash = createKeyedHash([first]);

  it('fits only the same key, purpose and values', () => {
    const made = hash.make('code', 'a', '123456');
    expect(hash.matches(made, 'code', 'a', '123456')).toBe(true);
    expect(hash.matches(made, 'code', 'a', '123457')).toBe(false);
    expect(hash.matches(made, 'code', 'a1', '23456')).toBe(false);
    expect(hash.matches(made, 'other', 'a', '123456')).toBe(false);
    expect(createKeyedHash([second]).matches(made, 'code', 'a', '123456')).toBe(false);
    for (const wrong of ['', 'x', made.slice(1)]) {
      expect(hash.matches(wrong, 'code', 'a', '123456')).toBe(false);
    }
  });

  it('goes on after a change of the master key', () => {
    const made = hash.make('code', 'x');
    const after = createKeyedHash([second, first]);
    expect(after.matches(made, 'code', 'x')).toBe(true);
    expect(after.make('code', 'x')).not.toBe(made);
  });
});

it('the mark of a known browser is only for its number and its time, and cannot be made up', () => {
  const devices = createKnownDevice(createKeyedHash([key('k1')]));
  const now = Date.now();
  const mark = devices.issue(PHONE, now);
  const [id, end, proof] = mark.split('.') as [string, string, string];
  expect(devices.idOf(mark, PHONE, now)).toBe(id);
  expect(devices.idOf(mark, '+12025550124', now)).toBeNull();
  expect(devices.idOf(mark, PHONE, now + DEVICE_SECONDS * 1000 + 1000)).toBeNull();
  const other = devices.issue(PHONE, now).split('.')[0];
  for (const wrong of [
    undefined,
    '',
    'x',
    `${other}.${end}.${proof}`,
    `${id}.${Number(end) + 1}.${proof}`,
  ]) {
    expect(devices.idOf(wrong, PHONE, now)).toBeNull();
  }
});

describe('a form', () => {
  const schema = z.strictObject({ phone: z.string().max(5) });
  const form = (...fields: [string, string | Blob][]) => {
    const data = new FormData();
    for (const [name, value] of fields) data.append(name, value);
    return data;
  };

  it('gives its own fields', () => {
    expect(readForm(schema, form(['phone', '123']))).toEqual({ phone: '123' });
  });

  it.each([
    ['another field', form(['phone', '1'], ['role', 'owner'])],
    ['a business', form(['phone', '1'], ['businessId', 'x'])],
    ['a prototype', form(['phone', '1'], ['__proto__', 'x'])],
    ['the same field twice', form(['phone', '1'], ['phone', '2'])],
    ['a file', form(['phone', new Blob(['x'])])],
    ['a text that is too long', form(['phone', '123456'])],
    ['no field', form()],
    ['an object', { phone: '1' }],
    ['nothing', undefined],
  ])('is refused with %s', (_name, data) => {
    expect(() => readForm(schema, data)).toThrow('form.malformed');
  });
});

describe('cookies', () => {
  it('reads the one that the browser sent, and no other name', () => {
    const header = 'a=1; __Host-crm-session=abc=; x__Host-crm-session=bad; __Host-crm-sessions=no';
    expect(sentCookie(header, 'session')).toBe('abc=');
    expect(sentCookie(header, 'signin')).toBeUndefined();
    expect(sentCookie(null, 'session')).toBeUndefined();
  });

  it('is taken away with the same attributes', () => {
    expect(noCookie('session')).toEqual({ ...hostCookie('session', ''), maxAge: 0 });
  });
});

describe('the SMS sender for development', () => {
  const local = { CRM_APP_URL: 'http://127.0.0.1:3100' };
  const message = { kind: 'sign_in_code', to: PHONE, code: '042137', locale: 'fa' } as const;

  it('writes the code, and the number only masked', async () => {
    const lines: string[] = [];
    const log = createLogger('info', { write: (line: string) => void lines.push(line) });
    await createDevelopmentSms(log, local).send(message);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toMatchObject({ signInCode: '042137' });
    expect(lines[0]).not.toContain('2025550123');
  });

  it.each([
    ['a production server', { ...local, NODE_ENV: 'production' }],
    ['a public address', { CRM_APP_URL: 'https://crm.example.com' }],
    [
      'a public address with the mark of npm start',
      { CRM_APP_URL: 'https://crm.example.com', CRM_ALLOW_EXAMPLE_KEY: 'yes' },
    ],
    ['a name that only looks local', { CRM_APP_URL: 'https://localhost.example.com' }],
    ['no address', {}],
  ])('does not exist for %s', (_name, env) => {
    expect(() => createDevelopmentSms(createLogger('error'), env)).toThrow('only for a local');
  });

  it('the server does not start with it in production', () => {
    const env = {
      CRM_APP_URL: 'https://crm.example.com',
      CRM_DATABASE_URL: 'postgresql://crm_app:x@db.example.com/crm?sslmode=verify-full',
      CRM_REDIS_URL: 'rediss://redis.example.com',
      CRM_S3_ENDPOINT: 'https://files.example.com',
      CRM_S3_REGION: 'x',
      CRM_S3_ACCESS_KEY: 'x',
      CRM_S3_SECRET_KEY: 'long-enough',
      CRM_MASTER_KEY: `k1:${key('k1').key}`,
      NODE_ENV: 'production',
    };
    expect(() => parseEnv(env)).not.toThrow();
    expect(() => parseEnv({ ...env, CRM_SMS: 'log' })).toThrow('CRM_SMS is log');
    expect(() => parseEnv({ ...env, CRM_SMS: 'other' })).toThrow('CRM_SMS must be log or empty');
    const here = { ...env, CRM_SMS: 'log', CRM_APP_URL: 'http://127.0.0.1:3100' };
    expect(() => parseEnv(here)).toThrow('CRM_SMS is log');
    expect(() => parseEnv({ ...here, CRM_ALLOW_EXAMPLE_KEY: 'yes' })).not.toThrow();
  });
});

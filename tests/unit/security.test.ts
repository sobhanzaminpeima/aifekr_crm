import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { alertText } from '@/app/app/account/alerts/text';
import { ACCOUNT_MENU } from '@/app/app/account/menu';
import { afterProof } from '@/app/app/account/prove/next';
import { deviceName } from '@/lib/accounts/device-name';
import { guessCounts, proofCounts, secondCounts } from '@/lib/accounts/guesses';
import { createKnownDevice } from '@/lib/accounts/known-device';
import { createKeyedHash } from '@/lib/crypto/keyed-hash';
import { EXAMPLE_MASTER_KEY } from '@/lib/env/master-keys';
import { createTranslate, type MessageKey } from '@/lib/i18n/translate';
import { kindOfCode } from '@/lib/security/factors';
import { createPasskeys } from '@/lib/security/passkeys';
import { messagesOf } from '@/messages';

const hash = createKeyedHash([{ id: 'test', key: EXAMPLE_MASTER_KEY }]);

describe('the name of a device', () => {
  const chrome = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0';
  it.each([
    [`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${chrome} Safari/537.36`, 'Chrome, Windows'],
    [`Mozilla/5.0 (Windows NT 10.0) ${chrome} Safari/537.36 Edg/149.0`, 'Edge, Windows'],
    [`Mozilla/5.0 (Linux; Android 16; K) ${chrome} Mobile Safari/537.36`, 'Chrome, Android'],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1',
      'Safari, iPhone',
    ],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Firefox, Linux'],
    ['<script>alert(1)</script>', ''],
    ['', ''],
    [null, ''],
  ])('%s', (agent, name) => {
    expect(deviceName(agent)).toBe(name);
  });
});

describe('one field for two kinds of codes', () => {
  it.each([
    ['123456', 'authenticator'],
    ['۱۲۳ ۴۵۶', 'authenticator'],
    ['12345-67890-12345-67890', 'recovery_code'],
    ['1234567', null],
    ['', null],
    ['1'.repeat(5000), null],
  ])('%s', (typed, kind) => {
    expect(kindOfCode(typed)).toBe(kind);
  });
});

describe('the way back after a proof', () => {
  it.each([
    [undefined, '/app/account'],
    ['/app/staff?after=1', '/app/staff?after=1'],
    ['/app/settings/branches', '/app/settings/branches'],
    ['/app/staff/018f/x', '/app/staff/018f/x'],
    ['/app/roles/new', '/app/roles/new'],
    ['/app/account/prove', '/app/account'],
    ['/app/account/prove?next=/app/staff', '/app/account'],
    ['/app/x/../account/prove/code', '/app/account'],
    ['https://evil.example', '/app'],
    ['//evil.example', '/app'],
  ])('%s', (next, path) => {
    expect(afterProof(next)).toBe(path);
  });
});

describe('the limits for guessing', () => {
  const phone = '+12025550199';
  const names = (address: string | null, known: string | null) =>
    guessCounts(hash, 'password', { phone, address, known }).map(({ name }) => name);

  it('give a browser that the person knows its own count, apart from all strangers', () => {
    expect(names('198.51.100.1', 'device-1')).toEqual(['device', 'overall']);
    const stranger = guessCounts(hash, 'password', { phone, address: '198.51.100.1', known: null });
    const own = guessCounts(hash, 'password', { phone, address: '198.51.100.1', known: 'd' });
    const keys = new Set(stranger.map(({ key }) => key));
    expect(own.some(({ key }) => keys.has(key))).toBe(false);
  });

  it('count a stranger by place, number and in all, and each way for itself', () => {
    expect(names('198.51.100.1', null)).toEqual(['pair', 'address', 'number', 'overall']);
    const input = { phone, address: '198.51.100.1', known: null };
    const [a, b] = (['password', 'recovery'] as const).map((way) => guessCounts(hash, way, input));
    expect(a!.map(({ key }) => key).filter((key) => b!.some((one) => one.key === key))).toEqual([]);
  });

  it('are for each session and person', () => {
    expect(proofCounts(hash, 'a')).not.toEqual(proofCounts(hash, 'b'));
    expect(secondCounts(hash, 'a', null)).not.toEqual(secondCounts(hash, 'b', null));
    expect(secondCounts(hash, 'a', 'd')[0]!.name).toBe('device');
  });
});

it('the mark of a known browser can go on with the same id', () => {
  const devices = createKnownDevice(hash);
  const phone = '+12025550198';
  const id = devices.idOf(devices.issue(phone), phone)!;
  expect(devices.idOf(devices.issue(phone, undefined, id), phone)).toBe(id);
});

it.each([
  ['https://crm.example.com', true],
  ['http://localhost:3100', true],
  ['http://127.0.0.1:3100', false],
  ['http://[::1]:3100', false],
])('passkeys at %s: %s', (appUrl, isPossible) => {
  expect(createPasskeys({ appUrl, name: 'Test' }).isPossible).toBe(isPossible);
});

it('every entry of the menu has its page', () => {
  const t = createTranslate<MessageKey>('en', messagesOf.en);
  for (const { href } of ACCOUNT_MENU) {
    expect(existsSync(`src/app${href}/page.tsx`), href).toBe(true);
  }
  expect(ACCOUNT_MENU.at(-1)!.label(t, 2)).toContain('2');
});

describe('the text of an alert', () => {
  const fa = createTranslate<MessageKey>('fa', messagesOf.fa);
  const { alerts, news, unknownDevice, unnamedOwner } = messagesOf.fa.security;
  it('has its data, with the digits of the language', () => {
    expect(alertText(fa, 'phone_changed', { phone: '0912•••••67' })).toContain('۰۹۱۲•••••۶۷');
    expect(alertText(fa, 'new_device', { device: '' })).toContain(unknownDevice);
    const owner = { business: 'کافه', person: '', phone: '0912•••••67' };
    const text = alertText(fa, 'owner_phone_change_started', owner);
    expect(text).toContain(unnamedOwner);
    // Dots are neutral: without the marks the parts of the number change their places.
    expect(text).toContain('\u2066۰۹۱۲•••••۶۷\u2069');
    expect(alertText(fa, 'password_changed', {})).toBe(alerts.password_changed);
  });
  it('is a general one for an unknown kind or missing data', () => {
    for (const [kind, data] of [
      ['from_the_future', {}],
      ['passkey_added', {}],
      ['passkey_added', null],
      ['toString', {}],
    ] as const) {
      expect(alertText(fa, kind, data)).toBe(news.general);
    }
  });
});

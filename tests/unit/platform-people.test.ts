import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { afterProof } from '@/app/admin/(work)/prove/next';
import { staffAlertText } from '@/app/admin/(work)/me/alerts/text';
import { restOf, whatHappens } from '@/app/admin/(work)/approvals/what';
import { PEOPLE_MENU } from '@/app/admin/(work)/menu/people';
import { createKeyedHash } from '@/lib/crypto/keyed-hash';
import { EXAMPLE_MASTER_KEY } from '@/lib/env/master-keys';
import { createTranslate, type MessageKey } from '@/lib/i18n/translate';
import { createLimits, PEOPLE_LIMITS } from '@/lib/platform/people/limits';
import { nameOf } from '@/lib/platform/people/me';
import { PLAIN_ROLES } from '@/lib/platform/people/staff';
import { platform } from '@/messages/fa/platform';
import { messagesOf } from '@/messages';

const t = createTranslate<MessageKey>('en', messagesOf.en);

describe('the way back after a proof', () => {
  it.each([
    ['/admin/staff/invite', '/admin/staff/invite'],
    ['/admin/staff', '/admin/staff'],
    [undefined, '/admin/me'],
    ['/admin/prove', '/admin/me'],
    ['/admin/prove?next=%2Fadmin%2Fstaff', '/admin/me'],
    ['/admin/signin', '/admin'],
    ['https://elsewhere.example', '/admin'],
    ['//elsewhere.example/admin', '/admin'],
    ['/admin/../app', '/admin'],
    ['/admin@elsewhere.example', '/admin'],
    [['/admin/staff', '/admin/me'], '/admin'],
  ])('%s', (wanted, next) => {
    expect(afterProof(wanted)).toBe(next);
  });
});

describe('the limits of the sign-in', () => {
  const limits = createLimits(createKeyedHash([{ id: 'test', key: EXAMPLE_MASTER_KEY }]));
  const guess = (more: Partial<{ login: string; address: string | null; known: string }> = {}) =>
    limits.guess('password', { login: 'mina', address: '198.51.100.7', known: null, ...more });

  it('hide the name and the address', () => {
    const text = JSON.stringify(guess());
    expect(text).not.toContain('mina');
    expect(text).not.toContain('198.51');
  });

  it('count a known browser apart from strangers', () => {
    const strangers = new Set(guess().map(({ key }) => key));
    const known = guess({ known: 'a-browser' }).map(({ key }) => key);
    expect(known.some((key) => strangers.has(key))).toBe(false);
  });

  it('let nobody wait longer than half an hour, and give one place less than the name', () => {
    for (const { seconds } of Object.values(PEOPLE_LIMITS)) {
      expect(seconds).toBeLessThanOrEqual(30 * 60);
    }
    expect(PEOPLE_LIMITS.pair.max).toBeLessThan(PEOPLE_LIMITS.login.max);
  });
});

describe('what an approval says', () => {
  const of = { action: 'staff.make_owner', target: 'Mina', targetId: 'x', details: {} };

  it('names the person and what happens, for each way to become an owner', () => {
    const texts = ['role', 'open', 'link'].map((kind) =>
      whatHappens(t, { ...of, details: { kind } }),
    );
    expect(new Set(texts).size).toBe(3);
    for (const text of texts) expect(text).toContain('Mina');
    expect(restOf({ ...of, details: { kind: 'role' } })).toEqual([]);
  });

  it('shows everything of an action that it does not know', () => {
    const one = { ...of, action: 'thing.do', target: null, details: { count: 5, all: true } };
    expect(whatHappens(t, one)).toContain('thing.do');
    expect(whatHappens(t, one)).toContain('x');
    expect(restOf(one)).toEqual([
      ['count', '5'],
      ['all', 'true'],
    ]);
  });
});

describe('the texts of alerts', () => {
  const data = {
    device: 'Firefox',
    name: 'Key',
    person: 'Mina',
    business: 'Shop',
    incident: 'disk_low',
    reseller: 'Partner',
  };
  it('has one for each kind, and a general one for the rest', () => {
    const general = staffAlertText(t, 'of_a_newer_version', {});
    for (const kind of Object.keys(platform.alerts)) {
      expect(staffAlertText(t, kind, data), kind).not.toBe(general);
    }
    expect(staffAlertText(t, 'new_device', { device: '' })).toContain('Unknown device');
    expect(staffAlertText(t, 'staff_added', null)).toBe(general);
    expect(staffAlertText(t, 'constructor', {})).toBe(general);
  });
});

it('gives no owner by an invitation', () => {
  expect(PLAIN_ROLES).not.toContain('owner');
});

it('has a page behind every entry of the menu', () => {
  for (const { href } of PEOPLE_MENU) {
    expect(existsSync(`src/app/admin/(work)/${href.slice('/admin/'.length)}/page.tsx`)).toBe(true);
  }
});

it('takes one short line as a name', () => {
  expect(nameOf('  my   phone ')).toBe('my phone');
  expect(nameOf('')).toBeNull();
  expect(nameOf('x'.repeat(61))).toBeNull();
});

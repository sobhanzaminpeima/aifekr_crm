import { describe, expect, it } from 'vitest';
import { createTranslate, type MessageKey } from '@/lib/i18n/translate';
import { messagesOf } from '@/messages';
import { markOf, toPage } from '@/lib/support/marks';
import {
  actionText,
  changesOf,
  platformAlertText,
  targetName,
  type Words,
} from '@/lib/support/describe';
import { readPeriod } from '@/app/app/audit/period';

const ID = '0190a1b2-0000-7000-8000-000000000001';
const words: Words = {
  log: 'business',
  t: createTranslate<MessageKey>('fa', messagesOf.fa),
  messages: messagesOf.fa,
  names: new Map([[ID, 'سارا']]),
  zone: 'Asia/Tehran',
};
const changes = (before: unknown, after: unknown) =>
  changesOf(words, { before, after }).map(({ label, ...one }) => [label, one.before, one.after]);

describe('what changed, in words', () => {
  it('shows only what is different, with both sides', () => {
    expect(changes({ name: 'یک', isOn: false }, { name: 'یک', isOn: true })).toEqual([
      ['روشن', 'نه', 'بله'],
    ]);
    expect(changes(undefined, { name: 'یک' })).toEqual([['نام', null, 'یک']]);
    expect(changes(null, null)).toEqual([]);
    expect(changes('odd', [1])).toEqual([]);
  });

  it('writes roles, names, times and numbers for people', () => {
    expect(changes({ role: 'seller' }, { role: 'manager' })).toEqual([['نقش', 'فروشنده', 'مدیر']]);
    expect(changes({ recordsTo: ID }, { recordsTo: null })).toEqual([
      ['کارها رسید به', 'سارا', 'خالی'],
    ]);
    expect(changes(undefined, { hours: 12, day: '2026-03-21' })).toEqual([
      ['ساعت', null, '۱۲'],
      ['روز', null, '۱ فروردین ۱۴۰۵'],
    ]);
    const [[, , time]] = changes(undefined, { deletedAt: '2026-03-21T10:00:00.000Z' }) as [
      string[],
    ];
    expect(time).toContain('۱۳:۳۰');
  });

  it('never shows a whole phone number, a secret, or an id without a name', () => {
    const [[, , phone]] = changes(undefined, { phone: '+989121230340' }) as [string[]];
    expect(phone).not.toMatch(/912123|۹۱۲۱۲۳/);
    expect(changes(undefined, { reason: '[redacted]' })).toEqual([['دلیل', null, 'پنهان']]);
    expect(changes(undefined, { owner: ID.replace('0001', '0002') })).toEqual([
      ['صاحب', null, 'بدون نام'],
    ]);
    expect(changes({ version: 1, masterKeyId: 'a' }, { version: 2, masterKeyId: 'b' })).toEqual([]);
  });

  it('does not take a typed name for one of our words', () => {
    expect(changes(undefined, { name: 'open' })).toEqual([['نام', null, 'open']]);
    expect(changes(undefined, { status: 'open' })).toEqual([['وضعیت', null, 'باز']]);
    expect(changes(undefined, { status: 'constructor' })).toEqual([['وضعیت', null, 'constructor']]);
  });

  it('knows no text for a code that is not there', () => {
    for (const code of ['branch', 'branch.nothing', 'constructor.name', '__proto__.x', '']) {
      expect(actionText(messagesOf.fa, 'business', code)).toBeUndefined();
    }
  });

  it('names what an entry is about', () => {
    expect(targetName(words, { targetId: ID })).toBe('سارا');
    expect(targetName(words, { targetId: 'x', before: { name: 'مرکزی' } })).toBe('مرکزی');
    expect(targetName(words, { targetId: 'x' })).toBeUndefined();
  });

  it('writes an alert only when nothing in it is missing', () => {
    expect(platformAlertText(messagesOf.en, 'support_opened', { business: 'Cafe' })).toContain(
      'Cafe',
    );
    expect(platformAlertText(messagesOf.en, 'support_opened', {})).toBeUndefined();
    expect(platformAlertText(messagesOf.en, 'something_new', {})).toBeUndefined();
  });
});

describe('the period of a filter', () => {
  const now = new Date('2026-03-25T12:00:00Z');
  const period = (from?: string, to?: string) => readPeriod({ from, to }, 'fa', 'Asia/Tehran', now);
  it('counts both days whole, in the zone of the business', () => {
    expect(period('۱۴۰۵/۰۱/۰۱', '1405/1/2')).toMatchObject({
      from: new Date('2026-03-20T20:30:00Z'),
      until: new Date('2026-03-22T20:30:00Z'),
      isWrong: false,
    });
  });
  it('completes a missing day and turns a wrong order around', () => {
    expect(period('1405/1/1').range).toEqual({ from: '2026-03-21', to: '2026-03-25' });
    expect(period(undefined, '1405/1/1').range).toEqual({ from: '2026-03-21', to: '2026-03-21' });
    expect(period('1405/1/2', '1405/1/1').range).toEqual({ from: '2026-03-21', to: '2026-03-22' });
  });
  it('says when a day is not one', () => {
    expect(period('1405/13/1')).toEqual({ isWrong: true });
    expect(period()).toEqual({ isWrong: false });
  });
});

describe('pages of a long list', () => {
  const rows = [3, 2, 1].map((at) => ({ id: ID, createdAt: new Date(at) }));
  const mark = markOf(rows[1]!);
  it('says which pages are around this one', () => {
    expect(toPage(rows, 2, {})).toMatchObject({ newer: undefined, older: `2_${ID}` });
    expect(toPage(rows, 3, {})).toMatchObject({ newer: undefined, older: undefined });
    expect(toPage(rows, 3, { older: mark })).toMatchObject({ newer: `3_${ID}`, older: undefined });
    expect(toPage([], 3, { older: mark })).toEqual({ rows: [] });
    // Backwards the rows come in the other order.
    const back = toPage(rows.toReversed(), 2, { newer: mark });
    expect(back.rows.map(({ createdAt }) => createdAt.getTime())).toEqual([2, 1]);
    expect(back).toMatchObject({ newer: `2_${ID}`, older: `1_${ID}` });
  });
  it('takes a mark that nobody made for none', () => {
    expect(toPage(rows, 3, { older: '1; drop table' }).newer).toBeUndefined();
  });
});

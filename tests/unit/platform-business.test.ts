import { describe, expect, it } from 'vitest';
import { one, wayOf } from '@/app/admin/(work)/businesses/pages';
import { checkContact, contactOf } from '@/lib/announcements/contact';
import { flagCounts, placeOf } from '@/lib/flags';
import { money } from '@/lib/money';
import { stateOf } from '@/lib/platform/product/announcements';
import { countingNow, fitsRegion } from '@/lib/platform/product/plans';

const ids = Array.from({ length: 4000 }, () => crypto.randomUUID());

describe('the share of a feature', () => {
  it('is always the same for one business, in any writing of its id', () => {
    for (const id of ids.slice(0, 50)) {
      expect(placeOf('new.board', id)).toBe(placeOf('new.board', id.toUpperCase()));
    }
  });
  it('who is in stays in when the share grows, and it is about the share', () => {
    const inside = (percent: number) =>
      ids.filter((id) => flagCounts({ name: 'new.board', percent }, id, null));
    expect(inside(0)).toEqual([]);
    expect(inside(100)).toHaveLength(ids.length);
    const [ten, thirty] = [inside(10), new Set(inside(30))];
    expect(ten.every((id) => thirty.has(id))).toBe(true);
    expect(ten.length / ids.length).toBeGreaterThan(0.07);
    expect(ten.length / ids.length).toBeLessThan(0.13);
  });
  it('another feature begins with other customers, and a choice wins', () => {
    const [id] = ids as [string];
    expect(ids.some((one) => placeOf('a.b', one) !== placeOf('c.d', one))).toBe(true);
    expect(flagCounts({ name: 'x', percent: 0 }, id, true)).toBe(true);
    expect(flagCounts({ name: 'x', percent: 100 }, id, false)).toBe(false);
  });
});

describe('prices', () => {
  const line = (id: string, day: number, amount: bigint) => ({
    id,
    region: 'iran' as const,
    period: 'month' as const,
    price: money(amount, 'IRR'),
    validFrom: new Date(Date.UTC(2026, 0, day)),
  });
  it('the latest one that has begun counts', () => {
    const lines = [line('a', 1, 10n), line('b', 5, 20n), line('c', 9, 30n)];
    const at = (day: number) =>
      countingNow(lines, new Date(Date.UTC(2026, 0, day))).get('iran.month')?.id;
    expect([at(1), at(4), at(5), at(20)]).toEqual(['a', 'a', 'b', 'c']);
    expect(countingNow(lines, new Date(0)).size).toBe(0);
  });
  it('Iran pays in rials, the others do not', () => {
    expect(fitsRegion('iran', 'IRR')).toBe(true);
    expect(fitsRegion('iran', 'USD')).toBe(false);
    expect(fitsRegion('international', 'USD')).toBe(true);
    expect(fitsRegion('international', 'IRR')).toBe(false);
  });
});

it('the state of an announcement', () => {
  const now = new Date(1000);
  const row = { publishedAt: now, withdrawnAt: null, startsAt: new Date(0), endsAt: null };
  expect(stateOf({ ...row, publishedAt: null }, now)).toBe('draft');
  expect(stateOf(row, now)).toBe('shown');
  expect(stateOf({ ...row, startsAt: new Date(2000) }, now)).toBe('planned');
  expect(stateOf({ ...row, endsAt: now }, now)).toBe('over');
  expect(stateOf({ ...row, withdrawnAt: now }, now)).toBe('withdrawn');
});

describe('the contact of the support', () => {
  it('is cleaned, and something broken in the database is no contact', () => {
    expect(checkContact({ phone: '۰۲۱ ۸۸۷۷ ۶۶۵۵', email: ' ' })).toEqual({
      phone: '+982188776655',
      email: null,
    });
    expect(contactOf({ phone: 5 })).toEqual({ phone: null, email: null });
    expect(contactOf(undefined)).toEqual({ phone: null, email: null });
  });
});

describe('pages by cursor', () => {
  it('goes on and back with the filter', () => {
    const first = wayOf('/x', { status: 'active', plan: '' });
    expect(first).toMatchObject({ cursor: undefined, previous: undefined });
    expect(first.next('a')).toBe('/x?status=active&way=a');
    const third = wayOf('/x', {}, 'a,b');
    expect(third.cursor).toBe('b');
    expect(third.previous).toBe('/x?way=a');
    expect(wayOf('/x', {}, 'a').previous).toBe('/x');
  });
  it('several values of one name count as none', () => {
    expect(one(['a', 'b'])).toBe('');
    expect(one('a')).toBe('a');
  });
});

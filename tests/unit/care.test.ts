import { describe, expect, it } from 'vitest';
import { fillText, isHeld, isQuiet } from '@/lib/care/journeys';
import { renewalOf, type Line } from '@/lib/care/renewal';
import { healthOf } from '@/lib/pilot/journeys';
import { advise } from '@/lib/platform/care';

const day = (text: string) => new Date(`${text}T00:00:00Z`);
const line = (businessId: string, at: string, before: number, monthly: number): Line => ({
  businessId,
  at: day(at),
  before: BigInt(before),
  monthly: BigInt(monthly),
  currency: 'IRR',
});

describe('the rate of renewal', () => {
  // Worked out by hand. On 1 May five businesses pay: a 100, b 200, c 300, d 400, e 500.
  // In May: a stays. b goes up to 250. c leaves on the 10th. d leaves on the 5th and is back on the
  // 20th, now for 350. e is late on the 31st and still counts. f is new on the 3rd and leaves on the 28th.
  // g left in April. So 4 of 5 are kept: 80 percent. Lost: 300. Kept income: 100+250+350+500 = 1200.
  const lines = [
    line('a', '2026-01-10', 0, 100),
    line('b', '2026-02-10', 0, 200),
    line('b', '2026-05-15', 200, 250),
    line('c', '2026-03-10', 0, 300),
    line('c', '2026-05-10', 300, 0),
    line('d', '2026-03-11', 0, 400),
    line('d', '2026-05-05', 400, 0),
    line('d', '2026-05-20', 0, 350),
    line('e', '2026-04-30', 0, 500),
    line('e', '2026-05-31', 500, 500),
    line('f', '2026-05-03', 0, 900),
    line('f', '2026-05-28', 900, 0),
    line('g', '2026-01-01', 0, 700),
    line('g', '2026-04-20', 700, 0),
  ];
  it('is the same as the example that was worked out by hand', () => {
    const wanted = {
      start: 5,
      kept: 4,
      rate: 80,
      lost: [{ currency: 'IRR', amount: 300n }],
      income: [{ currency: 'IRR', amount: 1200n }],
    };
    expect(renewalOf(lines, day('2026-05-01'), day('2026-06-01'))).toEqual(wanted);
    // The order of the lines does not matter.
    expect(renewalOf(lines.toReversed(), day('2026-05-01'), day('2026-06-01'))).toEqual(wanted);
  });
  it('says nothing when nobody paid at the start', () => {
    expect(renewalOf(lines, day('2026-01-01'), day('2026-01-02'))).toMatchObject({
      start: 0,
      rate: null,
    });
  });
});

describe('the rules of a journey', () => {
  it('keep a business in its group, and about as many as wanted', () => {
    const ids = Array.from({ length: 2000 }, (_, i) => `business-${i}`);
    const held = ids.filter((id) => isHeld(id, 'use_falls', 10));
    expect(held.length).toBeGreaterThan(150);
    expect(held.length).toBeLessThan(250);
    expect(ids.filter((id) => isHeld(id, 'use_falls', 10))).toEqual(held);
    expect(ids.some((id) => isHeld(id, 'use_falls', 0))).toBe(false);
  });
  it('know the quiet hours, also over midnight', () => {
    expect([20, 21, 23, 0, 8, 9].map((hour) => isQuiet(hour, 21, 9))).toEqual([
      false,
      true,
      true,
      true,
      true,
      false,
    ]);
    expect([12, 13, 14].map((hour) => isQuiet(hour, 13, 14))).toEqual([false, true, false]);
    expect(isQuiet(5, 7, 7)).toBe(false);
  });
  it('put only known numbers into a text', () => {
    expect(fillText('{answered} of {other} {constructor}', { answered: '3' })).toBe(
      '3 of {other} {constructor}',
    );
  });
});

describe('the health of a business', () => {
  const good = {
    activeDays: 5,
    staffActive: 2,
    channels: 1,
    approvals: 0,
    waiting: 0,
    answered: 20,
    deals: 1,
    automated: 10,
  };
  it('says why, and calls only strong reasons a danger', () => {
    expect(healthOf(good).reasons).toEqual([]);
    expect(healthOf({ ...good, automated: 1, corrections: 3, talks: 1 })).toMatchObject({
      colour: 'yellow',
      reasons: ['agents_little', 'wrong_answers', 'tickets_open'],
    });
    expect(healthOf({ ...good, usual: 40, changes: 19 })).toMatchObject({
      colour: 'yellow',
      reasons: ['use_falls'],
    });
    expect(healthOf({ ...good, usual: 19, changes: 0 }).reasons).toEqual([]);
    expect(healthOf({ ...good, usual: 40, changes: 1, isLate: true }).colour).toBe('red');
  });
});

describe('the retention agent', () => {
  const nothing = { sent: 0, reached: 0, held: 0, heldReached: 0 };
  const ask = (more: Partial<Parameters<typeof advise>[0]> = {}) =>
    advise({ health: null, monthly: 10n, bigFrom: 100n, result: nothing, ...more });
  it('proposes a call for a large customer and for late money', () => {
    expect(ask()).toEqual({ action: 'message', why: 'usual' });
    expect(ask({ monthly: 100n })).toEqual({ action: 'call', why: 'big' });
    const health = { ...healthOf({ ...good(), isLate: true }) };
    expect(ask({ health })).toEqual({ action: 'call', why: 'late_money' });
  });
  it('learns when a message helps no more than silence', () => {
    const result = { sent: 20, reached: 4, held: 10, heldReached: 2 };
    expect(ask({ result }).why).toBe('message_fails');
    expect(ask({ result: { ...result, reached: 5 } }).why).toBe('usual');
    expect(ask({ result: { ...result, sent: 19 } }).why).toBe('usual');
  });
  const good = () => ({
    activeDays: 5,
    staffActive: 1,
    channels: 1,
    approvals: 0,
    waiting: 0,
    answered: 1,
    deals: 0,
  });
});

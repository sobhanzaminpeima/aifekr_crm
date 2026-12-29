import { describe, expect, it } from 'vitest';
import { capOpens, outreachSettings, quietOver, scoreOf } from '@/lib/outreach/policy';

const zone = 'Asia/Tehran';
const at = (text: string) => new Date(text);
describe('quiet hours', () => {
  const night = { quietFrom: 21, quietUntil: 9 };
  it.each([
    // 20:59, 21:00, 23:30, 08:59 and 09:00 in Tehran.
    ['2026-12-26T17:29:00Z', null],
    ['2026-12-26T17:30:00Z', '2026-12-27T05:30:00.000Z'],
    ['2026-12-26T20:00:00Z', '2026-12-27T05:30:00.000Z'],
    ['2026-12-27T05:29:00Z', '2026-12-27T05:30:00.000Z'],
    ['2026-12-27T05:30:00Z', null],
  ])('%s', (now, over) => {
    expect(quietOver(at(now), night, zone)?.toISOString() ?? null).toBe(over);
  });
  it('can lie inside one day, or not be there', () => {
    const noon = { quietFrom: 13, quietUntil: 16 };
    expect(quietOver(at('2026-12-26T10:00:00Z'), noon, zone)?.toISOString()).toBe(
      '2026-12-26T12:30:00.000Z',
    );
    expect(quietOver(at('2026-12-26T14:00:00Z'), noon, zone)).toBeNull();
    expect(quietOver(at('2026-12-26T14:00:00Z'), { quietFrom: 5, quietUntil: 5 }, zone)).toBeNull();
  });
});

it('a cap opens when the oldest message that counts is a week old', () => {
  const now = at('2026-12-26T12:00:00Z');
  const days = (n: number) => new Date(now.getTime() - n * 86_400_000);
  expect(capOpens([], now, 1)).toBeNull();
  expect(capOpens([days(8)], now, 1)).toBeNull();
  expect(capOpens([days(3)], now, 1)).toEqual(days(-4));
  expect(capOpens([days(1), days(6)], now, 2)).toEqual(days(-1));
  expect(capOpens([days(1), days(6)], now, 3)).toBeNull();
});

it('a lead has a score with its reasons', () => {
  const cold = { heard: null, progress: 0, isBig: false, hasQuote: false, still: 40 };
  expect(scoreOf(cold)).toEqual({ score: 0, reasons: ['cold'] });
  expect(scoreOf({ heard: 1, progress: 1, isBig: true, hasQuote: true, still: 1 })).toEqual({
    score: 100,
    reasons: ['wrote', 'far', 'big', 'quoted'],
  });
  expect(scoreOf({ heard: 5, progress: 0.5, isBig: false, hasQuote: false, still: 5 }).score).toBe(
    35,
  );
});

it('is off until somebody switches it on', () => {
  expect(outreachSettings.parse({})).toMatchObject({ on: false, quietFrom: 21, perWeek: 1 });
});

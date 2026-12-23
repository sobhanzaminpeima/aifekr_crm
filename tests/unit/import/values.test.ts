import { describe, expect, it } from 'vitest';
import { cleanAmount, cleanEmails, cleanName, cleanPhones, cleanTags } from '@/lib/import';

describe('phones', () => {
  it.each([
    ['۰۹۱۲ ۱۲۳ ۴۵۶۷', ['+989121234567']],
    ['٠٩١٢١٢٣٤٥٦٧', ['+989121234567']],
    ['０９１２１２３４５６７', ['+989121234567']],
    ['9121234567', ['+989121234567']],
    ['9121234567.0', ['+989121234567']],
    ['9,121,234,567', ['+989121234567']],
    ['989121234567', ['+989121234567']],
    ['0912–123–4567', ['+989121234567']],
    ['+98 (0) 912 123 4567', ['+989121234567']],
    ['(021) 88776655', ['+982188776655']],
    ['2188776655', ['+982188776655']],
    ['موبایل: 09121234567 (منزل)', ['+989121234567']],
    ['09121234567 - 09121234568', ['+989121234567', '+989121234568']],
    ['09121234567/09121234568', ['+989121234567', '+989121234568']],
    ['0912 123 4567 / 021 88776655', ['+989121234567', '+982188776655']],
    ['09121234567 09121234568', ['+989121234567', '+989121234568']],
    ['۰۹۱۲۱۲۳۴۵۶۷ یا ۰۹۱۲۱۲۳۴۵۶۸', ['+989121234567', '+989121234568']],
    ['09121234567\n+989121234567', ['+989121234567']],
    ['ندارد', []],
  ])('reads %j', (input, e164) => {
    const { phones, reasons } = cleanPhones(input);
    expect(phones.map((phone) => phone.e164)).toEqual(e164);
    expect(reasons).toEqual([]);
  });

  it.each([
    ['9.12E+09', 'phone_scientific'],
    ['9,12E+09', 'phone_scientific'],
    ['9.89121E+11', 'phone_scientific'],
    ['021-88776655 داخلی ۱۲', 'phone_extension'],
    ['فردا می‌گوید', 'phone_not_a_number'],
    ['0912123456', 'phone_invalid'],
    ['88776655', 'phone_invalid'],
    ['0912 123 45', 'phone_invalid'],
  ])('refuses %j with %s', (input, reason) =>
    expect(cleanPhones(input)).toEqual({ phones: [], reasons: [reason] }),
  );

  it('keeps the good number next to a bad one', () =>
    expect(cleanPhones('09121234567، 0912')).toMatchObject({
      phones: [{ e164: '+989121234567' }],
      reasons: ['phone_invalid'],
    }));
});

it('reads emails', () => {
  expect(
    cleanEmails('Sara <Sara@Example.com>; mailto:info@example.com ، sara@example.com'),
  ).toEqual({
    emails: ['sara@example.com', 'info@example.com'],
    reasons: [],
  });
  expect(cleanEmails('sara@example')).toEqual({ emails: [], reasons: ['email_invalid'] });
});

describe('amounts', () => {
  const toman = { currency: 'IRR', unit: 'toman' } as const;
  const rial = { currency: 'IRR', unit: 'rial' } as const;

  it.each([
    ['۱۲٬۵۰۰', toman, 125_000n],
    ['12,500', rial, 12_500n],
    ['1.250.000', toman, 12_500_000n],
    ['1/250/000', rial, 1_250_000n],
    ['۱۲٬۵۰۰ ریال', toman, 12_500n],
    ['12500 تومان', rial, 125_000n],
    ['1,000 ﷼', toman, 1000n],
    ['2.5 میلیون', toman, 25_000_000n],
    ['۳ میلیارد ریال', toman, 3_000_000_000n],
    ['1250000.00', rial, 1_250_000n],
    ['1٬250.0', toman, 12_500n],
  ])('reads %j', (input, rules, amount) =>
    expect(cleanAmount(input, rules)).toEqual({ ok: true, money: { amount, currency: 'IRR' } }),
  );

  it.each([
    ['1500', { currency: 'IRR', unit: null }, 'amount_unit_unknown'],
    ['1.2E+07', toman, 'amount_scientific'],
    ['1.250', toman, 'amount_too_precise'],
    ['1.5', rial, 'amount_too_precise'],
    ['1,5', toman, 'amount_format'],
    ['2 میلیون و 500 هزار', toman, 'amount_format'],
    ['حدود 200', toman, 'amount_format'],
    ['200 USD', toman, 'amount_other_currency'],
    ['12 تومان', { currency: 'USD', unit: null }, 'amount_other_currency'],
    ['(3,000)', toman, 'amount_negative'],
    ['99999999999999999999', toman, 'amount_too_large'],
  ] as const)('refuses %j with %s', (input, rules, reason) =>
    expect(cleanAmount(input, rules)).toEqual({ ok: false, reason }),
  );

  it('reads negative amounts when they are allowed, and other currencies', () => {
    expect(cleanAmount('(3,000)', { ...rial, allowNegative: true })).toMatchObject({
      money: { amount: -3000n },
    });
    expect(cleanAmount('$12.50', { currency: 'USD', unit: null })).toMatchObject({
      money: { amount: 1250n, currency: 'USD' },
    });
  });
});

it('reads tags and names', () => {
  expect(cleanTags('ویژه، عمده; ويژه #vip\nVIP')).toEqual({
    tags: ['ویژه', 'عمده', 'vip'],
    reasons: [],
  });
  expect(cleanTags('x'.repeat(41)).reasons).toEqual(['text_too_long']);
  expect(cleanTags(Array.from({ length: 21 }, (_, i) => `t${i}`).join())).toMatchObject({
    tags: { length: 20 },
    reasons: ['too_many_values'],
  });
  expect(cleanName(' علي   رضا ')).toEqual({ ok: true, text: 'علی رضا' });
  expect(cleanName('09121234567')).toEqual({ ok: false, reason: 'name_without_letters' });
  expect(cleanName('???? ????')).toEqual({ ok: false, reason: 'bad_characters' });
  expect(cleanName('ن'.repeat(121))).toEqual({ ok: false, reason: 'text_too_long' });
});

import { describe, expect, it } from 'vitest';
import { createLogger } from '@/lib/log';
import { maskJson, maskText } from '@/lib/log/mask';

describe('maskText hides', () => {
  it.each([
    // Iranian mobile numbers
    ['call 09121234567 now', 'call [phone] now'],
    ['9121234567', '[phone]'],
    ['+989121234567', '[phone]'],
    ['00989121234567', '[phone]'],
    ['989121234567', '[phone]'],
    ['+98 912 123 45 67', '[phone]'],
    ['+98 (0) 912-123-4567', '[phone]'],
    ['0912 123 4567', '[phone]'],
    ['0912-123-4567', '[phone]'],
    ['0912.123.4567', '[phone]'],
    ['(0912) 123 4567', '([phone]'],
    ['۰۹۱۲۱۲۳۴۵۶۷', '[phone]'],
    ['٠٩١٢١٢٣٤٥٦٧', '[phone]'],
    ['۰۹۱۲ ۱۲۳ ۴۵۶۷', '[phone]'],
    ['۰9۱2-123۴۵۶٧', '[phone]'],
    ['0912\u200c123\u200c4567', '[phone]'],
    ['0912\u00a0123\u00a04567', '[phone]'],
    ['شماره۰۹۱۲۱۲۳۴۵۶۷است', 'شماره[phone]است'],
    ['tel:09121234567,09351234567', 'tel:[phone],[phone]'],
    ['user_09121234567.json', 'user_[phone].json'],
    // Iranian numbers with an area code
    ['021-88123456', '[phone]'],
    ['۰۲۱ ۸۸۱۲ ۳۴۵۶', '[phone]'],
    ['+98 21 8812 3456', '[phone]'],
    // International numbers
    ['+14155550123', '[phone]'],
    ['+1 (415) 555-0123', '[phone]'],
    ['(415) 555-0123', '[phone]'],
    ['415-555-0123', '[phone]'],
    ['+44 20 7946 0958', '[phone]'],
    ['0049 1512 3456789', '[phone]'],
    ['971501234567', '[number]'],
    // National numbers with a right checksum
    ['national 0013542419', 'national [national number]'],
    ['کد ملی ۰۰۱۳۵۴۲۴۱۹', 'کد ملی [national number]'],
    ['001-354241-9', '[national number]'],
    // Bank cards and accounts
    ['6037991234567893', '[card]'],
    ['6037-9912-3456-7893', '[card]'],
    ['۶۰۳۷ ۹۹۱۲ ۳۴۵۶ ۷۸۹۳', '[card]'],
    ['IR062960000000100324200001', '[iban]'],
    ['IR06 2960 0000 0010 0324 2000 01', '[iban]'],
    // Email
    ['write to sara.ahmadi+crm@mail.example.co.uk!', 'write to [email]!'],
    ['<x@example.com>', '<[email]>'],
    // Secrets
    [
      'postgresql://crm_app:p%40s@db.internal:5432/crm',
      'postgresql://[redacted]@db.internal:5432/crm',
    ],
    ['redis://:example@10.0.0.1:6379', 'redis://[redacted]@10.0.0.1:6379'],
    ['Authorization: Bearer abc.def-123', 'Authorization: [redacted] [redacted]'],
    ['sent Basic Y3JtOnNlY3JldA==', 'sent Basic [redacted]'],
    ['jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl', 'jwt [token]'],
    [`/bot123456789:${'AAE-x_9'.repeat(5)}/sendMessage`, '/bot[token]/sendMessage'],
    ['GET /x?access_token=abc&page=2', 'GET /x?access_token=[redacted]&page=2'],
    ['{"password":"hunter2","page":2}', '{"password":"[redacted]","page":2}'],
    ['otp=۱۲۳۴۵', 'otp=[redacted]'],
    ['hash a1b2c3d4e5f60718293a4b5c6d7e8f9001122334', 'hash [token]'],
    ['key sk-' + 'Abcdefghij0123456789ABCDEFGHIJKLMN', 'key [token]'],
  ])('%j', (text, expected) => {
    expect(maskText(text)).toBe(expected);
  });
});

describe('maskText keeps', () => {
  it.each([
    '01900000-0000-7000-8000-000000000001',
    '019b4c2e-0912-7123-8456-091212345678',
    'event 019b4c2e-1234-7123-8456-123456789012 failed',
    '2026-12-23',
    '2026-12-23T09:12:34.567Z',
    '2026-12-23 09:12:34.567891+03:30',
    'at 1766448000123 ms',
    'took 1234 ms, 3 of 10 attempts',
    'price 1500000 rials',
    '127.0.0.1:15432',
    '192.168.100.200',
    'version 10.4.0, node 24.11.1',
    '0.09121234567',
    'at run (C:/app/src/worker/dispatcher.ts:123:45)',
    'commit a1b2c3d',
    'order 1234567890',
    'the token has expired',
  ])('%j', (text) => {
    expect(maskText(text)).toBe(text);
  });

  it('is quick for long text', () => {
    const start = performance.now();
    for (const part of ['a', '1', '1 ', 'a.', '-', 'aA1-', 'a=', '://'])
      maskText(part.repeat(20_000));
    expect(performance.now() - start).toBeLessThan(3000);
  });
});

it('maskJson works at every depth, for names, numbers and lists', () => {
  const id = '01900000-0000-7000-8000-000000000001';
  expect(
    maskJson({
      id,
      ms: 1766448000123,
      seconds: 1766448000,
      count: 7,
      phone: 9121234567,
      list: ['a@b.example', { apiKey: { inner: 'x' }, '09121234567': true, note: null }],
    }),
  ).toEqual({
    id,
    ms: 1766448000123,
    seconds: 1766448000,
    count: 7,
    phone: '[phone]',
    list: ['[email]', { apiKey: '[redacted]', '[phone]': true, note: null }],
  });
});

describe('createLogger', () => {
  function capture(level?: string) {
    const lines: string[] = [];
    const log = createLogger(level, { write: (line) => void lines.push(line) });
    return { log, lines, last: () => JSON.parse(lines.at(-1)!) };
  }

  it('writes one JSON line with level, time and the fields of the child', () => {
    const { log, lines, last } = capture();
    log.child({ jobId: '7', businessId: '01900000-0000-7000-8000-00000000000a' }).info('done');
    expect(lines).toHaveLength(1);
    expect(lines[0]!.endsWith('}\n')).toBe(true);
    expect(last()).toMatchObject({
      level: 'info',
      msg: 'done',
      jobId: '7',
      businessId: '01900000-0000-7000-8000-00000000000a',
    });
    expect(Date.now() - Date.parse(last().time)).toBeLessThan(60_000);
  });

  it('follows the level', () => {
    const { log, lines } = capture('warn');
    log.info('no');
    log.warn('yes');
    expect(lines).toHaveLength(1);
  });

  it('masks the message, fields, child fields, and errors with cause, stack and details', () => {
    const { log, lines } = capture();
    const cause = new Error('Key (phone)=(09121234567) already exists');
    const err = Object.assign(new Error('failed for sara@example.com', { cause }), {
      detail: 'card 6037991234567893',
      config: { headers: { Authorization: 'Bearer abcdef' } },
    });
    log
      .child({ from: '۰۹۱۲۱۲۳۴۵۶۷', token: 'child-secret' })
      .error({ err, user: { password: 'hunter2' } }, 'sms to %s', '+98 912 123 4567');
    const line = lines[0]!;
    expect(line).toContain('"stack"');
    for (const hidden of [
      '9121234567',
      '912 123',
      'sara@',
      '6037',
      'abcdef',
      'hunter2',
      'child-secret',
    ]) {
      expect(line).not.toContain(hidden);
    }
  });
});

import { expect, it } from 'vitest';
import { formatPhone, maskPhone, parsePhone } from '@/lib/phone';

const mobile = { ok: true, e164: '+989121234567', kind: 'mobile', country: 'IR' };

it.each([
  '09121234567',
  '۰۹۱۲۱۲۳۴۵۶۷',
  '٠٩١٢١٢٣٤٥٦٧',
  '0912 123 45 67',
  '0912-123-4567',
  '9121234567',
  '989121234567',
  '+98 912 123 4567',
  '+98 (0) 912 123 4567',
  '00989121234567',
  '۰۰۹۸۹۱۲۱۲۳۴۵۶۷',
  '\u200e+989121234567\u202c',
])('reads the Iranian mobile number %j', (input) => expect(parsePhone(input)).toEqual(mobile));

it('reads landlines with area code and numbers of other countries', () => {
  expect(parsePhone('۰۲۱-۸۸۷۷۶۶۵۵')).toMatchObject({ e164: '+982188776655', kind: 'landline' });
  expect(parsePhone('026 3255 1234')).toMatchObject({ e164: '+982632551234', kind: 'landline' });
  expect(parsePhone('+49 30 901820')).toMatchObject({ e164: '+4930901820', country: 'DE' });
  expect(parsePhone('+90 532 123 45 67')).toMatchObject({ kind: 'mobile', country: 'TR' });
  expect(parsePhone('0532 123 45 67', 'TR')).toMatchObject({ e164: '+905321234567' });
});

it.each([
  ['', 'empty'],
  [' \u200c ', 'empty'],
  ['ندارد', 'not_a_number'],
  ['0912123456x', 'not_a_number'],
  ['+', 'not_a_number'],
  ['9'.repeat(41), 'not_a_number'],
  ['0912123456', 'invalid'],
  ['091212345678', 'invalid'],
  ['88776655', 'invalid'],
  ['+999123456789', 'invalid'],
])('refuses %j because it is %s', (input, reason) =>
  expect(parsePhone(input)).toEqual({ ok: false, reason }),
);

it('shows a number, and hides its middle', () => {
  expect(formatPhone('+989121234567', 'fa')).toBe('۰۹۱۲ ۱۲۳ ۴۵۶۷');
  expect(formatPhone('+4930901820', 'en')).toBe('+49 30 901820');
  expect(maskPhone('+989121234567', 'fa')).toBe('۰۹۱۲•••••۶۷');
  expect(maskPhone('+4930901820', 'en')).toBe('+493•••••20');
  expect(maskPhone('12345', 'en')).toBe('•••••45');
});

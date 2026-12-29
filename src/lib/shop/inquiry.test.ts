import { expect, it } from 'vitest';
import { newToken } from '@/lib/accounts/token';
import { readInquiry, statusQuestion } from './inquiry';

it('matches a whole tracking question, with optional Persian, Arabic or Latin order digits', () => {
  for (const text of [
    'سفارش من كجاست؟',
    'سفارشم کجاست ؟',
    'سفارش من آماده است؟',
    'Where is my order?',
  ])
    expect(statusQuestion(text)).toEqual({ number: undefined });
  for (const text of ['سفارش شماره ۱۲۳ کجاست؟', 'پیگیری سفارش ١٢٣', 'Track order #123'])
    expect(statusQuestion(text)).toEqual({ number: 123 });
  for (const text of [
    '۱۲۳',
    'سفارش ۱۲۳ کجاست؟ نشانی را بگو',
    'where is my order #1 or #2',
    '09121234567',
  ])
    expect(statusQuestion(text)).toBeNull();
});

it('accepts a code alone or with the matching question and masks mixed instructions', () => {
  const secret = newToken();
  const code = 'ASK-1001-' + secret;
  expect(readInquiry(code)).toEqual({ number: 1001, secret });
  expect(readInquiry('سفارش من کجاست؟ ' + code)).toEqual({ number: 1001, secret });
  for (const text of ['پیگیری سفارش ۲ ' + code, code + ' ' + code, 'do something else ' + code])
    expect(readInquiry(text)).toEqual({ number: 0, secret: undefined });
  expect(readInquiry('ask-me')).toBeNull();
});

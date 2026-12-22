import { expect, it } from 'vitest';
import { redact } from '@/lib/audit/redact';

it('hides fields with a secret name at every depth', () => {
  const value = {
    password: 'x',
    passwordHash: 'x',
    api_key: 'x',
    list: [{ 'Access-Token': 'x', otpCode: 1, card: { cvv2: '123', PIN: 1, sessionId: 'x' } }],
    clientSecret: { nested: 'x' },
  };
  expect(redact(value)).toEqual({
    password: '[redacted]',
    passwordHash: '[redacted]',
    api_key: '[redacted]',
    list: [
      {
        'Access-Token': '[redacted]',
        otpCode: '[redacted]',
        card: { cvv2: '[redacted]', PIN: '[redacted]', sessionId: '[redacted]' },
      },
    ],
    clientSecret: '[redacted]',
  });
});

it('keeps other fields and makes plain JSON', () => {
  const value = { footprint: 1, shipping: 'x', price: 10n, at: new Date(0), none: undefined };
  const plain = { footprint: 1, shipping: 'x', price: '10', at: '1970-01-01T00:00:00.000Z' };
  expect(redact(value)).toEqual(plain);
  expect([redact(undefined), redact(null)]).toEqual([undefined, undefined]);
});

import { expect, it } from 'vitest';
import {
  authenticatorAddress,
  authenticatorCode,
  checkAuthenticatorCode,
  newAuthenticatorSecret,
} from '@/lib/credentials';
import { hotp, timeStep } from '@/lib/credentials/authenticator';

// The key of the examples in both RFCs, and the same in base32.
const KEY = Buffer.from('1234567890'.repeat(2));
const SECRET = 'GEZDGNBVGY3TQOJQ'.repeat(2);
const at = (seconds: number) => new Date(seconds * 1000);

it('calculates the examples of RFC 4226, appendix D', () => {
  expect(Array.from({ length: 10 }, (_, counter) => hotp(KEY, counter))).toEqual(
    '755224 287082 359152 969429 338314 254676 287922 162583 399871 520489'.split(' '),
  );
});

it.each([
  [59, '94287082'],
  [1111111109, '07081804'],
  [1111111111, '14050471'],
  [1234567890, '89005924'],
  [2000000000, '69279037'],
  [20000000000, '65353130'],
])('calculates the example of RFC 6238, appendix B, at %i seconds', (seconds, code) => {
  expect(hotp(KEY, timeStep(at(seconds)), 8)).toBe(code);
  // The last 6 digits of the same number, now through base32.
  expect(authenticatorCode(SECRET, at(seconds))).toBe(code.slice(2));
  expect(checkAuthenticatorCode(SECRET, code.slice(2), at(seconds))).toEqual({
    kind: 'right',
    step: Math.floor(seconds / 30),
  });
});

it('accepts one step before and after, and returns the step of the code', () => {
  const now = 1_111_111_110; // the first second of a step
  const step = now / 30;
  const check = (seconds: number) =>
    checkAuthenticatorCode(SECRET, authenticatorCode(SECRET, at(seconds)), at(now));
  expect(check(now - 31)).toEqual({ kind: 'wrong' });
  expect(check(now - 30)).toEqual({ kind: 'right', step: step - 1 });
  expect(check(now)).toEqual({ kind: 'right', step });
  expect(check(now + 59)).toEqual({ kind: 'right', step: step + 1 });
  expect(check(now + 60)).toEqual({ kind: 'wrong' });
});

it.each(['۲۸۷۰۸۲', '٢٨٧٠٨٢', '287 082', '287-082', ' \u200e۲۸۷\u200c۰۸۲\u200f\n'])(
  'reads %j',
  (typed) =>
    expect(checkAuthenticatorCode(SECRET, typed, at(59))).toEqual({ kind: 'right', step: 1 }),
);

it.each(['', '28708', '2870820', '28708a', '-287.08', '२८७०८२', '287082'.padEnd(5000)])(
  'says that %j is not a code',
  (typed) => expect(checkAuthenticatorCode(SECRET, typed, at(59))).toEqual({ kind: 'not_a_code' }),
);

it.each(['', 'GEZDGNBV', SECRET.toLowerCase(), `${SECRET.slice(1)}1`, `${SECRET}\n`])(
  'does not use the damaged secret %j',
  (secret) => expect(checkAuthenticatorCode(secret, '287082', at(59))).toEqual({ kind: 'broken' }),
);

it('makes a new secret of 160 bits every time', () => {
  const secrets = Array.from({ length: 200 }, newAuthenticatorSecret);
  expect(new Set(secrets).size).toBe(200);
  for (const secret of secrets) expect(secret).toMatch(/^[A-Z2-7]{32}$/);
  const secret = secrets[0]!;
  expect(checkAuthenticatorCode(secret, authenticatorCode(secret))).toMatchObject({
    kind: 'right',
  });
});

it('writes an address that apps can read', () => {
  const address = authenticatorAddress({
    secret: SECRET,
    issuer: 'AIFekr CRM',
    account: 'سارا: a+b&c=d',
  });
  // Some apps show a plus sign instead of a space.
  expect(address).toMatch(/^otpauth:\/\/totp\/AIFekr%20CRM:[^+ :?]+\?secret=/);
  const url = new URL(address);
  expect(decodeURIComponent(url.pathname)).toMatch(/AIFekr CRM:سارا {2}a\+b&c=d$/);
  expect(Object.fromEntries(url.searchParams)).toEqual({
    secret: SECRET,
    issuer: 'AIFekr CRM',
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
});

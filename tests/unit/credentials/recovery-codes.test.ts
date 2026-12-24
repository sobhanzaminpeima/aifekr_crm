import { beforeAll, expect, it } from 'vitest';
import { checkPassword, createRecoveryCodes, findRecoveryCode } from '@/lib/credentials';
import { RUNNING, WAITING } from '@/lib/credentials/argon2';
import { toPersianDigits } from '@/lib/text/digits';

let codes: string[];
let stored: string[];
beforeAll(async () => {
  const made = await createRecoveryCodes();
  if (made.kind !== 'created') throw new Error(made.kind);
  codes = made.codes.map(({ code }) => code);
  stored = made.codes.map((entry) => entry.stored);
}, 30_000);

it('makes ten different codes and keeps only slow, salted hashes', () => {
  expect(new Set(codes).size).toBe(10);
  expect(new Set(stored).size).toBe(10);
  for (const code of codes) expect(code).toMatch(/^\d{5}(-\d{5}){3}$/);
  for (const value of stored) expect(value).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  // One salt in a set, so that a check costs one hash.
  expect(new Set(stored.map((value) => value.split('$')[4])).size).toBe(1);
});

it('finds each code at its place, also among the ones that are left', async () => {
  for (const [index, code] of codes.entries()) {
    expect(await findRecoveryCode(code, stored)).toEqual({ kind: 'match', index });
  }
  expect(await findRecoveryCode(codes[7]!, stored.slice(5))).toEqual({ kind: 'match', index: 2 });
  expect(await findRecoveryCode(codes[0]!, stored.slice(1))).toEqual({ kind: 'no_match' });
  expect(await findRecoveryCode(codes[0]!, [])).toEqual({ kind: 'no_match' });
});

it('reads the code in the ways people type it', async () => {
  const code = codes[3]!;
  for (const typed of [
    code.replaceAll('-', ''),
    code.replaceAll('-', ' '),
    code.replaceAll('-', ' – '),
    `\u200f${toPersianDigits(code)}\n`,
  ]) {
    expect(await findRecoveryCode(typed, stored)).toEqual({ kind: 'match', index: 3 });
  }
  for (const typed of ['', code.slice(1), `${code}0`, `${code.slice(1)}x`, '0'.repeat(5000)]) {
    expect(await findRecoveryCode(typed, stored)).toEqual({ kind: 'not_a_code' });
  }
});

it('refuses damaged values and a mix of two sets', async () => {
  expect(await findRecoveryCode(codes[0]!, [...stored, 'damaged'])).toEqual({ kind: 'broken' });
  const otherSalt = stored[1]!.replace(/(p=1\$)(.)/, (_, before: string, first: string) =>
    before.concat(first === 'A' ? 'B' : 'A'),
  );
  expect(await findRecoveryCode(codes[0]!, [stored[0]!, otherSalt])).toEqual({ kind: 'broken' });
});

it('uses the same limit as passwords', async () => {
  const full = Array.from({ length: RUNNING + WAITING }, () => checkPassword('a password', null));
  expect(await findRecoveryCode(codes[0]!, stored)).toEqual({ kind: 'busy' });
  expect(await createRecoveryCodes()).toEqual({ kind: 'busy' });
  await Promise.all(full);
}, 30_000);

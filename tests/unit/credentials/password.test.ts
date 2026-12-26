import { argon2Sync } from 'node:crypto';
import { expect, it } from 'vitest';
import {
  checkPassword,
  hashPassword,
  lengthProblem,
  needsUpgrade,
  newPassword,
} from '@/lib/credentials';
import { RUNNING, WAITING } from '@/lib/credentials/argon2';
import { fakeRanges } from './fake-ranges';

const PASSWORD = 'a quiet river 47';

async function stored(password: string) {
  const result = await hashPassword(password);
  if (result.kind !== 'hashed') throw new Error(result.kind);
  return result.stored;
}

/** A stored value with other settings, made without our own code. */
function madeWith(password: string, memory: number, passes: number, parallelism = 1) {
  const nonce = Buffer.alloc(16, 7);
  const settings = { memory, passes, parallelism, tagLength: 32 };
  const tag = argon2Sync('argon2id', { message: password, nonce, ...settings });
  const text = (bytes: Buffer) => bytes.toString('base64').replaceAll('=', '');
  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${text(nonce)}$${text(tag)}`;
}

it('Node calculates the Argon2id example of RFC 9106, section 5.3', () => {
  const tag = argon2Sync('argon2id', {
    message: Buffer.alloc(32, 1),
    nonce: Buffer.alloc(16, 2),
    secret: Buffer.alloc(8, 3),
    associatedData: Buffer.alloc(12, 4),
    memory: 32,
    passes: 3,
    parallelism: 4,
    tagLength: 32,
  });
  expect(tag.toString('hex')).toBe(
    '0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659',
  );
});

it('stores the settings, a new salt every time, and never the password', async () => {
  const [one, two] = [await stored(PASSWORD), await stored(PASSWORD)];
  expect(one).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[\w+/]{22}\$[\w+/]{43}$/);
  expect(one.split('$')[4]).not.toBe(two.split('$')[4]);
  expect(one.split('$')[5]).not.toBe(two.split('$')[5]);
  expect(one).not.toContain(PASSWORD);
});

it('accepts the right password only', async () => {
  const hash = await stored(PASSWORD);
  expect(await checkPassword(PASSWORD, hash)).toEqual({ kind: 'right', needsUpgrade: false });
  for (const other of ['', 'A quiet river 47', `${PASSWORD} `, `${PASSWORD}\0`, 'x'.repeat(1e6)]) {
    expect(await checkPassword(other, hash)).toEqual({ kind: 'wrong' });
  }
});

it('asks for an upgrade when the settings were others, but only after the right password', async () => {
  const old = madeWith(PASSWORD, 7168, 5);
  expect(await checkPassword(PASSWORD, old)).toEqual({ kind: 'right', needsUpgrade: true });
  expect(await checkPassword('another password', old)).toEqual({ kind: 'wrong' });
  expect(needsUpgrade(old)).toBe(true);
  expect(needsUpgrade(madeWith(PASSWORD, 19_456, 2, 2))).toBe(true);
  expect(needsUpgrade('damaged')).toBe(true);
  expect(needsUpgrade(madeWith(PASSWORD, 19_456, 2))).toBe(false);
});

const SALT = 'BwcHBwcHBwcHBwcHBwcHBw';
const TAG = 'A'.repeat(43);
it.each([
  ['nothing', ''],
  ['other text', 'damaged'],
  ['another method', `$argon2i$v=19$m=19456,t=2,p=1$${SALT}$${TAG}`],
  ['a hash of bcrypt', `$2b$12$${'a'.repeat(53)}`],
  ['another version', `$argon2id$v=16$m=19456,t=2,p=1$${SALT}$${TAG}`],
  ['4 TiB of memory', `$argon2id$v=19$m=4294967295,t=2,p=1$${SALT}$${TAG}`],
  ['almost 1 GiB of memory', `$argon2id$v=19$m=999999,t=2,p=1$${SALT}$${TAG}`],
  ['one step above the limit', `$argon2id$v=19$m=65537,t=2,p=1$${SALT}$${TAG}`],
  ['hardly any memory', `$argon2id$v=19$m=8,t=1,p=1$${SALT}$${TAG}`],
  ['too many passes', `$argon2id$v=19$m=19456,t=99,p=1$${SALT}$${TAG}`],
  ['no pass', `$argon2id$v=19$m=19456,t=0,p=1$${SALT}$${TAG}`],
  ['too many lanes', `$argon2id$v=19$m=19456,t=2,p=9$${SALT}$${TAG}`],
  ['zeros in front', `$argon2id$v=19$m=019456,t=2,p=1$${SALT}$${TAG}`],
  ['a short salt', `$argon2id$v=19$m=19456,t=2,p=1$BwcHBwcHBwc$${TAG}`],
  ['a cut hash', `$argon2id$v=19$m=19456,t=2,p=1$${SALT}$AAAA`],
  ['unclean base64', `$argon2id$v=19$m=19456,t=2,p=1$${SALT}$${'A'.repeat(42)}B`],
  ['a line break', `$argon2id$v=19$m=19456,t=2,p=1$${SALT}$${TAG}\n`],
])('refuses a stored value with %s', async (_, value) => {
  expect(await checkPassword(PASSWORD, value)).toEqual({ kind: 'broken' });
});

it('counts characters, not bytes, and has no other rule', () => {
  expect(lengthProblem('')).toEqual({ kind: 'too_short' });
  expect(lengthProblem('a'.repeat(11))).toEqual({ kind: 'too_short' });
  expect(lengthProblem('🌊'.repeat(11))).toEqual({ kind: 'too_short' });
  // 11 letters, each with a separate mark that NFC joins to it.
  expect(lengthProblem('e\u0301'.repeat(11))).toEqual({ kind: 'too_short' });
  expect(lengthProblem('a'.repeat(12))).toBeNull();
  expect(lengthProblem('رودخانه‌ی آرام')).toBeNull();
  expect(lengthProblem('🌊'.repeat(128))).toBeNull();
  expect(lengthProblem('a'.repeat(129))).toEqual({ kind: 'too_long' });
  expect(lengthProblem('a'.repeat(5_000_000))).toEqual({ kind: 'too_long' });
});

it('does not cut a long password', async () => {
  const hash = await stored(`${'a'.repeat(127)}b`);
  expect(await checkPassword(`${'a'.repeat(127)}c`, hash)).toEqual({ kind: 'wrong' });
  expect(await checkPassword(`${'a'.repeat(127)}b`, hash)).toMatchObject({ kind: 'right' });
});

it.each([
  ['Persian digits', 'my shop opened in ۱۳۹۸', 'my shop opened in 1398'],
  ['Arabic digits', 'my shop opened in ١٣٩٨', 'my shop opened in 1398'],
  ['Arabic yeh and kaf', 'كتاب سبز علي در كوچه', 'کتاب سبز علی در کوچه'],
  ['separate marks', 'a cafe\u0301 by the sea', 'a caf\u00e9 by the sea'],
])('is the same password with %s', async (_, one, two) => {
  expect(await checkPassword(two, await stored(one))).toMatchObject({ kind: 'right' });
  expect(await checkPassword(one, await stored(two))).toMatchObject({ kind: 'right' });
});

it('does the same work when there is no account, and says busy when too many come', async () => {
  const hash = await stored(PASSWORD);
  const full = Array.from({ length: RUNNING + WAITING }, () => checkPassword(PASSWORD, hash));
  // Only something that needs a place can be refused, so these really calculate a hash.
  expect(await checkPassword(PASSWORD, null)).toEqual({ kind: 'busy' });
  expect(await checkPassword(PASSWORD, 'damaged')).toEqual({ kind: 'busy' });
  expect(await hashPassword(PASSWORD)).toEqual({ kind: 'busy' });
  expect(new Set((await Promise.all(full)).map(({ kind }) => kind))).toEqual(new Set(['right']));
  expect(await checkPassword(PASSWORD, null)).toEqual({ kind: 'wrong' });
}, 30_000);

it('puts all steps of a new password together', async () => {
  const { ranges, asked } = fakeRanges('a password that leaked');
  expect(await newPassword('short', ranges)).toEqual({ kind: 'too_short' });
  expect(await newPassword('a'.repeat(200), ranges)).toEqual({ kind: 'too_long' });
  expect(asked).toEqual([]);
  expect(await newPassword('a password that leaked', ranges)).toEqual({ kind: 'leaked' });

  for (const own of ['AIFekr-CRM-2026!', 'admin admin 1405', 'مدیر فروش ۱۴۰۵!!']) {
    expect(await newPassword(own, ranges)).toEqual({ kind: 'leaked' });
  }
  const ready = await newPassword(PASSWORD, ranges);
  if (ready.kind !== 'ready') throw new Error(ready.kind);
  expect(ready.leakCheck).toBe('full');
  expect(await checkPassword(PASSWORD, ready.stored)).toMatchObject({ kind: 'right' });
  expect(await newPassword(PASSWORD, null)).toMatchObject({ kind: 'ready', leakCheck: 'partial' });
});

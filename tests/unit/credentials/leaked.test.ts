import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { checkLeaked, lengthProblem, pwnedPasswords } from '@/lib/credentials';
import { COMMON_PASSWORDS } from '@/lib/credentials/common-passwords';
import { normalizePassword } from '@/lib/credentials/password';
import { fakeRanges } from './fake-ranges';

const LEAKED = 'a password that leaked';
const FULL = { kind: 'not_found', check: 'full' };
const PARTIAL = { kind: 'not_found', check: 'partial' };

// No test may reach the network, also not by mistake.
const network = vi.fn(() => Promise.reject(new Error('no network in tests')));
beforeEach(() => void vi.stubGlobal('fetch', network));
afterEach(() => {
  expect(network).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

it('finds a leaked password, and gives away only 5 characters of its hash', async () => {
  const { ranges, asked } = fakeRanges(LEAKED);
  expect(await checkLeaked(LEAKED, ranges)).toEqual({ kind: 'leaked' });
  expect(await checkLeaked('nobody has this one', ranges)).toEqual(FULL);
  expect(asked).toHaveLength(2);
  for (const prefix of asked) expect(prefix).toMatch(/^[0-9A-F]{5}$/);
});

it('looks up the form that is stored: Persian digits do not hide a leaked password', async () => {
  const { ranges } = fakeRanges('the year was 1398');
  expect(await checkLeaked('the year was ۱۳۹۸', ranges)).toEqual({ kind: 'leaked' });
});

it('ignores padding, which has the count 0', async () => {
  const { ranges } = fakeRanges(LEAKED);
  const zero = async (prefix: string, signal: AbortSignal) =>
    (await ranges(prefix, signal)).replaceAll(':42', ':0');
  expect(await checkLeaked(LEAKED, zero)).toEqual(FULL);
});

it('falls back to the small list and says so when the service fails', async () => {
  const down = () => Promise.reject(new Error('down'));
  for (const ranges of [down, null]) {
    expect(await checkLeaked(LEAKED, ranges)).toEqual(PARTIAL);
    expect(await checkLeaked('Password1234', ranges)).toEqual({ kind: 'leaked' });
    expect(await checkLeaked('۱۲۳۴۵۶۷۸۹۰۱۲', ranges)).toEqual({ kind: 'leaked' });
  }
});

it.each(['', '<html>blocked</html>', `${'A'.repeat(35)}:1\r\n<html>`, `${'A'.repeat(40)}:1`])(
  'does not trust the answer %j',
  async (answer) => expect(await checkLeaked(LEAKED, async () => answer)).toEqual(PARTIAL),
);

it('stops waiting after the time limit, also when the source does not listen', async () => {
  let signal: AbortSignal | undefined;
  const silent = (_: string, given: AbortSignal) => {
    signal = given;
    return new Promise<string>(() => {});
  };
  // Keeps the process alive, because the timer of a signal does not.
  const alive = setTimeout(() => {}, 5_000);
  expect(await checkLeaked(LEAKED, silent, 30)).toEqual(PARTIAL);
  clearTimeout(alive);
  expect(signal?.aborted).toBe(true);
});

it('asks the real service in the way its documentation says', async () => {
  const request = vi.fn<typeof fetch>(async () => new Response(`${'A'.repeat(35)}:3`));
  const { signal } = new AbortController();
  expect(await pwnedPasswords(request)('ABCDE', signal)).toBe(`${'A'.repeat(35)}:3`);
  expect(request).toHaveBeenCalledExactlyOnceWith('https://api.pwnedpasswords.com/range/ABCDE', {
    headers: { 'Add-Padding': 'true' },
    cache: 'no-store',
    redirect: 'error',
    signal,
  });
  const failing = pwnedPasswords(async () => new Response('', { status: 503 }));
  await expect(failing('ABCDE', signal)).rejects.toThrow('503');
  expect(await checkLeaked(LEAKED, failing)).toEqual(PARTIAL);
});

it('has a list whose entries can all be found', () => {
  expect(COMMON_PASSWORDS.size).toBeGreaterThan(80);
  for (const entry of COMMON_PASSWORDS) {
    expect(lengthProblem(entry), entry).toBeNull();
    expect(normalizePassword(entry).toLowerCase()).toBe(entry);
  }
});

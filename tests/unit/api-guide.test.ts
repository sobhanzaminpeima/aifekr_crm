import { expect, it } from 'vitest';
import { ERRORS, VERIFY } from '@/app/help/api/samples';
import { RETRIES, signature } from '@/lib/api/webhooks';
import { PER_MINUTE } from '@/lib/api/scopes';
import { messagesOf } from '@/messages';

it('the check in the guide accepts our signature and nothing else', async () => {
  const url = `data:text/javascript,${encodeURIComponent(VERIFY)}`;
  const { isFromCrm } = (await import(/* @vite-ignore */ url)) as {
    isFromCrm: (header: string | null, secret: string, body: string, now?: number) => boolean;
  };
  const at = new Date('2026-12-26T10:00:00Z');
  const body = '{"id":"1"}';
  const header = signature('whsec_x', body, at);
  expect(isFromCrm(header, 'whsec_x', body, at.getTime() + 299_000)).toBe(true);
  expect(isFromCrm(header, 'whsec_x', body, at.getTime() + 301_000)).toBe(false);
  expect(isFromCrm(header, 'whsec_y', body, at.getTime())).toBe(false);
  expect(isFromCrm(header, 'whsec_x', `${body} `, at.getTime())).toBe(false);
  expect(isFromCrm(null, 'whsec_x', body, at.getTime())).toBe(false);
});

it('the guide tells the real limits, waits and codes', () => {
  const { help } = messagesOf.en.connect;
  expect(help.ruleList.rate).toContain(`${PER_MINUTE} requests`);
  const waits = RETRIES.map((ms) =>
    ms < 3_600_000 ? `${ms / 60_000} minute${ms > 60_000 ? 's' : ''}` : `${ms / 3_600_000} hours`,
  );
  let at = 0;
  for (const wait of waits) {
    const next = help.retry.indexOf(wait, at);
    expect(next, wait).toBeGreaterThanOrEqual(at);
    at = next + 1;
  }
  expect(new Set(ERRORS.map(([, , name]) => name))).toEqual(new Set(Object.keys(help.codes)));
});

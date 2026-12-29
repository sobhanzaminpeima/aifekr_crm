import { describe, expect, it } from 'vitest';
import { unzipSync } from 'fflate';
import { readSheet } from 'read-excel-file/node';
import { textOfHtml } from '@/lib/agents/sources';
import { alertText } from '@/app/app/account/alerts/text';
import { staffAlertText } from '@/app/admin/(work)/me/alerts/text';
import { isForDevelopers, isForPilot } from '@/lib/developer';
import { createTranslate, type MessageKey } from '@/lib/i18n/translate';
import { healthOf } from '@/lib/pilot/journeys';
import { createBook } from '@/lib/pilot/sheets';
import { stateOf } from '@/lib/platform/operations/backups';
import { INCIDENTS, problemsOf, signatureOf, type Seen } from '@/lib/platform/operations/watch';
import { messagesOf } from '@/messages';
import { vi } from 'vitest';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const t = createTranslate<MessageKey>('fa', messagesOf.fa);

describe('the evidence of a restore', () => {
  const now = Date.parse('2026-12-26T12:00:00Z');
  const report = (age: number, more: object = {}) => ({
    kind: 'drill',
    ok: true,
    scope: 'live',
    createdAt: new Date(now - age),
    ...more,
  });
  it('is never good when it is missing, failed, from the future, old or about invented data', () => {
    expect(stateOf('drill', null, now)).toBe('none');
    expect(stateOf('drill', report(HOUR), now)).toBe('verified');
    expect(stateOf('drill', report(HOUR, { ok: false }), now)).toBe('failed');
    expect(stateOf('drill', report(HOUR, { scope: 'test' }), now)).toBe('test');
    expect(stateOf('drill', report(-HOUR), now)).toBe('late');
    expect(stateOf('drill', report(8 * DAY + 1), now)).toBe('late');
    expect(stateOf('backup', report(27 * HOUR), now)).toBe('late');
  });
});

describe('what a person must know', () => {
  const now = new Date('2026-12-26T12:00:00Z');
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const good = (age: number) => ({ ok: true, createdAt: ago(age), reason: null });
  const well: Seen = {
    now,
    services: { redis: 'ok', storage: 'ok' },
    jobsFailed: 0,
    eventsDead: 0,
    oldestEvent: ago(1000),
    counts: { channelFailed: 0, receiptsLate: 0, agentRuns: 0, agentFailed: 0 } as Seen['counts'],
    diskFree: 0.5,
    errors: 0,
    signInsRefused: 0,
    backup: good(HOUR),
    wal: good(60_000),
    files: good(HOUR),
    drill: good(DAY),
    watchedSince: ago(30 * DAY),
  };
  const keys = (change: Partial<Seen>) => problemsOf({ ...well, ...change }).map(({ key }) => key);

  it('is nothing when all is well, and each problem on its own', () => {
    expect(keys({})).toEqual([]);
    const cases: [Partial<Seen>, string][] = [
      [{ services: { redis: 'down', storage: 'ok' } }, 'redis_down'],
      [{ services: { redis: 'ok', storage: 'down' } }, 'storage_down'],
      [{ jobsFailed: 1 }, 'jobs_failed'],
      [{ eventsDead: 1 }, 'events_dead'],
      [{ oldestEvent: ago(16 * 60_000) }, 'events_late'],
      [{ counts: { ...well.counts, channelFailed: 5 } }, 'channel_failed'],
      [{ counts: { ...well.counts, receiptsLate: 1 } }, 'channel_late'],
      [{ counts: { ...well.counts, agentRuns: 10, agentFailed: 2 } }, 'model_failing'],
      [{ diskFree: 0.09 }, 'disk_low'],
      [{ errors: 20 }, 'errors_many'],
      [{ signInsRefused: 50 }, 'sign_in_attack'],
      [{ backup: good(27 * HOUR) }, 'backup_late'],
      [{ backup: { ok: false, createdAt: now, reason: null } }, 'backup_failed'],
      [{ backup: { ok: false, createdAt: now, reason: 'small' } }, 'backup_small'],
      [{ wal: good(31 * 60_000) }, 'wal_late'],
      [{ files: good(4 * HOUR) }, 'files_failed'],
      [{ drill: good(9 * DAY) }, 'drill_late'],
      [{ drill: { ok: false, createdAt: now, reason: null } }, 'drill_failed'],
    ];
    for (const [change, key] of cases) expect(keys(change), key).toEqual([key]);
    expect(cases.map(([, key]) => key).toSorted()).toEqual([...INCIDENTS].toSorted());
  });
  it('also when there was never a backup, once the watch has begun', () => {
    const never = { backup: null, wal: null, files: null, drill: null };
    expect(keys(never)).toEqual(['backup_late', 'wal_late', 'files_failed', 'drill_late']);
    expect(keys({ ...never, watchedSince: ago(20 * 60_000) })).toEqual([]);
  });
  it('is a copy that failed, however new its report is', () => {
    const failed = { ok: false, createdAt: now, reason: null };
    expect(keys({ files: failed })).toEqual(['files_failed']);
    expect(keys({ wal: failed })).toEqual(['wal_late']);
  });
  it('has a text for each, and a general one for a name of a newer version', () => {
    const general = staffAlertText(t, 'of_a_newer_version', {});
    for (const incident of INCIDENTS)
      expect(staffAlertText(t, 'incident', { incident }), incident).not.toBe(general);
    expect(staffAlertText(t, 'incident', { incident: 'new_one' })).toBe(general);
  });
  it('is signed with the time, so that nobody can change or repeat it', () => {
    const own = signatureOf('secret', '1000', '{}');
    expect(own).not.toBe(signatureOf('secret', '1001', '{}'));
    expect(own).not.toBe(signatureOf('secret', '1000', '{ }'));
    expect(own).not.toBe(signatureOf('other', '1000', '{}'));
  });
});

describe('the health of a business', () => {
  const numbers = {
    activeDays: 5,
    staffActive: 2,
    channels: 1,
    approvals: 0,
    waiting: 0,
    answered: 3,
    deals: 1,
  };
  it('is green without a reason, yellow with one and red with more', () => {
    expect(healthOf(numbers)).toMatchObject({ colour: 'green', reasons: [] });
    expect(healthOf({ ...numbers, waiting: 6 })).toMatchObject({
      colour: 'yellow',
      reasons: ['conversations_waiting'],
    });
    expect(healthOf({ ...numbers, waiting: 6, channels: 0 }).colour).toBe('red');
    expect(healthOf({ ...numbers, activeDays: 0 }).colour).toBe('red');
  });
});

describe('the report of a week', () => {
  it('never calls a week without an answer a success', () => {
    const data = { answered: '0', unanswered: '4', approved: '0', deals: '0' };
    const weak = alertText(t, 'weekly_weak', data);
    expect(weak).toContain('ثبت نشد');
    expect(weak).not.toBe(alertText(t, 'weekly', data));
  });
});

describe('the sheets of an export', () => {
  it('keep every text as a text', async () => {
    const rows = [
      { id: 1, text: '=HYPERLINK("x")', other: '<&>"\u0001', none: null, on: true, list: ['a'] },
    ];
    const pieces: Uint8Array[] = [];
    const made = createBook((piece) => pieces.push(piece));
    const one = made.sheet('one');
    // Page by page, and a sheet can wait while another one is written.
    const empty = made.sheet('empty');
    one.add(rows);
    one.add([{ ...rows[0]!, id: 2 }]);
    one.add([]);
    empty.add([]);
    empty.end();
    one.end();
    await made.end();
    const book = Buffer.concat(pieces);
    const files = unzipSync(book);
    const xml = new TextDecoder().decode(files['xl/worksheets/sheet1.xml']);
    expect(xml).not.toContain('<f>');
    const [head, line, second, ...more] = await readSheet(book, 'one');
    expect(second![0]).toBe(2);
    expect(more).toEqual([]);
    expect(head).toEqual(['id', 'text', 'other', 'none', 'on', 'list']);
    expect(line).toContain('=HYPERLINK("x")');
  });
});

describe('the text of a page', () => {
  it('is read in a straight line, also from a page that was made to be slow', () => {
    expect(textOfHtml('<style>a{}</style><p>one</p><script>x</script><b>two</b>')).toMatch(
      /^\s*one\s+two\s*$/,
    );
    const start = performance.now();
    for (const part of ['<script', '<', '<!--', '<style>'])
      textOfHtml(part.repeat(Math.floor(500_000 / part.length)));
    expect(performance.now() - start).toBeLessThan(1500);
  });
});

describe('the switch of the pilot', () => {
  it('opens the pages of the pilot and not the tools of developers', () => {
    try {
      vi.stubEnv('NODE_ENV', 'production');
      for (const name of ['CRM_PREVIEW', 'CRM_SHOWCASE', 'CRM_PILOT']) vi.stubEnv(name, '');
      expect([isForPilot(), isForDevelopers()]).toEqual([false, false]);
      vi.stubEnv('CRM_PILOT', 'on');
      expect([isForPilot(), isForDevelopers()]).toEqual([true, false]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

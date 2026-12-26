import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough, Readable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { differenceOf, isDrillDue, LAST_DRILL } from '@/copies/drill';
import { baseBefore } from '@/copies/base';
import { copyFiles } from '@/copies/files';
import { around, DAILY, MONTHLY, nameOf, sortOut, timeOf } from '@/copies/keep';
import type { Store } from '@/lib/files/storage';
import { checkRow, endOfRow, withGoal } from '@/copies/restore';
import { CopyError, outputOf, readParts, runProgram, writeParts } from '@/copies/streams';

const DAY = 86_400_000;

describe('which copies stay', () => {
  const now = new Date('2026-12-26T12:00:00Z');
  const daysAgo = (days: number) => nameOf(new Date(now.getTime() - days * DAY));

  it('has the time as its name', () => {
    expect(nameOf(new Date('2026-12-26T03:15:09.123Z'))).toBe('20261226T031509Z');
    expect(timeOf('20261226T031509Z')).toEqual(new Date('2026-12-26T03:15:09Z'));
  });
  it('is 35 days, and one of each of the last 12 months', () => {
    const names = Array.from({ length: 800 }, (_, days) => daysAgo(days));
    const { keep, drop, changesSince } = sortOut(names, now);
    const recent = keep.filter((name) => timeOf(name).getTime() >= now.getTime() - DAILY * DAY);
    expect(recent).toHaveLength(DAILY + 1);
    const months = new Set(keep.map((name) => name.slice(0, 6)));
    expect(months.size).toBe(MONTHLY);
    expect(keep.length + drop.length).toBe(names.length);
    expect(changesSince).toEqual(timeOf(daysAgo(DAILY)));
  });
  it('never removes the newest one, also when all are old', () => {
    const { keep, changesSince } = sortOut([daysAgo(900), daysAgo(901)], now);
    expect(keep).toContain(daysAgo(900));
    expect(changesSince).toBeNull();
  });
  it('leaves alone what is not one of our names', () => {
    expect(sortOut(['x', '../20261226T031509Z'], now)).toMatchObject({ keep: [], drop: [] });
  });
});

describe('the lists of files for one moment', () => {
  const names = ['20261224T230000Z', '20261225T230000Z', '20261226T090000Z'];
  const at = (time: string) => around(names.toReversed(), new Date(time));

  it('are the one before it and the one after it', () => {
    expect(at('2026-12-25T12:00:00Z')).toEqual(names.slice(0, 2));
    expect(at('2026-12-25T23:00:00Z')).toEqual(names.slice(1));
  });
  it('is only one at both ends, and none without a copy', () => {
    expect(at('2026-12-01T00:00:00Z')).toEqual(names.slice(0, 1));
    expect(at('2026-12-27T00:00:00Z')).toEqual(names.slice(2));
    expect(around(['x'], new Date())).toEqual([]);
  });
});

describe('which copy leads to a moment', () => {
  const vaultWith = (bases: { name: string; timeline: string }[]) => {
    const held = new Map(
      bases.map(({ name, timeline }) => [
        `base/${name}/manifest.json`,
        { name, timeline, bytes: 1, finishedAt: timeOf(name).toISOString(), parts: [PART] },
      ]),
    );
    return {
      list: async () => [...held.keys()],
      read: async (key: string) => Buffer.from(JSON.stringify(held.get(key))),
    } as unknown as Store;
  };
  const PART = { bytes: 1, sha256: 'a'.repeat(64) };
  // The second server was given up: the third began again from the first one.
  const vault = vaultWith([
    { name: '20261226T010000Z', timeline: '00000001' },
    { name: '20261226T020000Z', timeline: '00000002' },
    { name: '20261226T040000Z', timeline: '00000003' },
  ]);
  const at = async (time: string, timeline?: string) =>
    (await baseBefore(vault, new Date(time), timeline))?.name ?? null;

  it('is the newest that was finished before it', async () => {
    expect(await at('2026-12-26T03:00:00Z')).toBe('20261226T020000Z');
    expect(await at('2026-12-26T00:30:00Z')).toBeNull();
  });
  it('is never one from a life of the server that was given up', async () => {
    expect(await at('2026-12-26T03:00:00Z', '00000003')).toBeNull();
    expect(await at('2026-12-26T05:00:00Z', '00000003')).toBe('20261226T040000Z');
  });
});

describe('the weekly test', () => {
  const now = new Date('2026-12-26T12:00:00Z');
  const before = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
  type Has = { last?: { at: Date; ok: boolean }; tick?: string; base?: string };
  const vaultWith = ({ last, tick, base }: Has) => {
    const held = new Map<string, unknown>();
    if (last) held.set(LAST_DRILL, { at: last.at.toISOString(), ok: last.ok });
    const segment = '000000020000000000000005';
    if (tick) held.set('ticks/latest.json', { xid: '7', at: tick, segment, totals: {} });
    const parts = [{ bytes: 1, sha256: 'a'.repeat(64) }];
    if (base) {
      const finishedAt = timeOf(base).toISOString();
      const manifest = { name: base, timeline: '00000002', bytes: 1, finishedAt, parts };
      held.set(`base/${base}/manifest.json`, manifest);
    }
    return {
      list: async (start: string) => [...held.keys()].filter((key) => key.startsWith(start)),
      read: async (key: string) => {
        if (!held.has(key)) throw new Error('NoSuchKey');
        return Buffer.from(JSON.stringify(held.get(key)));
      },
    } as unknown as Store;
  };
  const whole = { base: '20261226T100000Z', tick: '2026-12-26T11:00:00Z' };

  it('comes every week, and after a failure the next day', async () => {
    const due = (hours: number, ok: boolean) =>
      isDrillDue(vaultWith({ ...whole, last: { at: before(hours), ok } }), before(2000), now);
    expect(await due(6 * 24, true)).toBe(false);
    expect(await due(8 * 24, true)).toBe(true);
    expect(await due(20, false)).toBe(false);
    expect(await due(25, false)).toBe(true);
    expect(await isDrillDue(vaultWith(whole), before(2000), now)).toBe(true);
  });
  it('waits for the first copy of a new server, but not for ever', async () => {
    // The mark is older than the copy, so nothing leads to it.
    const early = { base: '20261226T113000Z', tick: '2026-12-26T11:00:00Z' };
    for (const has of [{}, early, { ...early, last: { at: before(200), ok: true } }]) {
      expect(await isDrillDue(vaultWith(has), before(0.5), now)).toBe(false);
      expect(await isDrillDue(vaultWith(has), before(1.5), now)).toBe(true);
    }
  });
});

describe('the row of the changes', () => {
  const T = '00000001';
  const piece = (place: number, timeline = T) =>
    timeline +
    [Math.floor(place / 256), place % 256]
      .map((part) => part.toString(16).toUpperCase().padStart(8, '0'))
      .join('');

  it('is whole, also over the end of a block and into another life of the server', () => {
    const pieces = [piece(254), piece(255), piece(256), piece(257, '00000002')];
    expect(endOfRow(pieces, piece(254))).toBeNull();
    expect(endOfRow([], piece(254))).toBeNull();
    // What is older than the copy does not matter.
    expect(endOfRow([piece(3), ...pieces], piece(254))).toBeNull();
  });
  it('ends before a piece that is missing', () => {
    expect(endOfRow([piece(1), piece(2), piece(4)], piece(1))).toBe(2);
    expect(endOfRow([piece(4)], piece(1))).toBe(0);
  });

  /** A mark every hour, each in the piece with the number of its hour. */
  const vault = {
    list: async () => ['ticks/latest.json', 'ticks/01.json', 'ticks/02.json', 'ticks/04.json'],
    read: async (key: string) => {
      const hour = Number(key.slice(6, 8));
      const at = `2026-12-26T0${hour}:00:00Z`;
      return Buffer.from(
        JSON.stringify({ xid: `${hour}00`, at, segment: piece(hour), totals: {} }),
      );
    },
  } as unknown as Store;
  const look = (places: number[], target: Parameters<typeof checkRow>[3]) =>
    checkRow(
      vault,
      places.map((place) => piece(place)),
      piece(1),
      target,
    ).then(
      () => 'goes',
      (error: Error) => error.message,
    );

  it('is never used past a gap without a word, and the answer says until when it is whole', async () => {
    expect(await look([1, 2, 3, 4], 'latest')).toBe('goes');
    expect(await look([1, 2, 4], 'latest')).toContain('2026-12-26T02:00:00Z');
    expect(await look([1, 2, 4], { time: new Date('2026-12-26T01:59:00Z') })).toBe('goes');
    expect(await look([1, 2, 4], { time: new Date('2026-12-26T03:00:00Z') })).toContain('missing');
    expect(await look([1, 2, 4], { xid: '200' })).toBe('goes');
    expect(await look([1, 2, 4], { xid: '400' })).toContain('missing');
  });
  it('of a copy of a month is gone, and the answer says what to do', async () => {
    expect(await look([4], { time: new Date('2026-12-26T03:00:00Z') })).toContain('give its name');
  });
});

describe('the copy of the files', () => {
  // The program that seals is only in the image. Here one stands in that changes nothing.
  const path = process.env.PATH;
  let folder = '';
  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'crm-age-'));
    await writeFile(join(folder, 'age'), '#!/bin/sh\nexec cat\n', { mode: 0o755 });
    process.env.PATH = `${folder}:${path}`;
  });
  afterAll(async () => {
    process.env.PATH = path;
    await rm(folder, { recursive: true });
  });
  it('leaves out what was removed meanwhile, and says so when one cannot be read', async () => {
    const written: string[] = [];
    const problem = (name: string) => Object.assign(new Error(name), { name });
    const copies = {
      vault: {
        // As if every copy were there already, so that nothing has to be sealed.
        list: async () => [],
        write: async (key: string) => void written.push(key),
      },
      files: {
        details: async () =>
          ['gone', 'slow'].map((key) => ({ key, bytes: 1, tag: 'x', at: new Date() })),
        read: async (key: string) => {
          throw problem(key === 'gone' ? 'NoSuchKey' : 'TimeoutError');
        },
      },
      recipient: 'x',
      log: { error: () => undefined },
    } as unknown as Parameters<typeof copyFiles>[0];
    const result = await copyFiles(copies, new AbortController().signal);
    expect(result).toMatchObject({ count: 0, copied: 0, unread: 1 });
    expect(written.at(-1)).toBe(`files/lists/${result.name}.json`);
  });
});

describe('the parts of a copy', () => {
  const memory = () => {
    const held = new Map<string, Buffer>();
    return {
      held,
      write: async (key: string, body: Uint8Array) => void held.set(key, Buffer.from(body)),
      read: async (key: string) => {
        const body = held.get(key);
        if (!body) throw new Error('nothing there');
        return body;
      },
    };
  };
  const all = async (source: Readable) => {
    const pieces: Buffer[] = [];
    for await (const piece of source) pieces.push(piece as Buffer);
    return Buffer.concat(pieces).toString();
  };
  const reasonOf = async (work: Promise<unknown>) =>
    work.then(
      () => null,
      (error: unknown) => (error instanceof CopyError ? error.reason : String(error)),
    );

  it('come back as they were', async () => {
    const store = memory();
    const parts = await writeParts(
      store,
      'a',
      Readable.from([Buffer.from('one'), Buffer.from('two'), Buffer.from('3')]),
      4,
    );
    expect(parts.map(({ bytes }) => bytes)).toEqual([6, 1]);
    expect(await all(readParts(store, 'a', parts))).toBe('onetwo3');
  });
  it('stop at one that was changed, cut or is missing', async () => {
    const store = memory();
    const parts = await writeParts(
      store,
      'a',
      Readable.from([Buffer.from('one'), Buffer.from('two')]),
      3,
    );
    const second = store.held.get('a/part-00001')!;
    store.held.set('a/part-00001', Buffer.from('twO'));
    expect(await reasonOf(all(readParts(store, 'a', parts)))).toBe('checksum');
    store.held.set('a/part-00001', second.subarray(1));
    expect(await reasonOf(all(readParts(store, 'a', parts)))).toBe('checksum');
    store.held.delete('a/part-00001');
    expect(await reasonOf(all(readParts(store, 'a', parts)))).toBe('missing');
  });
  it('are never made of nothing, nor of a program that died in the middle', async () => {
    expect(await reasonOf(writeParts(memory(), 'a', Readable.from([])))).toBe('empty');
    const dying = outputOf('sh', ['-c', 'echo half; echo why >&2; exit 3'], null, {
      reason: 'database',
    });
    expect(await reasonOf(writeParts(memory(), 'a', dying))).toBe('database');
    expect(await reasonOf(runProgram('no-such-program', []))).toBe('program');
  });
  it('break when the source breaks, although the program would end well', async () => {
    const source = new PassThrough();
    const out = outputOf('cat', [], source);
    source.write('half');
    setTimeout(() => source.destroy(new CopyError('checksum')), 20);
    expect(await reasonOf(all(out))).toBe('checksum');
  });
});

describe('a restored database', () => {
  const all = (text: string) =>
    text
      .split('\n')
      .filter((line) => line && !line.startsWith('#'))
      .map((line) => line.split(' = ') as [string, string]);
  const made = (target: Parameters<typeof withGoal>[2], before = '') =>
    Object.fromEntries(all(withGoal(before, '/x/wal', target)));
  const always = {
    restore_command: `'cp "/x/wal/%f" "%p"'`,
    recovery_target_action: "'promote'",
  };

  it('goes to one moment, in a form that the server reads at its start', () => {
    expect(made('latest')).toEqual({ ...always, recovery_target_timeline: "'latest'" });
    expect(made({ xid: '1020' })).toEqual({
      ...always,
      recovery_target_timeline: "'latest'",
      recovery_target_xid: "'1020'",
    });
    expect(made({ time: new Date('2026-12-26T02:17:15Z') })).toEqual({
      ...always,
      recovery_target_timeline: "'current'",
      recovery_target_time: "'2026-12-26 02:17:15.000+00'",
      recovery_target_inclusive: "'off'",
    });
  });
  it('is only the copy, when nothing else is wanted', () => {
    expect(made('copy')).toEqual({
      ...always,
      recovery_target_timeline: "'current'",
      recovery_target: "'immediate'",
    });
  });
  it('forgets the moment of an earlier restore, and keeps every other setting', () => {
    const own = "# do not edit\nwork_mem = '8MB'";
    const first = withGoal(own, '/x/wal', { time: new Date('2026-12-01T00:00:00Z') });
    const second = withGoal(first, '/y/wal', { xid: '7' });
    expect(second).toContain(own);
    const names = all(second).map(([name]) => name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).not.toContain('recovery_target_time');
    expect(second).toContain('/y/wal');
    expect(second).not.toContain('/x/wal');
  });
  const totals = { businesses: 10, audit: 20_000, credits: 4, creditUnits: 900 };
  it('may have a few rows more than the mark, but not a different balance', () => {
    expect(differenceOf(totals, totals)).toBeNull();
    expect(differenceOf(totals, { ...totals, businesses: 12, audit: 20_015 })).toBeNull();
    expect(differenceOf(totals, { ...totals, businesses: 4 })).toBe('businesses');
    expect(differenceOf(totals, { ...totals, audit: 19_000 })).toBe('audit');
    expect(differenceOf(totals, { ...totals, creditUnits: 901 })).toBe('creditUnits');
    expect(differenceOf(totals, { ...totals, credits: 5, creditUnits: 950 })).toBeNull();
    expect(differenceOf(totals, { businesses: 10 })).toBe('audit');
  });
});

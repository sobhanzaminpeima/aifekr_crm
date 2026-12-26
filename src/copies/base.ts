import { Readable } from 'node:stream';
import { z } from 'zod';
import type { Store } from '@/lib/files/storage';
import { NAME, nameOf, sortOut, timeOf } from './keep';
import { ask, type Copies } from './settings';
import { outputOf, partSchema, seal, writeParts } from './streams';

const manifestSchema = z.object({
  name: z.string().regex(NAME),
  finishedAt: z.iso.datetime(),
  /** The life of the server. Each restore begins a new one. */
  timeline: z.string().regex(/^[0-9A-F]{8}$/),
  bytes: z.int().positive(),
  parts: z.array(partSchema).min(1),
});
export type Base = z.infer<typeof manifestSchema>;

const NEEDED = 'needed.json';
const needed = z.object({ at: z.iso.datetime() });
/**
 * Something is missing in the row of the changes, so the copies from before do not lead to now. The
 * note is with the copies, because a program that starts again has forgotten it.
 */
export const needBase = (vault: Store) =>
  vault.write(NEEDED, Buffer.from(JSON.stringify({ at: new Date().toISOString() })));
export async function isBaseNeeded(vault: Store): Promise<Date | null> {
  if (!(await vault.list(NEEDED)).includes(NEEDED)) return null;
  const note = Buffer.from(await vault.read(NEEDED)).toString();
  return new Date(needed.parse(JSON.parse(note)).at);
}

const folder = (name: string) => `base/${name}`;
export const baseParts = folder;
const manifestKey = (name: string) => `${folder(name)}/manifest.json`;

/** The finished ones, oldest first. A copy without its list was interrupted and does not count. */
export async function basesIn(vault: Store): Promise<string[]> {
  const names = (await vault.list('base/')).flatMap(
    (key) => /^base\/([^/]+)\/manifest\.json$/.exec(key)?.[1] ?? [],
  );
  return names.filter((name) => NAME.test(name)).toSorted();
}
export const readBase = async (vault: Store, name: string): Promise<Base> =>
  manifestSchema.parse(JSON.parse(Buffer.from(await vault.read(manifestKey(name))).toString()));

/**
 * The newest one that was finished at this time. A server can only go forward from a whole copy, so
 * one that ended later never reaches the moment. With `timeline` only from this life of the server:
 * one that was given up at a restore does not lead to it.
 */
export async function baseBefore(
  vault: Store,
  time: Date,
  timeline?: string,
): Promise<Base | null> {
  for (const name of (await basesIn(vault)).toReversed()) {
    if (timeOf(name) >= time) continue;
    const base = await readBase(vault, name);
    if (new Date(base.finishedAt) >= time) continue;
    if (timeline === undefined || base.timeline === timeline) return base;
  }
  return null;
}

/** A whole copy of the database server while it works. Each file in it has its own checksum. */
export async function makeBase({
  vault,
  recipient,
  pg,
}: Copies): Promise<Base & { small: boolean }> {
  const started = new Date();
  const before = (await basesIn(vault)).at(-1);
  const name = nameOf(started);
  const segment = await ask(pg, 'select pg_walfile_name(pg_current_wal_insert_lsn())');
  const timeline = segment.slice(0, 8);
  const args = ['--pgdata=-', '--format=tar', '--wal-method=fetch', '--checkpoint=fast'];
  const source = outputOf(
    'pg_basebackup',
    [...args, '--manifest-checksums=SHA256', '--no-password'],
    null,
    { env: pg, reason: 'database' },
  );
  const parts = await writeParts(vault, folder(name), seal(source, recipient));
  const bytes = parts.reduce((sum, part) => sum + part.bytes, 0);
  const base = { name, finishedAt: new Date().toISOString(), timeline, bytes, parts };
  await vault.write(manifestKey(name), Buffer.from(JSON.stringify(base)));
  const gap = await isBaseNeeded(vault);
  if (gap && gap < started) await vault.discard(NEEDED);
  const last = before ? (await readBase(vault, before)).bytes : 0;
  return { ...base, small: bytes < last / 2 };
}

const HOUR = 60 * 60 * 1000;
/** Removes what is over: old copies, changes that no copy needs, and what an interruption left. */
export async function dropOldBases({ vault }: Copies, now = new Date()): Promise<number> {
  const { drop, changesSince } = sortOut(await basesIn(vault), now);
  const finished = new Set(await basesIn(vault));
  const old = await vault.details('base/');
  const keys = old.flatMap(({ key, at }) => {
    const name = key.split('/')[1]!;
    const isLeft = !finished.has(name) && now.getTime() - at.getTime() > 48 * HOUR;
    return drop.includes(name) || isLeft ? [key] : [];
  });
  if (changesSince) {
    const until = changesSince.getTime() - HOUR;
    for (const { key, at } of await vault.details('wal/')) if (at.getTime() < until) keys.push(key);
    for (const { key, at } of await vault.details('ticks/'))
      if (at.getTime() < until) keys.push(key);
  }
  for (const key of keys) await vault.discard(key);
  return keys.length;
}

export const bufferStream = (data: Uint8Array) => Readable.from([Buffer.from(data)]);

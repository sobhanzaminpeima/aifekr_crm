import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Store } from '@/lib/files/storage';
import { baseParts, bufferStream, readBase } from './base';
import { ticksIn, type Tick } from './changes';
import { CopyError, feed, readParts, runProgram, unseal } from './streams';

export type Target =
  /** Right behind this transaction. */
  | { xid: string }
  /** The last moment before this time. */
  | { time: Date }
  /** As far as the changes go. */
  | 'latest'
  /** Only the copy itself, without changes. All that there is for the ones of each month. */
  | 'copy';

/** For the moment that is wanted, and which life of the server is meant. */
const goalOf = (target: Target): Record<string, string> => {
  // After a restore there are two lives of the server from one moment on. Without a time the newest
  // is meant. With a time it is the one of the copy: otherwise a second try with another time would
  // follow the first try and silently get less.
  if (target === 'latest') return { recovery_target_timeline: 'latest' };
  if (target === 'copy') {
    return { recovery_target_timeline: 'current', recovery_target: 'immediate' };
  }
  if ('xid' in target) {
    return { recovery_target_timeline: 'latest', recovery_target_xid: target.xid };
  }
  // The server reads its settings before it knows any name of a time zone, also not "Z".
  const time = target.time.toISOString().replace('T', ' ').replace('Z', '+00');
  return {
    recovery_target_timeline: 'current',
    recovery_target_time: time,
    recovery_target_inclusive: 'off',
  };
};

/**
 * The settings for the way to the moment. A server that was restored itself still has the ones from
 * then in its copies. Two goals at once and it would not start, so the old ones go.
 */
export function withGoal(settings: string, wal: string, target: Target): string {
  const kept = settings
    .split('\n')
    .filter((line) => !/^\s*(?:recovery_|restore_command)/.test(line));
  const ours = {
    restore_command: `cp "${wal}/%f" "%p"`,
    recovery_target_action: 'promote',
    ...goalOf(target),
  };
  const lines = Object.entries(ours).map(([name, value]) => `${name} = '${value}'`);
  return [...kept.filter((line) => line.trim() !== ''), ...lines, ''].join('\n');
}

const isOf = (piece: string, first: string) => piece.slice(0, 8) === first.slice(0, 8);
/** The place of a piece in the row, whichever life of the server it is from. */
const placeOf = (piece: string) =>
  parseInt(piece.slice(8, 16), 16) * 256 + parseInt(piece.slice(16), 16);

/** The last piece that is there before one is missing. null: none is missing from `first` on. */
export function endOfRow(pieces: readonly string[], first: string): number | null {
  const places = new Set(pieces.map(placeOf).filter((place) => place >= placeOf(first)));
  if (places.size === 0) return null;
  let last = placeOf(first) - 1;
  while (places.has(last + 1)) last += 1;
  return last === Math.max(...places) ? null : last;
}

/**
 * Where a piece is missing, PostgreSQL stops, opens the database and says nothing. So this looks
 * first. The mark of a tick tells until when everything is there.
 */
export async function checkRow(vault: Store, pieces: string[], first: string, target: Target) {
  const end = endOfRow(pieces, first);
  if (end === null) return;
  let last: Tick | undefined;
  for await (const tick of ticksIn(vault)) {
    if (placeOf(tick.segment) > end) continue;
    last = tick;
    break;
  }
  if (last && typeof target === 'object') {
    if (
      'xid' in target ? BigInt(target.xid) <= BigInt(last.xid) : target.time <= new Date(last.at)
    ) {
      return;
    }
  }
  const until = last && placeOf(last.segment) >= placeOf(first) ? last.at : null;
  throw new CopyError(
    'gap',
    until
      ? `Changes are missing after ${until}. Restore to this time, or from a newer copy.`
      : 'The changes after this copy are not kept any more. Restore the copy itself: give its name.',
  );
}

/**
 * Lays out the folder of a database server in `<folder>/data` that goes forward to the target when it
 * starts. Nothing here touches the server that works. The folder must be new.
 */
export async function layOut(
  vault: Store,
  input: { name: string; folder: string; keyFile: string; target: Target },
): Promise<{ bytes: number; pieces: number }> {
  const { name, folder, keyFile, target } = input;
  const [data, wal] = [join(folder, 'data'), join(folder, 'wal')];
  await mkdir(data, { mode: 0o700 }); // fails when something is there
  await mkdir(wal, { mode: 0o700 });
  const base = await readBase(vault, name);
  await feed(
    'tar',
    ['-x', '-f', '-', '-C', data],
    unseal(readParts(vault, baseParts(name), base.parts), keyFile),
  );
  // Compares every file with the checksum that the working server gave.
  await runProgram('pg_verifybackup', ['--no-parse-wal', '--quiet', data], { reason: 'checksum' });

  const label = await readFile(join(data, 'backup_label'), 'utf8');
  const first = /\(file ([0-9A-F]{24})\)/.exec(label)?.[1];
  if (!first) throw new CopyError('checksum', 'backup_label');
  const names = (await vault.list('wal/')).map((key) => key.slice('wal/'.length));
  const pieces = names.filter(
    (piece) =>
      piece.length === 24 && (typeof target === 'string' || 'xid' in target || isOf(piece, first)),
  );
  if (target !== 'copy') await checkRow(vault, pieces, first, target);
  const needed =
    target === 'copy' ? [] : names.filter((piece) => piece.endsWith('.history') || piece >= first);
  for (const piece of needed) {
    const box = await vault.read(`wal/${piece}`);
    const parts: Buffer[] = [];
    for await (const part of unseal(bufferStream(box), keyFile)) parts.push(part as Buffer);
    await writeFile(join(wal, piece), Buffer.concat(parts), { mode: 0o600 });
  }
  const settings = join(data, 'postgresql.auto.conf');
  await writeFile(settings, withGoal(await readFile(settings, 'utf8'), wal, target));
  await writeFile(join(data, 'recovery.signal'), '');
  return { bytes: base.bytes, pieces: needed.length };
}

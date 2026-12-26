import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import { createCodes } from '@/lib/accounts/codes';
import { createSessions } from '@/lib/accounts/session';
import { createEnvelope } from '@/lib/crypto/envelope';
import { createKeyedHash } from '@/lib/crypto/keyed-hash';
import { holderOf } from '@/lib/crypto/secrets';
import { openDatabase } from '@/lib/db';
import { masterKeysOf, type MasterKeyEnv } from '@/lib/env/master-keys';
import type { Store } from '@/lib/files/storage';
import type { SmsMessage } from '@/lib/sms';
import { baseBefore } from './base';
import { lastTick, timelineOf, type Tick } from './changes';
import { fileListsIn, openFile, openFileList } from './files';
import { layOut } from './restore';
import { ask, type Copies, type Outcome } from './settings';
import { CopyError } from './streams';

const START_MS = 30 * 60 * 1000;
/** So many files are opened in each test, chosen by chance. */
const SAMPLE = 20;
/** A number that is reserved for films, so it belongs to nobody. */
const NOBODY = '+12025550199';

/** A database server of its own, without a network: only this program reaches it, by a file. */
async function startServer(folder: string) {
  const data = join(folder, 'data');
  const rules = join(folder, 'hba.conf');
  await writeFile(rules, 'local all all trust\n');
  const settings = {
    listen_addresses: '',
    unix_socket_directories: folder,
    hba_file: rules,
    hot_standby: 'off',
    archive_mode: 'off',
    shared_buffers: '64MB',
    max_wal_senders: '0',
    ssl: 'off',
  };
  const args = Object.entries(settings).flatMap(([name, value]) => ['-c', `${name}=${value}`]);
  const child = spawn('postgres', ['-D', data, ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
  let lines = '';
  child.stderr.on('data', (text: Buffer) => (lines = (lines + text).slice(-4000)));
  const ended = new Promise<void>((resolve) => child.once('close', () => resolve()));
  const stop = async () => {
    child.kill('SIGINT');
    await Promise.race([ended, sleep(20_000)]);
    child.kill('SIGKILL');
  };
  const pg = { PGHOST: folder, PGUSER: 'postgres', PGDATABASE: 'postgres' };
  for (const end = Date.now() + START_MS; Date.now() < end; await sleep(500)) {
    if (child.exitCode !== null) {
      const isShort = lines.includes('before configured recovery target');
      throw new CopyError(isShort ? 'changes_missing' : 'does_not_start', lines);
    }
    const answer = await ask(pg, 'select pg_is_in_recovery()').catch(() => null);
    if (answer === 'f') return { pg, stop };
  }
  await stop();
  throw new CopyError('too_slow');
}

/**
 * Between the mark and its end other work may finish, some thousandths of a second. So a count may
 * differ a little. The credit must be the same when its rows are the same.
 */
export function differenceOf(expected: Tick['totals'], found: Tick['totals']): string | null {
  for (const [name, count] of Object.entries(expected)) {
    const other = found[name];
    if (other === undefined) return name;
    if (name === 'creditUnits') {
      if (expected.credits === found.credits && other !== count) return name;
    } else if (Math.abs(other - count) > Math.max(5, count / 1000)) return name;
  }
  return null;
}

const keyRows = z.array(
  z.object({
    businessId: z.uuid(),
    version: z.int(),
    wrappedKey: z.string(),
    masterKeyId: z.string(),
  }),
);
/** A copy is worth nothing when the master key that is kept elsewhere does not open its keys. */
async function openKeys(inside: Record<string, string>, keys: MasterKeyEnv) {
  const columns = `"businessId", "version", "wrappedKey", "masterKeyId"`;
  const rows = await ask(
    inside,
    `select coalesce(json_agg(k), '[]') from (select ${columns} from "DataKey" order by random() limit 200) k`,
  );
  const envelope = createEnvelope(masterKeysOf(keys));
  try {
    for (const { businessId, ...row } of keyRows.parse(JSON.parse(rows))) {
      envelope.withKey(holderOf(businessId), row, () => true);
    }
  } catch (cause) {
    throw new CopyError('master_key', 'a data key does not open', { cause });
  }
}

/** Signs in with the services of the application. The code stays here, nothing is sent. */
async function signIn(url: string, keys: MasterKeyEnv, log: Copies['log']) {
  const db = openDatabase(url);
  try {
    const sent: SmsMessage[] = [];
    const codes = createCodes({
      db,
      log,
      hash: createKeyedHash(masterKeysOf(keys)),
      sms: { send: async (message) => void sent.push(message) },
    });
    const asked = await codes.ask({ phone: NOBODY, address: '192.0.2.1', locale: 'fa' });
    if (asked.kind !== 'sent' || !sent[0]) return false;
    const result = await codes.check({ challenge: asked.challenge, code: sent[0].code });
    if (result.kind !== 'signed_in') return false;
    return (await createSessions(db).open(result.token)) !== null;
  } finally {
    await db.close();
  }
}

/** Restores the newest copy in a place of its own and looks whether it is what it must be. */
export async function drill(copies: Copies, keys: MasterKeyEnv, room: string): Promise<Outcome> {
  const { vault, keyFile, pg, log } = copies;
  const started = Date.now();
  const folder = await mkdtemp(join(room, 'drill-'));
  let server: Awaited<ReturnType<typeof startServer>> | undefined;
  try {
    if (!keyFile) throw new CopyError('no_key');
    const tick = await lastTick(vault);
    const base = tick && (await baseBefore(vault, new Date(tick.at), timelineOf(tick)));
    if (!base) throw new CopyError('no_copy');
    const { name } = base;
    const lagSeconds = Math.round((started - Date.parse(tick.at)) / 1000);
    const { bytes } = await layOut(vault, { name, folder, keyFile, target: { xid: tick.xid } });
    server = await startServer(folder);

    const inside = { ...server.pg, PGDATABASE: pg.PGDATABASE! };
    const found = JSON.parse(await ask(inside, 'select copy_totals()')) as Tick['totals'];
    const difference = differenceOf(tick.totals, found);
    if (difference) throw new CopyError('totals', difference);
    await openKeys(inside, keys);
    const url = new URL(`postgresql://crm_app@localhost/${pg.PGDATABASE}`);
    url.searchParams.set('host', folder);
    if (!(await signIn(url.href, keys, log))) throw new CopyError('sign_in');

    const list = (await fileListsIn(vault)).at(-1);
    if (!list) throw new CopyError('no_files');
    const files = await openFileList(vault, list, keyFile);
    const chosen = files.toSorted(() => Math.random() - 0.5).slice(0, SAMPLE);
    for (const file of chosen) await openFile(vault, file, keyFile);
    const seconds = Math.round((Date.now() - started) / 1000);
    return { ok: true, data: { bytes, seconds, lagSeconds, files: chosen.length } };
  } catch (error) {
    log.error({ err: error }, 'the test of the restore failed');
    return { ok: false, reason: error instanceof CopyError ? error.reason : 'unexpected' };
  } finally {
    await server?.stop();
    await rm(folder, { recursive: true, force: true });
  }
}

const lastDrill = z.object({ at: z.iso.datetime(), ok: z.boolean() });
export const LAST_DRILL = 'drills/latest.json';
/** A note that is missing or damaged must not stop the tests: then it is time for one. */
async function readLastDrill(vault: Store) {
  try {
    return lastDrill.parse(JSON.parse(Buffer.from(await vault.read(LAST_DRILL)).toString()));
  } catch {
    return null;
  }
}

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/**
 * Every week, and after a failure again the next day. The first minutes of a server, also of one that
 * has just taken over, have no whole copy with a mark behind it. That is no failure. Later it is one.
 */
export async function isDrillDue(vault: Store, serverSince?: Date, now = new Date()) {
  const last = await readLastDrill(vault);
  if (last && now.getTime() - Date.parse(last.at) < (last.ok ? 7 : 1) * DAY) return false;
  const tick = await lastTick(vault);
  if (tick && (await baseBefore(vault, new Date(tick.at), timelineOf(tick)))) return true;
  return serverSince !== undefined && now.getTime() - serverSince.getTime() > HOUR;
}

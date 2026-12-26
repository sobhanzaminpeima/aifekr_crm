/** Isolated, synthetic PostgreSQL rehearsal. Never point this at live data. */
import { spawnSync } from 'node:child_process';
import { randomUUID, createSecretKey, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync, appendFileSync, readFileSync, renameSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { seal, open } from '../src/lib/crypto/box';

const db = process.argv[2] ?? '';
const dir = 'docs/logs/drill';
const pg = 'postgres:18.7-alpine3.25';
const stamp = randomUUID();
const name = 'crm-verify-' + stamp;
const context = ['crm-drill', db, stamp];
const sql = `select json_build_array((select count(*) from "Business"),(select count(*) from "User"),(select count(*) from "Contact"),(select count(*) from "Session"),(select count(*) from "OutboxEvent"),(select coalesce(sum(units),0) from "AgentCredit"))::text`;
function docker(args: string[], input?: Buffer) {
  const result = spawnSync('docker', args, {
    input,
    maxBuffer: 256 * 1024 * 1024,
    timeout: 150000,
  });
  if (result.status !== 0) {
    console.error(result.stderr?.toString().split('\n')[0]?.slice(0, 140));
    throw Error('Docker step failed');
  }
  return result.stdout;
}
function report(ok: boolean, reason: string) {
  const now = new Date().toISOString();
  const status = JSON.stringify({ ok, reason, now, scope: 'synthetic' });
  writeFileSync(dir + '/' + stamp + '.tmp', status);
  renameSync(dir + '/' + stamp + '.tmp', dir + '/status.json');
  if (!ok) {
    appendFileSync(dir + '/alerts.ndjson', status + '\n');
    console.error('ALERT restore rehearsal', reason);
  } else console.log('Rehearsal verified', now);
}
async function run() {
  if (!/^crm_check_\d+$/.test(db) || process.env.DOCKER_HOST)
    throw Error('Expected a local synthetic database');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const source = ['compose', 'exec', '-T', 'postgres'];
  const sourceQuery = [...source, 'psql', '-XAtq', '-U', 'postgres', '-d', db, '-c', sql];
  const before = docker(sourceQuery).toString().trim();
  const plain = docker([...source, 'pg_dump', '-U', 'postgres', '--format=custom', '-d', db]);
  const key = createSecretKey(randomBytes(32));
  const path = dir + '/' + stamp + '.enc';
  writeFileSync(path, seal(key, context, plain), { mode: 0o600, flag: 'wx' });
  plain.fill(0);
  const box = readFileSync(path, 'utf8');
  const broken = Buffer.from(box, 'base64url');
  broken[Math.floor(broken.length / 2)]! ^= 1;
  let detected = false;
  try {
    open(key, context, broken.toString('base64url'));
  } catch {
    detected = true;
    report(false, 'simulated_corruption');
  }
  if (!detected) throw Error('Corruption missed');
  const dump = open(key, context, box);
  if (dump.length < 1024 || dump.subarray(0, 5).toString() !== 'PGDMP')
    throw Error('Unexpected archive');
  docker([
    'run',
    '-d',
    '--network',
    'none',
    '--name',
    name,
    '--tmpfs',
    '/var/lib/postgresql:rw,size=512m',
    '-e',
    'POSTGRES_HOST_AUTH_METHOD=trust',
    pg,
  ]);
  try {
    const exec = ['exec', '-i', name];
    for (let i = 0; i < 90; i++) {
      await delay(500);
      if (
        spawnSync('docker', [...exec, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']).status ===
        0
      )
        break;
    }
    const query = (q: string) =>
      docker([...exec, 'psql', '-XAtq', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', q])
        .toString()
        .trim();
    query(
      'create role crm_owner;create role crm_app;create role crm_platform;create role crm_definer bypassrls;',
    );
    docker(
      [
        ...exec,
        'pg_restore',
        '-U',
        'postgres',
        '--exit-on-error',
        '--single-transaction',
        '-d',
        'postgres',
      ],
      dump,
    );
    const restored = query(sql);
    if (before !== restored || before !== docker(sourceQuery).toString().trim())
      throw Error('Totals differ or source changed');
    const signed = query(
      `begin;set local role crm_app; select count(*) from sign_in_user('+12025550199');rollback;`,
    );
    if (signed !== '1' || query(sql) !== before) throw Error('Sign-in database function failed');
    console.log('Verified counts and credit balance', restored);
    report(true, 'isolated_restore');
  } finally {
    docker(['rm', '-f', '-v', name]);
  }
}
run().catch(() => {
  mkdirSync(dir, { recursive: true });
  report(false, 'verification_failed');
  process.exitCode = 1;
});

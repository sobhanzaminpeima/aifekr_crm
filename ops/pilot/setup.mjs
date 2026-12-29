// Makes the settings of a new server: node ops/pilot/setup.mjs <new folder> <address of the site>
// Every password is random and only in that folder, which must not be inside the repository.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const [folder, site, version = '07'] = process.argv.slice(2);
if (!folder || !site) throw new Error('Usage: setup.mjs <new folder> <https://address> [version]');
const url = new URL(site);
if (url.protocol !== 'https:' || url.origin !== site) throw new Error('Only https://name[:port].');
const home = resolve(folder);
const repository = resolve(import.meta.dirname, '../..');
if (!relative(repository, home).startsWith('..')) throw new Error('Not inside the repository.');
if (existsSync(home)) throw new Error('This folder exists. Its keys may be in use.');

const key = spawnSync('docker', ['run', '--rm', `crm-copies:${version}`, 'age-keygen']);
const secretKey = key.stdout?.toString() ?? '';
const recipient = /public key: (age1\S+)/.exec(secretKey)?.[1];
if (key.status !== 0 || !recipient) throw new Error('Build the images first: docs/RUNBOOK.md.');

const secret = (bytes = 24) => randomBytes(bytes).toString('hex');
const isLocal = url.hostname === 'localhost';
const month = new Date().toISOString().slice(0, 7);
const lines = {
  // release.mjs keeps it right. Every other command of docker compose needs it too.
  CRM_VERSION: version,
  CRM_APP_URL: site,
  CRM_HTTPS_PORT: url.port || '443',
  CRM_HTTPS_LISTEN: `${isLocal ? '127.0.0.1:' : ''}${url.port || '443'}`,
  CRM_HTTP_LISTEN: isLocal ? '127.0.0.1:8480' : '80',
  CRM_ADMIN_ADDRESSES: isLocal ? 'any' : '',
  CRM_MASTER_KEY: `m${month}:${randomBytes(32).toString('base64')}`,
  CRM_POSTGRES_PASSWORD: secret(),
  CRM_OWNER_PASSWORD: secret(),
  CRM_APP_PASSWORD: secret(),
  CRM_PLATFORM_PASSWORD: secret(),
  CRM_PARTNER_PASSWORD: secret(),
  CRM_BACKUP_PASSWORD: secret(),
  CRM_REDIS_PASSWORD: secret(),
  CRM_S3_REGION: 'eu-central-1',
  CRM_S3_ACCESS_KEY: `crm${secret(6)}`,
  CRM_S3_SECRET_KEY: secret(),
  CRM_COPIES_S3_ENDPOINT: isLocal ? 'http://vault:7070' : '',
  CRM_COPIES_S3_REGION: isLocal ? 'eu-central-1' : '',
  CRM_COPIES_S3_BUCKET: isLocal ? 'aifekr-crm-copies' : '',
  CRM_COPIES_S3_ACCESS_KEY: isLocal ? `copies${secret(6)}` : '',
  CRM_COPIES_S3_SECRET_KEY: isLocal ? secret() : '',
  CRM_COPIES_RECIPIENT: recipient,
  CRM_COPIES_KEY_PATH: join(home, 'copies.age'),
  CRM_COPIES_SCOPE: 'test',
  // Less on a small computer: this much of the disk is always taken.
  ...(isLocal && { CRM_PG_KEEP: '256MB' }),
  CRM_ALERT_URL: isLocal ? 'http://127.0.0.1:9099/alerts' : '',
  CRM_ALERT_SECRET: secret(),
};
mkdirSync(home, { recursive: true, mode: 0o700 });
const text = Object.entries(lines).map(([name, value]) => `${name}=${value}\n`);
writeFileSync(join(home, 'settings.env'), text.join(''), { mode: 0o600, flag: 'wx' });
writeFileSync(lines.CRM_COPIES_KEY_PATH, secretKey, { mode: 0o600, flag: 'wx' });
// The container reads it as the user 1000, which has no other way to it.
chmodSync(lines.CRM_COPIES_KEY_PATH, 0o444);
const empty = Object.entries(lines).flatMap(([name, value]) => (value === '' ? [name] : []));
console.log(`Ready: ${join(home, 'settings.env')}`);
if (empty.length > 0) console.log(`Fill in before the start: ${empty.join(', ')}`);

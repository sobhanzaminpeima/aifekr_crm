// Safe push: sends `develop` to the CRM repository after checking that no secret or private file is in it.
// Usage: node tools/push.mjs
import { spawnSync } from 'node:child_process';
const REPO = 'sobhanzaminpeima/aifekr_crm';
const URL = `https://github.com/${REPO}.git`;
const stop = (m) => { console.error(`NOT PUSHED: ${m}`); process.exit(1); };
const git = (...a) => spawnSync('git', a, { encoding: 'utf8' });

if (git('rev-parse', '--abbrev-ref', 'HEAD').stdout.trim() !== 'develop') stop('the current branch is not develop.');
if (git('status', '--porcelain').stdout.trim()) stop('there is uncommitted work.');
const origin = git('remote', 'get-url', '--push', 'origin').stdout.trim();
if (!origin) stop(`origin is not set. Run: git remote add origin ${URL}`);
const m = origin.match(/github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?\/?$/i);
if (!m || m[1].toLowerCase() !== REPO) stop('origin is not the CRM repository.');

// The owner knows the repository is public and has accepted it (22 December 2026).
// Because anyone can read it, no secret, database or customer file may ever be sent.
const base = git('rev-parse', '--verify', '--quiet', 'refs/remotes/origin/develop').stdout.trim();
const range = base ? [`${base}..HEAD`] : ['HEAD'];
const list = spawnSync('git', ['log', '--format=', '--name-only', '--diff-filter=AMR', ...range], { encoding: 'utf8', maxBuffer: 1 << 28 });
const log = spawnSync('git', ['log', '-p', '--format=', '--no-color', '--unified=0', ...range], { encoding: 'utf8', maxBuffer: 1 << 30 });
if (list.status !== 0 || log.status !== 0) stop('could not read the commits to check them.');
const files = [...new Set(list.stdout.split('\n').filter(Boolean))];
const banned = files.filter((f) => (/(^|\/)\.env(\.|$)/.test(f) && !/example/i.test(f)) ||
  /\.(db|sqlite3?|dump|bak|pem|p12|pfx|key)$/i.test(f) || /(^|\/)(uploads|backups?)\//i.test(f));
if (banned.length) stop(`private files are in the commits: ${banned.join(', ')}`);
const PATTERNS = [
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/],
  ['AI provider key', /\bsk-[A-Za-z0-9_-]{24,}/],
  ['AWS key', /\bAKIA[0-9A-Z]{16}\b/],
  ['Google key', /\bAIza[0-9A-Za-z_-]{35}/],
  ['Telegram bot token', /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/],
  ['database address with password', /\b(postgres(ql)?|mysql|redis):\/\/[^:\s'"]*:(?!postgres@|password@|example@|test@|\$)[^@\s'"]{6,}@(?!localhost|127\.0\.0\.1|db[:/]|redis[:/])/],
  ['merchant id', /merchant[\w-]*["']?\s*[:=]\s*["']?(?!0{8}|1{8}|x{8})[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i],
];
let file = ''; const found = new Set();
for (const line of log.stdout.split('\n')) {
  if (line.startsWith('+++ ')) file = line.slice(6);
  else if (line.startsWith('+')) for (const [name, re] of PATTERNS) if (re.test(line)) found.add(`${name} in ${file}`);
}
if (found.size) stop(`possible secrets: ${[...found].join('; ')}. Remove them from the commits, and replace any real key.`);

const r = spawnSync('git', ['push', '-u', 'origin', 'develop'], { stdio: 'inherit' });
if (r.status !== 0) stop('git push failed. Read the message above. Never use --force.');
console.log('PUSHED develop to GitHub.');

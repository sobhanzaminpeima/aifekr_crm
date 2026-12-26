// Load on a rehearsal, from outside through HTTPS, like browsers:
//   node ops/load/run.mjs <folder of the settings> <people.json> [stage ...]
// A stage is `<sign-ins per minute>x<active people>x<seconds>`. Default: the target for 60 seconds.
// Requests start by the clock and not after the answer before, so a slow server cannot hide itself.
// The model of an active person: opens a page every 30 seconds, and every fifth person has the inbox
// open, which asks for news every 4 seconds.
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { join, resolve } from 'node:path';

const [home, peopleFile, ...wanted] = process.argv.slice(2);
if (!home || !peopleFile)
  throw new Error('Usage: run.mjs <folder> <people.json> [500x1000x60 ...]');
const settings = readFileSync(join(resolve(home), 'settings.env'), 'utf8');
const site = /^CRM_APP_URL=(.+)$/m.exec(settings)[1];
if (new URL(site).hostname !== 'localhost')
  throw new Error('Only for a rehearsal on this computer.');
const project = 'aifekr-pilot';
const version = readFileSync(join(resolve(home), 'version'), 'utf8').trim();
const people = JSON.parse(readFileSync(peopleFile, 'utf8'));
const signedIn = people.filter(({ cookie }) => cookie);
const others = people.filter(({ cookie }) => !cookie);

const manifest = spawnSync('docker', [
  ...['run', '--rm', `crm-app:${version}`, 'cat', '.next/server/server-reference-manifest.json'],
]);
const actions = Object.entries(JSON.parse(manifest.stdout.toString()).node);
const action = (name) =>
  actions.find(
    ([, one]) => one.exportedName === name && one.filename === 'src/app/signin/actions.ts',
  )[0];
const [ASK, ENTER] = [action('askForCode'), action('enterCode')];

// The codes of the sign-ins stand in the logs of the two websites. The numbers are masked there.
const codes = new Map();
const readers = new Map();
/** Again after a website has fallen: its log ends with it, and goes on when it is back. */
function follow(name, since) {
  const reader = spawn('docker', ['logs', '-f', '--since', since, `${project}-${name}-1`]);
  readers.set(name, reader);
  let rest = '';
  reader.stdout.on('data', (piece) => {
    const lines = (rest + piece).split('\n');
    rest = lines.pop();
    for (const line of lines) {
      if (!line.includes('signInCode')) continue;
      const { to, signInCode } = JSON.parse(line);
      codes.set(to, signInCode);
    }
  });
  reader.once('close', () => {
    if (readers.has(name)) setTimeout(follow, 200, name, '2s');
  });
}
for (const name of ['web1', 'web2']) follow(name, '1s');
const masked = (phone) => `0${phone.slice(3, 6)}•••••${phone.slice(-2)}`;

let result;
async function ask(kind, path, { cookie, address, ...more } = {}) {
  const started = performance.now();
  let problem = null;
  let answer = null;
  let text = '';
  try {
    answer = await fetch(site + path, {
      redirect: 'manual',
      signal: AbortSignal.timeout(20_000),
      ...more,
      headers: {
        ...(cookie && { cookie }),
        'x-forwarded-for': address,
        'accept-language': 'fa',
        ...more.headers,
      },
    });
    text = await answer.text();
    if (answer.status !== 200) problem = `${answer.status}`;
    // Both steps of the sign-in lead on to the next page, which comes with the same answer.
    else if (more.method && !answer.headers.has('x-action-redirect')) problem = 'refused';
    else if (!more.method && /http-equiv="refresh"|NEXT_HTTP_ERROR|data-dgst/.test(text))
      problem = 'inside the page';
  } catch (error) {
    problem = error.cause?.code ?? error.name;
  }
  const ms = performance.now() - started;
  (result.times[kind] ??= []).push(ms);
  if (problem) {
    const name = `${kind}: ${problem}`;
    result.errors[name] = (result.errors[name] ?? 0) + 1;
    return null;
  }
  return answer;
}
const jarOf = (answer) =>
  answer.headers
    .getSetCookie()
    .map((one) => one.split(';')[0])
    .filter((one) => !one.endsWith('='))
    .join('; ');
function form(fields) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.append(`_1_${name}`, value);
  body.append('0', JSON.stringify(['', '$K1']));
  return body;
}
const call = (id, fields) => ({
  method: 'POST',
  body: form(fields),
  headers: { 'next-action': id, accept: 'text/x-component', origin: site },
});

async function signIn({ phone }, index) {
  const address = `10.${(index >> 14) & 255}.${(index >> 6) & 255}.${(index & 63) + 1}`;
  codes.delete(masked(phone));
  if (!(await ask('sign-in page', '/signin', { address }))) return;
  const sent = await ask('ask for code', '/signin', { address, ...call(ASK, { phone }) });
  if (!sent) return;
  const cookie = jarOf(sent);
  let code;
  for (let i = 0; i < 100 && !code; i += 1) {
    code = codes.get(masked(phone));
    if (!code) await sleep(50);
  }
  if (!code) {
    result.errors['no code in the log'] = (result.errors['no code in the log'] ?? 0) + 1;
    return;
  }
  const entered = await ask('enter code', '/signin/code', {
    address,
    cookie,
    ...call(ENTER, { code }),
  });
  const session = entered && jarOf(entered);
  if (!session?.includes('__Host-crm-session=')) return;
  if (await ask('first page', '/app', { address, cookie: session })) result.signIns += 1;
}

const PAGES = ['/app', '/app/customers', '/app/tasks', '/app/inbox', '/app/customers?q=17'];
let turn = 0;
function visit({ cookie }, isInbox) {
  const path = isInbox ? '/app/inbox/news' : PAGES[turn++ % PAGES.length];
  return ask(isInbox ? 'inbox news' : 'page', path, { cookie, address: '10.200.0.1' });
}

/** Starts `count` pieces of work spread evenly over the time. */
async function spread(count, seconds, work) {
  const started = Date.now();
  const running = [];
  for (let i = 0; i < count; i += 1) {
    const wait = started + (i * seconds * 1000) / count - Date.now();
    if (wait > 1) await sleep(wait);
    running.push(work(i));
  }
  await Promise.all(running);
}
const at = (sorted, share) => Math.round(sorted[Math.floor((sorted.length - 1) * share)] ?? 0);

// Another start each time: one number gets one code a minute.
let used = Math.floor(Math.random() * others.length);
async function stage(text) {
  const [perMinute, active, seconds] = text.split('x').map(Number);
  result = { times: {}, errors: {}, signIns: 0 };
  const signIns = Math.round((perMinute * seconds) / 60);
  const inbox = Math.round(active / 5);
  const began = Date.now();
  let usage = '';
  setTimeout(
    () => {
      const reader = spawn('docker', [
        'stats',
        '--no-stream',
        '--format',
        '{{.Name}} {{.CPUPerc}} {{.MemUsage}}',
      ]);
      reader.stdout.on('data', (piece) => (usage += piece));
    },
    (seconds * 1000) / 2,
  );
  await Promise.all([
    spread(signIns, seconds, () => signIn(others[used++ % others.length], used)),
    spread(Math.round(((active - inbox) * seconds) / 30), seconds, (i) =>
      visit(signedIn[(inbox + i) % signedIn.length], false),
    ),
    spread(Math.round((inbox * seconds) / 4), seconds, (i) =>
      visit(signedIn[(i % Math.max(1, inbox)) % signedIn.length], true),
    ),
  ]);
  const all = Object.values(result.times)
    .flat()
    .toSorted((a, b) => a - b);
  const failed = Object.values(result.errors).reduce((sum, count) => sum + count, 0);
  const summary = {
    stage: text,
    seconds: Math.round((Date.now() - began) / 1000),
    signIns: `${result.signIns} of ${signIns}`,
    requests: all.length,
    perSecond: Math.round(all.length / ((Date.now() - began) / 1000)),
    errorPercent: Math.round((failed / all.length) * 100_000) / 1000,
    p50: at(all, 0.5),
    p95: at(all, 0.95),
    p99: at(all, 0.99),
    each: Object.fromEntries(
      Object.entries(result.times).map(([kind, times]) => {
        const sorted = times.toSorted((a, b) => a - b);
        return [kind, `${sorted.length} p95 ${at(sorted, 0.95)}`];
      }),
    ),
    errors: result.errors,
    usage: usage
      .trim()
      .split('\n')
      .filter((line) => line.startsWith(project)),
  };
  summary.passed = summary.errorPercent < 0.1 && summary.p95 < 1000 && result.signIns === signIns;
  return summary;
}

await sleep(1500);
const report = {
  hardware: `${cpus()[0].model}, containers with 2 processors and 3 GB`,
  stages: [],
};
for (const text of wanted.length > 0 ? wanted : ['500x1000x60']) {
  const summary = await stage(text);
  report.stages.push(summary);
  console.log(JSON.stringify(summary, null, 1));
  await sleep(2000);
}
const last = [...readers.values()];
readers.clear();
for (const reader of last) reader.kill();
writeFileSync(join(resolve(home), `load-${Date.now()}.json`), JSON.stringify(report, null, 1));
process.exit(0);

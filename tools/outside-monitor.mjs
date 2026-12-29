// Looks at the site from outside, because a server that is down cannot say so itself. It needs only
// Node, no settings of the CRM and no access to the server. Run it on another computer, for example
// every minute from cron:
//   CRM_WATCH_URL=https://crm.aifekr.com CRM_ALERT_URL=https://... CRM_ALERT_SECRET=... \
//     node outside-monitor.mjs
// It tells about a problem when it begins and when it ends, signed like the alerts of the server. It
// remembers the state in CRM_WATCH_FILE (default: outside-monitor.json in this folder).
import { createHmac } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { connect } from 'node:tls';

const { CRM_WATCH_URL: site, CRM_ALERT_URL: route, CRM_ALERT_SECRET: secret } = process.env;
const file = process.env.CRM_WATCH_FILE ?? 'outside-monitor.json';
if (!site || !route || (secret?.length ?? 0) < 32) {
  console.error('CRM_WATCH_URL, CRM_ALERT_URL and CRM_ALERT_SECRET (32 characters) are needed.');
  process.exit(2);
}
const url = new URL(site);
const TIMEOUT = 10_000;
const CERTIFICATE_DAYS = 14;
/** One slow answer is no alarm: a problem counts when two looks in a row see it. */
const LOOKS = 2;

async function pageWorks(path, contains) {
  try {
    const answer = await fetch(url.origin + path, {
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT),
    });
    return answer.status === 200 && (await answer.text()).includes(contains);
  } catch {
    return false;
  }
}
const daysOfCertificate = () =>
  new Promise((resolve) => {
    if (url.protocol !== 'https:') return resolve(Infinity);
    const socket = connect(
      { host: url.hostname, port: Number(url.port || 443), servername: url.hostname },
      () => {
        const days = (Date.parse(socket.getPeerCertificate().valid_to) - Date.now()) / 86_400_000;
        socket.end();
        resolve(days);
      },
    );
    socket.setTimeout(TIMEOUT, () => socket.destroy(new Error('slow')));
    // Not reachable or not valid: the pages say that.
    socket.once('error', () => resolve(Infinity));
  });

const [isUp, showsPage, days] = await Promise.all([
  pageWorks('/api/health/ready', '"ok"'),
  pageWorks('/signin', '<form'),
  daysOfCertificate(),
]);
const seen = {
  site_down: !isUp,
  page_down: !showsPage,
  certificate_ends: days < CERTIFICATE_DAYS,
};

let state = {};
try {
  state = JSON.parse(readFileSync(file, 'utf8'));
} catch {
  // The first look, or a damaged file: begins from nothing.
}

async function tell(message) {
  const body = JSON.stringify({ from: 'outside-monitor', site: url.origin, ...message });
  const time = new Date().toISOString();
  const signature = createHmac('sha256', secret).update(`${time}.${body}`).digest('hex');
  try {
    const answer = await fetch(route, {
      method: 'POST',
      redirect: 'error',
      body,
      headers: {
        'Content-Type': 'application/json',
        'X-CRM-Time': time,
        'X-CRM-Signature': signature,
      },
      signal: AbortSignal.timeout(TIMEOUT),
    });
    return answer.ok;
  } catch {
    return false;
  }
}

let failed = false;
for (const [incident, isBad] of Object.entries(seen)) {
  const before = state[incident] ?? { looks: 0, openedAt: null };
  const looks = isBad ? before.looks + 1 : 0;
  let { openedAt } = before;
  // The state changes only after the message has arrived, so it is tried again the next time.
  if (isBad && !openedAt && looks >= LOOKS) {
    const now = new Date().toISOString();
    if (await tell({ incident, openedAt: now, resolvedAt: null })) openedAt = now;
    else failed = true;
  } else if (!isBad && openedAt) {
    if (await tell({ incident, openedAt, resolvedAt: new Date().toISOString() })) openedAt = null;
    else failed = true;
  }
  state[incident] = { looks, openedAt };
}
writeFileSync(`${file}.new`, JSON.stringify(state));
renameSync(`${file}.new`, file);
const bad = Object.keys(seen).filter((incident) => seen[incident]);
console.log(`${new Date().toISOString()} ${bad.length > 0 ? bad.join(', ') : 'all is well'}`);
if (failed) console.error('The alert did not arrive.');
process.exitCode = failed || bad.length > 0 ? 1 : 0;

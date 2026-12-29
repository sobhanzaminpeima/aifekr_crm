import { lookup } from 'node:dns/promises';
import { get } from 'node:https';
import { BlockList, isIPv4, isIP } from 'node:net';
import { AppError } from '@/lib/errors';
import { cleanText } from '@/lib/text/normalize';

const reserved = new BlockList();
for (const cidr of [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.88.99.0/24',
  '192.168.0.0/16',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/3',
]) {
  const [address, bits] = cidr.split('/');
  reserved.addSubnet(address!, Number(bits));
}
const invalid = () => new AppError('agent.source');
export function publicPage(raw: string) {
  const url = URL.parse(raw);
  if (
    !url ||
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !url.hostname.includes('.') ||
    isIP(url.hostname) ||
    url.hostname.includes(':') ||
    raw.length > 500
  )
    throw invalid();
  return url;
}
export function pinned(addresses: string[]) {
  if (!addresses.length || !addresses.every((ip) => isIPv4(ip) && !reserved.check(ip)))
    throw invalid();
  return addresses[0]!;
}
/** The text between the tags, in one pass. A page of somebody else cannot make this slow. */
export function textOfHtml(raw: string): string {
  const lower = raw.toLowerCase();
  let text = '';
  let at = 0;
  while (at < raw.length) {
    const start = raw.indexOf('<', at);
    if (start < 0) return text + raw.slice(at);
    text += raw.slice(at, start) + ' ';
    const end = raw.indexOf('>', start);
    if (end < 0) return text;
    at = end + 1;
    const name = /^<(script|style|template|noscript)\b/.exec(lower.slice(start, start + 12))?.[1];
    if (!name) continue;
    const close = lower.indexOf('</' + name, at);
    const last = close < 0 ? -1 : raw.indexOf('>', close);
    if (last < 0) return text;
    at = last + 1;
  }
  return text;
}
export async function fetchPage(raw: string) {
  const url = publicPage(raw);
  const selected = pinned(
    (await lookup(url.hostname, { all: true, family: 4 })).map((row) => row.address),
  );
  return new Promise<string>((resolve, reject) => {
    const request = get(
      url,
      {
        agent: false,
        family: 4,
        lookup: (_name, _options, done) => done(null, selected, 4),
        signal: AbortSignal.timeout(4000),
        headers: { accept: 'text/plain,text/html' },
      },
      (response) => {
        const type = response.headers['content-type']?.split(';')[0];
        if (response.statusCode !== 200 || !type || !['text/plain', 'text/html'].includes(type)) {
          response.destroy();
          reject(invalid());
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        response.on('data', (data: Buffer) => {
          total += data.length;
          if (total > 64000) {
            response.destroy();
            reject(invalid());
          } else chunks.push(data);
        });
        response.on('error', () => reject(invalid()));
        response.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          const body = cleanText(type === 'text/html' ? textOfHtml(raw) : raw);
          if (!body || body.length > 20000) reject(invalid());
          else resolve(body);
        });
      },
    );
    request.on('error', () => reject(invalid()));
  });
}
export async function textUpload(file: File) {
  if (!file.size || file.size > 64000 || !/[.](txt|md)$/i.test(file.name)) throw invalid();
  const body = new TextDecoder('utf8', { fatal: true }).decode(await file.arrayBuffer());
  if (body.includes('\0') || body.length > 20000) throw invalid();
  return cleanText(body);
}

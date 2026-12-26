import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';

const SECRET = 'a-secret-of-the-test-with-32-letters';
let site: Server;
let route: Server;
let isUp = true;
let takesAlerts = true;
const alerts: { incident: string; resolvedAt: string | null; isOurs: boolean }[] = [];

const listen = (server: Server) =>
  new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const addressOf = (server: Server) => `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

beforeAll(async () => {
  site = createServer((request, response) => {
    response.writeHead(isUp ? 200 : 503);
    response.end(
      request.url === '/signin' ? '<form></form>' : `{"status":"${isUp ? 'ok' : 'down'}"}`,
    );
  });
  route = createServer((request, response) => {
    let body = '';
    request.on('data', (piece: Buffer) => (body += piece.toString()));
    request.on('end', () => {
      const time = String(request.headers['x-crm-time']);
      const own = createHmac('sha256', SECRET).update(`${time}.${body}`).digest('hex');
      if (takesAlerts) {
        const { incident, resolvedAt } = JSON.parse(body) as (typeof alerts)[number];
        alerts.push({ incident, resolvedAt, isOurs: own === request.headers['x-crm-signature'] });
      }
      response.writeHead(takesAlerts ? 204 : 500).end();
    });
  });
  await Promise.all([listen(site), listen(route)]);
});
afterAll(() => {
  site.close();
  route.close();
});

const file = join(mkdtempSync(join(tmpdir(), 'crm-monitor-')), 'state.json');
const look = () =>
  new Promise<number | null>((resolve) => {
    const env = {
      ...process.env,
      CRM_WATCH_URL: addressOf(site),
      CRM_ALERT_URL: addressOf(route),
      CRM_ALERT_SECRET: SECRET,
      CRM_WATCH_FILE: file,
    };
    spawn(process.execPath, ['tools/outside-monitor.mjs'], { env, stdio: 'ignore' }).once(
      'close',
      resolve,
    );
  });

it('tells once when the site stops and once when it is back, and tries again what did not arrive', async () => {
  expect(await look()).toBe(0);
  isUp = false;
  expect(await look()).toBe(1);
  expect(alerts).toEqual([]); // one bad look is no alarm
  takesAlerts = false;
  await look();
  takesAlerts = true;
  await look();
  await look();
  const opened = { resolvedAt: null, isOurs: true };
  expect(alerts).toEqual([
    { incident: 'site_down', ...opened },
    { incident: 'page_down', ...opened },
  ]);
  isUp = true;
  expect(await look()).toBe(0);
  await look();
  expect(alerts.slice(2)).toMatchObject([
    { incident: 'site_down', resolvedAt: expect.any(String) },
    { incident: 'page_down', resolvedAt: expect.any(String) },
  ]);
  expect(alerts).toHaveLength(4);
});

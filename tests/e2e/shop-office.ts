import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { hashToken, newToken } from '../../src/lib/accounts/token';
import { connectChannel } from '../../src/lib/channels/receipts';
import { switchShop } from '../../src/lib/shop/setting';
import { connect, testDatabase, urls } from '../support/database';
import { newShop, type Shop } from '../support/shop';
import { choose, expectAccessible, expectNoSideScroll } from './support';

/** A server of the build for one file of tests, at an address where secure cookies work. */
export function ownServer(port: number, options: Record<string, string> = {}): string {
  const address = 'http://localhost:' + port;
  test.use({ baseURL: address });
  let server: ChildProcess;
  test.beforeAll(async () => {
    server = spawn(
      process.execPath,
      ['tools/local.mjs', 'tools/next.mjs', 'start', '-H', 'localhost', '-p', String(port)],
      {
        env: {
          ...process.env,
          ...options,
          CRM_APP_URL: address,
          CRM_SHOWCASE: 'on',
          CRM_DATABASE_URL: urls.app,
        },
        stdio: ['ignore', 'ignore', 'inherit'],
      },
    );
    const live = () =>
      fetch(address + '/api/health/live').then(
        (r) => r.status,
        () => 0,
      );
    await expect.poll(live, { timeout: 60_000 }).toBe(200);
  });
  test.afterAll(() => {
    if (process.platform === 'win32')
      spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
    else server.kill();
  });
  return address;
}

/** A shop with a customer and an open bot, and its owner signed in. */
export async function prepareShop(
  address: string,
  area: string,
  page: Page,
  context: BrowserContext,
  width: number,
  theme: string,
  arrange?: (shop: Shop) => Promise<void>,
) {
  const owner = await connect('owner');
  const db = testDatabase(4);
  const token = newToken();
  try {
    const shop = await newShop(db, owner);
    await shop.customer();
    await arrange?.(shop);
    const bot = await shop.as(shop.boss, (s) =>
      connectChannel(s, {
        medium: 'telegram',
        label: 'بات نمونه',
        branchId: shop.branchId,
        token: 'x'.repeat(40),
      }),
    );
    await shop.as(shop.boss, (s) => switchShop(s, { id: bot.id, isOn: true }));
    const { rows } = await owner.query(
      `insert into "Session" ("userId","currentBusinessId","expiresAt","provedAt","provedWith")
       values ($1,$2,now()+interval '1 hour',now(),'passkey') returning "id"::text`,
      [shop.boss, shop.businessId],
    );
    await owner.query('insert into "SessionToken" ("sessionId","tokenHash") values ($1,$2)', [
      rows[0].id,
      hashToken(token),
    ]);
  } finally {
    await db.close();
    await owner.end();
  }
  await context.addCookies([
    {
      name: '__Host-crm-session',
      value: token,
      path: '/',
      domain: 'localhost',
      httpOnly: true,
      secure: true,
    },
  ]);
  await choose(context, address, { theme });
  await page.setViewportSize({ width, height: width === 360 ? 740 : 900 });
  return async (name: string, on = page) => {
    await expect(on.locator('html')).toHaveAttribute('data-theme', theme);
    await expectNoSideScroll(on);
    await expectAccessible(on);
    await on.screenshot({
      path: `test-results/look/${area}-${name}-${width}-${theme}.png`,
      fullPage: true,
    });
  };
}

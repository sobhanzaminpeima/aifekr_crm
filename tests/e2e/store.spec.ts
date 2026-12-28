import { execFileSync } from 'node:child_process';
import { createServer, type Server } from 'node:https';
import { createServer as createProxy, request } from 'node:http';
import { expect, test } from '@playwright/test';
import { configure, savePage } from '../../src/lib/shop/store';
import { ownServer, prepareShop } from './shop-office';
import { expectAccessible, expectNoSideScroll } from './support';

const server = ownServer(3159, { CRM_STORE_URL: 'https://shops.example.org' });
// The browser follows the real 303 responses. Only this test worker maps the shop to loopback.
const tunnel = createProxy();
let activeHost = '';
tunnel.on('connect', (req, socket) => {
  if (!activeHost || req.url !== activeHost + ':443') {
    socket.destroy();
    return;
  }
  socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
  loopback.emit('connection', socket);
});
let loopback: Server;
test.beforeAll(async () => {
  const pem = execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      '-',
      '-out',
      '-',
      '-days',
      '1',
      '-subj',
      '/CN=*.shops.example.org',
    ],
    { stdio: ['ignore', 'pipe', 'ignore'] },
  );
  loopback = createServer({ key: pem, cert: pem }, (req, res) => {
    const upstream = request(
      server,
      { method: req.method, path: req.url, headers: req.headers },
      (response) => {
        res.writeHead(response.statusCode ?? 502, response.headers);
        response.pipe(res);
      },
    );
    upstream.on('error', () => res.destroy());
    req.pipe(upstream);
  });
  await new Promise<void>((resolve) => tunnel.listen(3169, '127.0.0.1', resolve));
});
test.afterAll(() => {
  tunnel.close();
});
for (const theme of ['light', 'dark'] as const)
  for (const width of [360, 1440]) {
    test(`store, checkout and private receipt at ${width} in ${theme}`, async ({
      page,
      context,
      playwright,
    }) => {
      test.setTimeout(100000);
      let host = '';
      const check = await prepareShop(
        server,
        'store',
        page,
        context,
        width,
        theme,
        async (shop) => {
          const slug = shop.businessId;
          host = slug + '.shops.example.org';
          activeHost = host;
          await shop.goods(3);
          await shop.as(shop.boss, async (s) => {
            await configure(s, {
              version: 0,
              name: 'آوا',
              slug,
              domain: '',
              branchId: shop.branchId,
              enabled: true,
              theme: 'garden',
              intro: 'لباس روزمره',
              keywords: 'پوشاک',
            });
            await savePage(s, {
              version: 0,
              slug: 'about',
              title: 'دربارهٔ ما',
              description: 'دربارهٔ آوا',
              body: '<b>آوا</b>',
              published: true,
            });
          });
        },
      );
      await page.goto('/app/orders/store');
      await expect(page.locator('[name=slug]').first()).toHaveValue(host.split('.')[0]!);
      await check('settings');
      const buyer = await context.browser()!.newContext({
        viewport: { width, height: width === 360 ? 740 : 900 },
        ignoreHTTPSErrors: true,
        proxy: { server: 'http://127.0.0.1:3169', bypass: 'localhost,127.0.0.1' },
        colorScheme: theme,
      });
      const tab = await buyer.newPage();
      const root = 'https://' + host;
      // Forward only to the local build. No external DNS, shop or bank.
      const local = await playwright.request.newContext();
      try {
        const inspect = async (name: string) => {
          await expectNoSideScroll(tab);
          await expectAccessible(tab);
          await tab.screenshot({
            path: `test-results/look/store-${name}-${width}-${theme}.png`,
            fullPage: true,
          });
        };
        await tab.goto(root);
        await expect(tab.locator('h1')).toHaveText('آوا');
        await expect(tab.locator('link[rel=canonical]')).toHaveAttribute('href', root + '/');
        await inspect('home');
        await tab.getByText('دربارهٔ ما').click();
        await expect(tab.locator('article')).toHaveText('<b>آوا</b>');
        await inspect('page');
        await tab.goto(root);
        await tab.getByLabel('جست‌وجو در کالاها').fill('مانتو');
        await tab.getByLabel('فقط موجودها').check();
        await tab.getByText('اعمال فیلتر').click();
        await tab.getByRole('link', { name: 'مانتو آوا' }).click();
        await inspect('product');
        await tab.getByText('افزودن به سبد').click();
        await expect(tab.locator('h1')).toHaveText('سبد خرید');
        await inspect('cart');
        const consent = tab.getByRole('checkbox', { name: /یادآوری آزمایشی/ });
        await expect(consent).not.toBeChecked();
        await tab.getByLabel('شماره برای یادآوری').fill('۰۹۱۲۱۲۳۴۵۶۷');
        await consent.check();
        await tab.getByRole('button', { name: 'فعال کردن یادآوری' }).click();
        await expect(tab.getByText('یادآوری این سبد فعال است.')).toBeVisible();
        await inspect('reminder');
        await tab.getByRole('button', { name: 'لغو یادآوری' }).click();
        await expect(consent).not.toBeChecked();
        await expect(tab.getByLabel('شماره برای یادآوری')).toHaveValue('');
        await tab.getByLabel('نام گیرنده').fill('نگار');
        await tab.getByLabel('شمارهٔ موبایل').fill('09121234567');
        await tab.getByRole('button', { name: /ثبت سفارش و پرداخت/ }).click();
        await expect(tab.getByText('منتظر پرداخت')).toBeVisible();
        await tab.getByRole('link', { name: /ثبت سفارش و پرداخت/ }).click();
        await tab.getByRole('button', { name: 'پرداخت', exact: true }).click();
        await tab.getByRole('button', { name: 'پرداخت موفق' }).click();
        await expect(tab.getByRole('heading', { name: 'پرداخت انجام شد' })).toBeVisible();
        await tab.goto(root + '/track');
        await expect(tab.getByText('در حال آماده‌سازی')).toBeVisible();
        await inspect('track');
        const map = await local.get(server + '/sitemap.xml', { headers: { host } });
        expect(await map.text()).toContain(root + '/p/about');
      } finally {
        await local.dispose();
        await buyer.close();
        activeHost = '';
      }
    });
  }

import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { hashToken, newToken } from '../../src/lib/accounts/token';
import { connectChannel } from '../../src/lib/channels/receipts';
import { switchShop } from '../../src/lib/shop/setting';
import { connect, testDatabase, urls } from '../support/database';
import { newShop } from '../support/shop';
import { choose, expectAccessible, expectNoSideScroll } from './support';

const port = 3152;
const address = 'http://localhost:' + port;
test.use({ baseURL: address });
let server: ChildProcess;
test.beforeAll(async () => {
  server = spawn(
    process.execPath,
    ['tools/local.mjs', 'tools/next.mjs', 'start', '-H', 'localhost', '-p', String(port)],
    {
      env: { ...process.env, CRM_APP_URL: address, CRM_SHOWCASE: 'on', CRM_DATABASE_URL: urls.app },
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

/** A shop with a customer and an open bot, and its owner signed in. */
async function prepare(page: Page, context: BrowserContext, width: number, theme: string) {
  const owner = await connect('owner');
  const db = testDatabase(4);
  const token = newToken();
  try {
    const shop = await newShop(db, owner);
    await shop.customer();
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
      path: `test-results/look/shop-${name}-${width}-${theme}.png`,
      fullPage: true,
    });
  };
}

for (const theme of ['light', 'dark'])
  for (const width of [360, 1440])
    test(`the shop from the first product to the paid order at ${width} in ${theme}`, async ({
      page,
      context,
    }) => {
      test.setTimeout(120_000);
      const check = await prepare(page, context, width, theme);
      const main = page.getByRole('main');
      const button = (name: string) => main.getByRole('button', { name, exact: true });

      await page.goto('/app/orders');
      await check('orders-empty');
      await page.goto('/app/products');
      await check('products-empty');

      // One product becomes four variants.
      await main.getByRole('link', { name: 'افزودن کالا' }).first().click();
      await page.getByLabel('نام کالا').fill('مانتو آوا');
      await page.getByLabel('قیمت', { exact: true }).fill('۱٬۲۰۰٬۰۰۰');
      await page.getByLabel('ویژگی ۱').fill('رنگ');
      await page.getByLabel('مقدارها').nth(0).fill('کرم، مشکی');
      await page.getByLabel('ویژگی ۲').fill('سایز');
      await page.getByLabel('مقدارها').nth(1).fill('۳۸، ۴۰');
      await check('product-new');
      await button('افزودن کالا').click();
      await expect(page).toHaveURL(/\/app\/products\/[\w-]{36}/);
      const productPath = new URL(page.url()).pathname;
      const cells = main.locator(
        'input[inputmode="numeric"][data-cell], table input, [role="grid"] input',
      );
      await expect(cells).toHaveCount(4);
      for (const [index, count] of ['۳', '۲', '۰', '۵'].entries())
        await cells.nth(index).fill(count);
      await button('ذخیره‌ی تغییرها').click();
      await expect(main.getByText('ذخیره شد').first()).toBeVisible();
      await page.reload();
      await expect(cells.nth(3)).toHaveValue('۵');
      await check('product');
      await page.goto('/app/products/labels?product=' + productPath.split('/').at(-1));
      await check('labels-count');
      await button('ساختن برچسب‌ها').click();
      await expect(main.locator('li svg')).toHaveCount(10);
      await check('labels');
      for (const [name, path] of Object.entries({
        products: '/app/products',
        categories: '/app/products/categories',
        discounts: '/app/products/discounts',
        import: '/app/products/import',
        setting: '/app/settings/shop',
      })) {
        await page.goto(path);
        await check(name);
      }

      // An order that a colleague writes.
      await page.goto('/app/orders/new');
      await check('order-who');
      await main.getByRole('link', { name: 'مشتری نمونه' }).click();
      await button('مانتو آوا').click();
      // What is sold out has no cell to write in.
      await expect(cells).toHaveCount(3);
      await cells.nth(0).fill('۲');
      await button('گذاشتن در سفارش').click();
      await expect(button('ثبت سفارش')).toBeEnabled();
      await check('order-new');
      await button('ثبت سفارش').click();
      await expect(main.getByRole('heading', { name: /^سفارش/, level: 1 })).toBeVisible();
      await expect(main.getByText('منتظر پرداخت')).toBeVisible();
      await expect(main.getByText('۲٬۴۰۰٬۰۰۰').first()).toBeVisible();
      await check('order-waiting');
      const orderPath = new URL(page.url()).pathname;
      await button('ثبت پول دریافتی').click();
      await expect(main.getByText('در حال آماده‌سازی')).toBeVisible();
      await check('order-confirmed');
      await page.goto(orderPath + '/print');
      await check('order-print');
      await page.emulateMedia({ media: 'print' });
      await expect(page.getByRole('navigation')).toHaveCount(0);
      await expect(page.getByRole('article')).toBeVisible();
      await page.emulateMedia({ media: null });

      // A buyer in Telegram, who first taps the piece that is gone.
      await page.goto('/app/orders/try');
      const tap = async (name: string | RegExp) => {
        const key = main.getByRole('button', { name, exact: typeof name === 'string' }).last();
        await key.click();
      };
      const write = async (text: string) => {
        await page.getByLabel('پیام خریدار').fill(text);
        await button('فرستادن').click();
      };
      await tap('شروع گفت‌وگو');
      await tap('همه‌ی کالاها');
      await tap(/^مانتو آوا/);
      await tap('مشکی');
      await tap('۳۸ (ناموجود)');
      await expect(main.getByText('الان موجود نیست').last()).toBeVisible();
      await tap('۴۰');
      await tap('افزودن به سبد');
      await tap('سبد خرید');
      await tap('ثبت سفارش');
      await expect(main.getByText('نام گیرنده را بنویسید.')).toBeVisible();
      await write('نگار راد');
      await expect(main.getByText('شماره‌ی موبایل گیرنده را بنویسید.')).toBeVisible();
      await write('09121234567');
      await expect(main.getByText('نشانی کامل را بنویسید')).toBeVisible();
      await write('تهران، خیابان نمونه، پلاک ۱۲، واحد ۳');
      await tap('تأیید و ثبت');
      const placed = main.getByText('/pay/').last();
      await expect(placed).toBeVisible();
      await check('try');
      const link = /http\S+\/pay\/\S+/.exec(await placed.innerText())![0];

      // The buyer has no account with us.
      const phone = await context.browser()!.newContext({ viewport: page.viewportSize() });
      await choose(phone, address, { theme });
      const buyer = await phone.newPage();
      await buyer.goto(link);
      await check('pay', buyer);
      await buyer.getByRole('button', { name: 'پرداخت', exact: true }).click();
      await expect(buyer).toHaveURL(/\/test$/);
      await check('pay-bank', buyer);
      await buyer.getByRole('button', { name: 'پرداخت موفق' }).click();
      await expect(buyer.getByRole('heading', { name: 'پرداخت انجام شد' })).toBeVisible();
      await check('pay-done', buyer);
      expect(
        (await buyer.goto(link.slice(0, -1) + (link.endsWith('A') ? 'B' : 'A')))!.status(),
      ).toBe(404);
      await phone.close();

      await page.goto('/app/orders');
      await expect(main.getByRole('link', { name: /^سفارش [۰-۹]+$/ })).toHaveCount(2);
      await expect(main.getByText('نگار راد')).toBeVisible();
      await check('orders');
      await page.goto('/app/orders/report');
      await expect(main.getByText('مانتو آوا').first()).toBeVisible();
      await check('report');
      await page.goto(productPath);
      await expect(cells.nth(0)).toHaveValue('۱');
      await expect(cells.nth(3)).toHaveValue('۴');
    });

test('the sample file can be read back, and says what it would do', async ({ page, context }) => {
  const check = await prepare(page, context, 360, 'light');
  const main = page.getByRole('main');
  await page.goto('/app/products/import');
  const coming = page.waitForEvent('download');
  await main.getByRole('link', { name: 'دریافت فایل نمونه' }).click();
  const file = await (await coming).path();
  await main.locator('input[type="file"]').setInputFiles({
    name: 'products.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: readFileSync(file),
  });
  await main.getByRole('button', { name: 'خواندن فایل' }).click();
  await expect(main.getByText('هر ستون چیست؟').first()).toBeVisible();
  await check('import-columns');
  await main.getByRole('button', { name: 'دیدن نتیجه پیش از ورود' }).click();
  await expect(page).toHaveURL(/import\?id=/);
  await expect(main.getByText('SAMPLE-1')).toBeVisible();
  await check('import-preview');
  await main.getByRole('button', { name: 'ورود به فروشگاه' }).click();
  await expect(main.getByRole('link', { name: 'تازه کردن' })).toBeVisible();
});

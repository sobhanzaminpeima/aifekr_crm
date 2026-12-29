import { createServer } from 'node:http';
import { expect, test, type Page, type BrowserContext } from '@playwright/test';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { hashToken, newToken } from '../../src/lib/accounts/token';
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { privateStore } from '../../src/lib/files/storage';
import { makeExport } from '../../src/lib/pilot/archive';
import { connect, newBusinesses, testDatabase, urls } from '../support/database';
import { newBranch, newMember } from '../support/members';
import { choose, expectNoSideScroll, expectAccessible } from './support';

const port = 3151;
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
  await expect
    .poll(
      () =>
        fetch(address + '/api/health/live').then(
          (r) => r.status,
          () => 0,
        ),
      { timeout: 60000 },
    )
    .toBe(200);
});
test.afterAll(() => {
  if (process.platform === 'win32')
    spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  else server.kill();
});

/** Makes every export that was asked for, as the worker does. */
async function workOnExports() {
  const owner = await connect('owner');
  const db = testDatabase(2);
  const store = privateStore();
  try {
    const { rows } = await owner.query(
      `select s."currentBusinessId"::text as business, s."userId"::text as person
       from "Session" s where s."currentBusinessId" is not null
       order by s."createdAt" desc limit 1`,
    );
    const { business, person } = rows[0];
    await makeExport(
      (fn) => db.withTenant({ businessId: business, actor: { type: 'system', id: 'worker' } }, fn),
      store,
      person,
    );
  } finally {
    store.close();
    await db.close();
    await owner.end();
  }
}

async function prepare(page: Page, context: BrowserContext, width: number, theme: string) {
  const owner = await connect('owner');
  const token = newToken();
  try {
    const [business] = (await newBusinesses(owner, 1)) as [string];
    await newBranch(owner, business);
    const userId = await newMember(owner, business, { role: 'owner' });
    const { rows } = await owner.query(
      `insert into "Session" ("userId","currentBusinessId","expiresAt","provedAt","provedWith")
 values ($1,$2,now()+interval '1 hour',now(),'passkey') returning "id"::text`,
      [userId, business],
    );
    await owner.query('insert into "SessionToken" ("sessionId","tokenHash") values ($1,$2)', [
      rows[0].id,
      hashToken(token),
    ]);
  } finally {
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
  const check = async (name: string) => {
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expectNoSideScroll(page);
    await expectAccessible(page);
    await page.screenshot({
      path: `test-results/look/customer-${name}-${width}-${theme}.png`,
      fullPage: true,
    });
  };
  return check;
}
for (const theme of ['light', 'dark'])
  for (const width of [360, 1440]) {
    test(`customer lifecycle at ${width} in ${theme}`, async ({ page, context }) => {
      const check = await prepare(page, context, width, theme);
      await page.goto('/app');
      await page.getByRole('link', { name: 'مشتری‌ها', exact: true }).first().click();
      await expect(page.getByText('هنوز مشتری‌ای ثبت نشده است.')).toBeVisible();
      await page.getByRole('link', { name: 'افزودن مشتری' }).click();
      await page.getByLabel('نام مشتری یا شرکت').fill('علي‌رضا كريمي');
      await page.getByLabel('شماره‌های تماس').fill('۰۹۱۲۱۲۳۴۵۶۷');
      await page.getByLabel('برچسب‌ها').fill('تهران، همکار');
      await check('new');
      await page.getByRole('button', { name: 'ذخیره', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'علی‌رضا کریمی' })).toBeVisible();
      await expect(page.getByText('+989121234567')).toBeVisible();
      await page.getByRole('button', { name: 'پیگیری مشتری', exact: true }).click();
      await expect(page.getByRole('button', { name: 'پایان پیگیری' })).toBeVisible();
      await check('details');
      await page.getByText('ویرایش مشتری', { exact: true }).click();
      await page.getByLabel('نام مشتری یا شرکت').fill('رضا کریمی');
      await page.getByRole('button', { name: 'ذخیره', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'رضا کریمی' })).toBeVisible();
      await page.getByRole('link', { name: 'بازگشت به مشتری‌ها' }).click();
      await page.getByLabel('جست‌وجوی مشتری').fill('كريمي');
      await page.getByRole('button', { name: 'جست‌وجو', exact: true }).click();
      await expect(page).toHaveURL(/\?q=/);
      await check('list');
      const exporting = page.waitForEvent('download');
      await page.getByRole('link', { name: 'خروجی مشتری‌ها' }).click();
      const downloaded = await exporting;
      expect(downloaded.suggestedFilename()).toBe('customers.csv');
      const chunks: Buffer[] = [];
      for await (const chunk of await downloaded.createReadStream()) chunks.push(chunk);
      expect(Buffer.concat(chunks).toString()).toContain('رضا کریمی');
      await page.getByRole('link', { name: 'رضا کریمی' }).click();
      await page.locator('summary').filter({ hasText: 'بایگانی مشتری' }).click();
      await page.getByRole('checkbox', { name: 'این مشتری به بایگانی منتقل شود؟' }).check();
      await page.getByRole('button', { name: 'بایگانی مشتری' }).click();
      await expect(page.getByText('مشتری بایگانی شد.')).toBeVisible();
      await expect(page.getByRole('link', { name: 'رضا کریمی' })).toHaveCount(0);
      await page.getByRole('button', { name: 'برگرداندن مشتری' }).click();
      await expect(page.getByRole('heading', { name: 'رضا کریمی' })).toBeVisible();
      await page.getByRole('checkbox', { name: 'خلاصه‌ی تحویل به همکار' }).check();
      await page.getByRole('textbox', { name: 'یادداشت' }).fill('خرید حضوری');
      await page.getByRole('button', { name: 'ثبت یادداشت' }).click();
      await expect(page.getByText('خرید حضوری', { exact: true })).toBeVisible();
      await page.getByRole('link', { name: 'بازگشت به مشتری‌ها' }).click();
      await page.getByRole('link', { name: 'افزودن مشتری' }).click();
      await page.getByLabel('نام مشتری یا شرکت').fill('رضا');
      await page.getByLabel('شماره‌های تماس').fill('+989121234567');
      await page.getByRole('button', { name: 'ذخیره', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'پرونده‌های مشابه' })).toBeVisible();
      await page.locator('summary').filter({ hasText: 'رضا کریمی' }).click();
      await check('preview');
      await page.getByRole('checkbox', { name: 'ادغام این دو پرونده را تأیید می‌کنم' }).check();
      await page.getByRole('button', { name: 'ادغام با این مشتری' }).click();
      await expect(page.getByText('خرید حضوری', { exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'پرونده‌های ادغام‌شده' })).toBeVisible();
      await page.locator('summary').filter({ hasText: 'رضا کریمی' }).click();
      await page.getByRole('checkbox', { name: 'جدا کردن این دو پرونده را تأیید می‌کنم' }).check();
      await page.getByRole('button', { name: 'برگرداندن ادغام' }).click();
      await expect(page.getByRole('heading', { name: 'پرونده‌های مشابه' })).toBeVisible();
      await expect(page.getByText('خرید حضوری', { exact: true })).toHaveCount(0);
    });
    test(`sales and agenda at ${width} in ${theme}`, async ({ page, context }) => {
      const check = await prepare(page, context, width, theme);
      await page.goto('/app');
      await expect(page.getByText('فرصت‌های باز · ۰')).toBeVisible();
      await check('today');
      await page.getByRole('link', { name: 'فرصت‌های باز · ۰' }).click();
      await page.getByLabel('نام قیف').fill('فروش مستقیم');
      await check('pipeline');
      await page.getByRole('button', { name: 'ساخت قیف فروش' }).click();
      await expect(page.getByRole('link', { name: 'فروش مستقیم' })).toBeVisible();
      await page.getByRole('link', { name: 'افزودن فرصت فروش' }).click();
      await page.getByRole('link', { name: 'افزودن مشتری' }).click();
      await page.getByLabel('نام مشتری یا شرکت').fill('نسترن');
      await page.getByRole('button', { name: 'ذخیره', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'نسترن' })).toBeVisible();
      const customer = page.url();
      await page.getByRole('link', { name: 'افزودن فرصت فروش' }).click();
      await page.getByLabel('عنوان فرصت').fill('سفارش میز');
      await page.getByLabel('مبلغ', { exact: false }).fill('۱۲۰۰۰۰');
      await page.locator('input[name="expected"]').fill('۱۴۰۵/۱۲/۲۹');
      await check('newDeal');
      await page.getByRole('button', { name: 'افزودن فرصت فروش' }).click();
      const card = page.getByRole('article').filter({ hasText: 'سفارش میز' });
      await expect(card).toBeVisible();
      await expect(card).toContainText('۱۲۰٬۰۰۰');
      await expect(card.getByRole('link', { name: 'نسترن' })).toHaveAttribute(
        'href',
        new URL(customer).pathname,
      );
      await check('board');
      if (width === 1440) {
        const step = page
          .locator('section')
          .filter({ has: page.getByRole('heading', { name: 'پیشنهاد قیمت', exact: true }) });
        await card.dragTo(step);
        await expect(step.getByRole('article')).toBeVisible();
      }
      await card.locator('summary').filter({ hasText: 'انتقال' }).press('Enter');
      const target = card.getByRole('radio', { name: 'فروش ناموفق' });
      await page.keyboard.press('Tab');
      await expect(card.getByRole('radio', { checked: true })).toBeFocused();
      for (let i = 0; i < (width === 1440 ? 3 : 4); i++) await page.keyboard.press('ArrowDown');
      await expect(target).toBeChecked();
      await card.getByRole('button', { name: 'انتقال' }).press('Enter');
      await expect(card.getByText('برای ثبت فروش ناموفق، دلیل را بنویسید.')).toBeVisible();
      await card.getByLabel('دلیل فروش ناموفق').fill('تأخیر در ارسال');
      await card.getByRole('button', { name: 'انتقال' }).press('Enter');
      await expect(card.getByText('تأخیر در ارسال', { exact: true })).toBeVisible();
      await page.goto(customer);
      await expect(page.getByText('سفارش میز · فروش ناموفق')).toBeVisible();
      await page.getByRole('link', { name: 'افزودن کار' }).click();
      await page.getByLabel('عنوان کار').fill('یادآوری تماس');
      await page.getByLabel('فرصت فروش مرتبط').selectOption({ label: 'سفارش میز' });
      await page.locator('input[name="due"]').fill('۱۴۰۴/۱۲/۲۹');
      await page.getByLabel('ساعت سررسید').fill('۰۹:۳۰');
      await page.getByLabel('چند دقیقه زودتر').fill('۱۵');
      await page.getByLabel('هر چند روز').fill('۱');
      await check('newTask');
      await page.getByRole('button', { name: 'افزودن کار' }).click();
      await expect(page.getByRole('heading', { name: 'یادآوری تماس' })).toBeVisible();
      await expect(page.getByText('یادآوری', { exact: true })).toBeVisible();
      await check('day');
      await page.getByRole('button', { name: 'انجام شد', exact: true }).click();
      await expect(page.getByText('کار انجام شد.')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'یادآوری تماس' })).toHaveCount(1);
      await expect(page.getByText(/۱ فروردین ۱۴۰۵/)).toBeVisible();
      await check('agenda');
    });
  }

for (const theme of ['light', 'dark'])
  for (const width of [360, 1440]) {
    test(`import preview and error download at ${width} in ${theme}`, async ({ page, context }) => {
      const check = await prepare(page, context, width, theme);
      await page.goto('/app/customers');
      await page.getByRole('link', { name: 'ورود مشتری‌ها' }).click();
      await page.locator('input[type=file]').setInputFiles({
        name: 'list.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('نام کامل,ایمیل\nمریم,mary@example.org\nکیان,wrong'),
      });
      await page.getByRole('button', { name: 'بررسی فایل' }).click();
      await expect(page.getByText('ستون‌های فایل')).toBeVisible();
      await check('import-columns');
      await page.getByRole('button', { name: 'دیدن پیش‌نمایش' }).click();
      await expect(page.getByRole('heading', { name: 'در انتظار تأیید' })).toBeVisible();
      await expect(page.getByText('۲ · مریم')).toBeVisible();
      await check('import-preview');
      const result = page.waitForEvent('download');
      await page.getByRole('link', { name: 'دریافت خطاها' }).click();
      const file = await result;
      expect(file.suggestedFilename()).toBe('errors.csv');
      const parts: Buffer[] = [];
      for await (const block of await file.createReadStream()) parts.push(block);
      expect(Buffer.concat(parts).toString()).toContain('email_invalid');
      await page.getByRole('checkbox', { name: 'ورود این ردیف‌ها را تأیید می‌کنم' }).check();
      await page.getByRole('button', { name: 'شروع ورود' }).click();
      await expect(page.getByRole('heading', { name: 'در صف پردازش' })).toBeVisible();
    });
  }

test('a private attachment stays locked without a scanner', async ({ page, context }) => {
  const check = await prepare(page, context, 360, 'dark');
  await page.goto('/app/customers/new');
  await page.getByLabel('نام مشتری یا شرکت').fill('پرونده نمونه');
  await page.getByRole('button', { name: 'ذخیره', exact: true }).click();
  await page.locator('summary').filter({ hasText: 'پیوست‌ها' }).click();
  const file = {
    name: 'sample.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(530000, 32)]),
  };
  await page.locator('input[type=file]').setInputFiles(file);
  await page.getByRole('button', { name: 'بارگذاری یا ادامه' }).click();
  await expect(page.getByText(/قفل تا پایان بررسی امنیتی/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'sample.pdf' })).toHaveCount(0);
  await check('files');
});

for (const theme of ['light', 'dark'])
  for (const width of [360, 1440]) {
    test(`custom records at ${width} in ${theme}`, async ({ page, context }) => {
      const check = await prepare(page, context, width, theme);
      const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
      const records = '/app/customers/records';
      await page.goto(records);
      await page.getByLabel('نام فرم').fill('مشخصات خودرو');
      await page.getByLabel('عنوان فیلد').fill('رنگ بدنه');
      await check('define');
      await click('تعریف فرم');
      await expect(page.getByRole('heading', { name: 'مشخصات خودرو' })).toBeVisible();
      await page.goto('/app/customers/new');
      await page.getByLabel('نام مشتری یا شرکت').fill('مالک خودرو');
      await click('ذخیره');
      await page.locator('summary').filter({ hasText: 'ثبت مورد جدید' }).click();
      await page.getByLabel('رنگ بدنه').fill('آبی');
      await click('ذخیره');
      await expect(page.getByText('آبی', { exact: true })).toBeVisible();
      await check('entry');
      await page.goto(records);
      await page.getByLabel('فیلتر بر اساس').selectOption({ label: 'رنگ بدنه' });
      await page.getByLabel('عبارت جست‌وجو').fill('آبی');
      await click('جست‌وجو');
      await expect(page.getByRole('link', { name: 'مالک خودرو' })).toBeVisible();
      await page.getByLabel('نام نما').fill('خودروهای آبی');
      await click('ذخیره‌ی نما');
      await page.getByRole('link', { name: 'خودروهای آبی' }).click();
      await expect(page.getByRole('link', { name: 'مالک خودرو' })).toBeVisible();
      await check('view');
    });
  }

const site = 'http://localhost:3158';
async function connectWidget(page: Page) {
  await page.goto('/app/inbox');
  await page.locator('input[name=label]:visible').fill('سایت نمونه');
  await page.getByLabel('نشانی سایت').fill(site);
  await page.locator('select[name=branchId]:visible').selectOption({
    index: (await page.locator('select[name=branchId]:visible option').count()) - 1,
  });
  await page.getByRole('button', { name: 'اتصال چت وب' }).click();
  await expect(page.locator('code')).toBeVisible();
  return page.locator('code').innerText();
}
async function serveWidget(snippet: string) {
  const shop = createServer((_request, response) => {
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    response.end('<!doctype html><html lang="fa" dir="rtl"><body>' + snippet + '</body></html>');
  });
  await new Promise<void>((resolve, reject) =>
    shop.once('error', reject).listen(3158, 'localhost', resolve),
  );

  return shop;
}

// The channel allows 300 sends per minute. Exercise the whole window independently
// of the UI checks. A premature rejection or any other error must fail the test.
test('the web widget limits a channel even across different visitors and addresses', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(90_000); // 30 seconds for setup and teardown plus the channel window.
  await prepare(page, context, 360, 'light');
  const shop = await serveWidget(await connectWidget(page));
  // The inbox polls and re-renders incoming conversations. It has its own UI test.
  await page.close();
  const guest = await browser.newPage({ viewport: { width: 360, height: 740 } });
  try {
    await guest.goto(site);
    await guest.getByRole('button', { name: /گفت‌وگوی آنلاین/ }).click();
    await guest.getByLabel('متن پیام').fill('سفارش من آماده است؟');
    const posted = guest.waitForResponse(
      (r) => r.url().endsWith('/api/widget/chat') && !!r.request().postData()?.includes('nonce'),
    );
    const start = performance.now();
    await guest.getByRole('button', { name: 'ارسال', exact: true }).click();
    const response = await posted;
    expect(response.status()).toBe(200);
    const body = response.request().postData()!;
    await guest.close();
    await flood(site, body);
    expect(performance.now() - start).toBeLessThan(60_000);
  } finally {
    if (!guest.isClosed()) await guest.close();
    shop.close();
  }
});

/** Each send uses a fresh visitor, address and nonce on the same channel. */
async function flood(origin: string, body: string) {
  const { send, ...rest } = JSON.parse(body) as { send: object; token: string };
  async function visit(i: number) {
    const response = await fetch(`${address}/api/widget/chat`, {
      method: 'POST',
      signal: AbortSignal.timeout(30_000),
      headers: {
        'Content-Type': 'text/plain',
        Origin: origin,
        'X-Forwarded-For': `198.51.${Math.floor(i / 10)}.${(i % 10) + 1}`,
      },
      body: JSON.stringify({
        ...rest,
        token: newToken(),
        send: { ...send, nonce: crypto.randomUUID() },
      }),
    });
    await response.arrayBuffer();
    return response.status;
  }
  // The browser already sent one. Only one visitor in the final batch may be refused.
  for (let round = 0; round < 30; round++) {
    const statuses = await Promise.all(Array.from({ length: 10 }, (_, i) => visit(round * 10 + i)));
    const expected = Array<number>(10).fill(200);
    if (round === 29) expected[9] = 429;
    expect(statuses.toSorted()).toEqual(expected);
  }
  expect(await visit(300)).toBe(429);
}

for (const theme of ['light', 'dark'])
  for (const width of [360, 1440]) {
    test(`web widget and inbox at ${width} in ${theme}`, async ({ page, context, browser }) => {
      const check = await prepare(page, context, width, theme);
      const snippet = await connectWidget(page);
      await check('widget-setup');
      await page.locator('summary').filter({ hasText: 'ساعت کاری و پاسخ‌ها' }).click();
      await page.getByLabel('پاسخ خارج از ساعت کاری').fill('پیام شما دریافت شد.');
      await page.getByLabel('پاسخ‌های آماده').fill('آماده است، بفرمایید.');
      await check('hours');
      await page.getByRole('button', { name: 'ذخیره', exact: true }).click();
      await expect(page).toHaveURL(/hours=1/);
      const guest = await browser.newPage({ viewport: { width, height: 740 } });
      const other = await browser.newPage();
      const shop = await serveWidget(snippet);
      try {
        for (const tab of [guest, other]) {
          await tab.goto(site);
          await tab.getByRole('button', { name: /گفت‌وگوی آنلاین/ }).click();
        }
        await guest.getByLabel('متن پیام').fill('سفارش من آماده است؟');
        const posted = guest.waitForResponse(
          (r) =>
            r.url().endsWith('/api/widget/chat') && !!r.request().postData()?.includes('nonce'),
        );
        await guest.getByRole('button', { name: 'ارسال', exact: true }).click();
        expect((await posted).status()).toBe(200);
        const forbidden = await guest.request.post(address + '/api/widget/chat', {
          headers: { 'Content-Type': 'text/plain', Origin: 'https://outside.example' },
          data: (await posted).request().postData()!,
        });
        expect(forbidden.status()).toBe(403);
        expect(forbidden.headers()['access-control-allow-origin']).toBeUndefined();
        await expect(guest.getByText(/سفارش من/)).toBeVisible();
        await page.getByRole('link', { name: /بازدیدکننده/ }).click({ timeout: 12000 });
        await expect(page.getByText('سفارش من آماده است؟')).toBeVisible();
        await expect(page.getByRole('button', { name: /بررسی پاسخ یا ارجاع/ })).toBeVisible();
        await check('assist');
        await page.getByLabel('متن پیام').fill('برای بررسی انبار');
        await page.getByLabel('یادداشت داخلی').check();
        await page.getByRole('button', { name: 'ارسال', exact: true }).click();
        await expect(page.getByText('برای بررسی انبار')).toBeVisible();
        await page.getByLabel('انتخاب پاسخ آماده').selectOption({ label: 'آماده است، بفرمایید.' });
        await expect(page.getByLabel('متن پیام')).toHaveValue('آماده است، بفرمایید.');
        await page.getByRole('button', { name: 'ارسال', exact: true }).click();
        await expect(guest.getByText(/بفرمایید/)).toBeVisible({ timeout: 12000 });
        await expect(guest.getByText(/بررسی انبار/)).toHaveCount(0);
        await guest.reload();
        await guest.getByRole('button', { name: /گفت‌وگوی آنلاین/ }).click();
        await expect(guest.getByText(/بفرمایید/)).toBeVisible();
        // An in-flight poll from the old document can finish during reload.
        // Bind the assertion to the first chat request from the new document.
        const freshPoll = other
          .waitForEvent('framenavigated', (frame) => frame === other.mainFrame())
          .then(() => other.waitForRequest((r) => r.url().endsWith('/api/widget/chat')));
        await other.reload();
        const otherResult = await (await freshPoll).response();
        expect(otherResult?.status()).toBe(200);
        expect(await otherResult!.json()).toEqual([]);
        await other.getByRole('button', { name: /گفت‌وگوی آنلاین/ }).click();
        await expect(other.getByText(/بفرمایید/)).toHaveCount(0);
        await guest.locator('input[type=file]').setInputFiles({
          name: 'chat.pdf',
          mimeType: 'application/pdf',
          buffer: Buffer.from('%PDF-1.4 sample'),
        });
        await guest.getByRole('button', { name: 'ارسال', exact: true }).click();
        await expect(page.getByText('chat.pdf', { exact: false })).toBeVisible({ timeout: 12000 });
        await check('inbox');
      } finally {
        await guest.close();
        await other.close();
        shop.close();
      }
    });

    test(`channel status and token privacy at ${width} in ${theme}`, async ({ page, context }) => {
      const check = await prepare(page, context, width, theme);
      await connectWidget(page);
      await page.locator('summary').filter({ hasText: 'وضعیت کانال‌ها' }).click();
      const panel = page.locator('details').filter({ hasText: 'وضعیت کانال‌ها' });
      const testToken = newToken();
      await panel.locator('input[name=label]').fill('ربات نمونه');
      await panel.locator('input[name=token]').fill(testToken);
      await panel.getByRole('button', { name: 'ثبت کانال آزمایشی' }).click();
      await expect(page).toHaveURL(/status=1/);
      await expect(page.getByText(/ربات نمونه/)).toBeVisible();
      expect((await page.content()).includes(testToken)).toBe(false);
      await check('channels');
    });
  }

for (const theme of ['light', 'dark'])
  for (const width of [360, 1440]) {
    test(`agent approval and undo at ${width} in ${theme}`, async ({ page, context }) => {
      const check = await prepare(page, context, width, theme);
      const button = (name: string) => page.getByRole('button', { name, exact: true }).click();
      const open = (name: string) => page.locator('summary').filter({ hasText: name }).click();
      await page.goto('/app/customers/new');
      await page.getByLabel('نام مشتری یا شرکت').fill('نمونه پیگیری');
      await button('ذخیره');
      await expect(page.getByRole('heading', { name: 'نمونه پیگیری' })).toBeVisible();
      await page.goto('/app/agents');
      await open('پیشنهاد پیگیری');
      await page.getByLabel('عنوان کار فردا').fill('پیگیری سفارش');
      await page.getByLabel('دلیل پیشنهاد').fill('درخواست مشتری');
      await button('پیشنهاد پیگیری');
      await expect(page.getByRole('paragraph').filter({ hasText: 'پیگیری سفارش' })).toBeVisible();
      await check('approval');
      await open('ویرایش پیشنهاد');
      await page.getByLabel('ویرایش پیشنهاد').fill('تماس فردا');
      await button('جایگزینی پیشنهاد');
      await expect(page.getByRole('paragraph').filter({ hasText: 'تماس فردا' })).toBeVisible();
      await button('تأیید و اجرا');
      await button('بازگردانی وظیفه');
      await expect(page.getByText(/بازگردانی شد/)).toBeVisible();
      await page.getByRole('link', { name: 'دانش کسب‌وکار' }).click();
      await open('افزودن پاسخ');
      await page.locator('input[name=title]:visible').fill('ساعت کاری');
      await page.getByLabel('پاسخ', { exact: true }).fill('از نه تا پنج');
      await button('افزودن پاسخ');
      await expect(page.getByRole('paragraph').filter({ hasText: 'از نه تا پنج' })).toBeVisible();
      await check('knowledge');
      await page.getByRole('link', { name: 'محدودیت و توقف' }).click();
      await page.locator('input[name=stop]:visible').check();
      await button('ذخیره');
      await expect(page.locator('summary').first()).toContainText('توقف اجرا');
      await check('agent-limits');
    });
  }
for (const [industry, label, stage, theme, width] of [
  ['clinic', 'بیمار', 'پیشنهاد زمان', 'light', 360],
  ['legal', 'موکل', 'هماهنگی جلسه', 'dark', 1440],
  ['online_business', 'خریدار', 'تأیید پرداخت', 'light', 1440],
  ['clinic', 'بیمار', 'پیشنهاد زمان', 'dark', 360],
] as const) {
  test(`industry setup ${industry} in ${theme} at ${width}`, async ({ page, context }) => {
    const check = await prepare(page, context, width, theme);
    await page.goto('/signin/new-business');
    await page.getByRole('textbox', { name: 'نام کسب‌وکار' }).fill('تیم آزمایشی ' + width);
    await page.getByRole('combobox', { name: 'نوع کار' }).selectOption(industry);
    await page.getByRole('radio', { name: /^ایران/ }).check();
    await page.getByRole('button', { name: 'ساختن کسب‌وکار' }).click();
    await expect(page).toHaveURL('/app');
    await page.goto('/app/agents?tab=setup');
    await expect(page.getByText(label, { exact: false }).first()).toBeVisible();
    await expect(page.getByText(stage, { exact: true })).toBeVisible();
    await check('setup');
    for (const [k, v] of Object.entries({
      channel: 'تلفنی',
      product: 'مشاوره',
      colleagues: 'همکار',
      voice: 'رسمی',
    }))
      await page.locator('input[name=' + k + ']').fill(v);
    await page.getByRole('button', { name: 'تأیید و ساخت مسیر و فرم' }).click();
    await expect(page.getByText(/مسیر و فرم آماده/)).toBeVisible();
    await check('installed');
    await page.goto('/app/agents?tab=lead');
    await check('lead');
    await page
      .locator('input[name=question]')
      .fill('مشتری‌هایی که این هفته جواب ندادیم کی‌ها هستن؟');
    await page.getByRole('button', { name: 'از سرپرست بپرسید' }).click();
    await expect(page).toHaveURL(/topic=waiting/);
    await expect(page.getByRole('link', { name: /بی‌پاسخ در/ })).toBeVisible();
    await page.goto('/app/agents?tab=setup');
    await page.getByRole('button', { name: 'حذف نمونه' }).click();
    await expect(page.getByRole('button', { name: 'حذف نمونه' })).toHaveCount(0);
    await page.goto('/app/deals');
    await expect(
      page.getByText(stage, { exact: false }).filter({ visible: true }).first(),
    ).toBeVisible();
  });
}
for (const theme of ['light', 'dark'])
  for (const width of [360, 1440]) {
    test(`pilot reporting and encrypted recovery at ${width} in ${theme}`, async ({
      page,
      context,
    }) => {
      const check = await prepare(page, context, width, theme);
      await page.goto('/app/pilot');
      await expect(page.getByText(/پاسخ یا فرصت تازه/)).toBeVisible();
      await check('pilot');
      await page.getByRole('button', { name: 'خاموش کردن گزارش هفتگی' }).click();
      await expect(page.getByText('گزارش هفتگی خاموش است.')).toBeVisible();
      await page.getByRole('button', { name: 'روشن کردن گزارش هفتگی' }).click();
      await expect(page.getByText(/گزارش هفتگی روشن است/)).toBeVisible();
      await page.getByLabel(/بازخورد آزمایشی/).fill('بررسی گزارش');
      await page.getByRole('button', { name: 'ذخیره', exact: true }).click();
      await page.getByRole('link', { name: 'نسخه‌ها، خروجی کامل و حذف کسب‌وکار' }).click();
      await expect(page.getByRole('heading', { name: 'داده‌های کسب‌وکار' })).toBeVisible();
      await check('data');
      await page.getByRole('button', { name: 'تهیه نسخه', exact: true }).click();
      const file = page.waitForEvent('download');
      await page.getByRole('button', { name: 'ذخیرهٔ فایل نسخه' }).click();
      const data = await file;
      await page.locator('input[type=file]').setInputFiles((await data.path())!);
      await expect(page.getByText(/قابل بازگردانی/)).toBeVisible();
      await page.goto('/status');
      await expect(page.getByRole('heading', { name: 'وضعیت سرویس' })).toBeVisible();
      await check('status');
    });
  }

for (const [width, theme] of [
  [360, 'light'],
  [1440, 'dark'],
] as const) {
  test(`a lost customer comes back, everything is exported, and a deletion is stopped at ${width}`, async ({
    page,
    context,
  }) => {
    const check = await prepare(page, context, width, theme);
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const yes = (name: string) =>
      page.getByRole('alertdialog').getByRole('button', { name, exact: true }).click();
    await page.goto('/app/customers/new');
    await page.getByLabel('نام مشتری یا شرکت').fill('نرگس احمدی');
    await button('ذخیره').click();
    await expect(page.getByRole('heading', { name: 'نرگس احمدی' })).toBeVisible();
    const customer = page.url();
    await page.goto('/app/pilot/data');
    // The action archives every business table before refreshing the list of copies.
    const [copy] = await Promise.all([
      page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === '/app/pilot/data' &&
          response.request().method() === 'POST' &&
          !!response.request().headers()['next-action'],
      ),
      button('ساختن نسخه همین حالا').click(),
    ]);
    expect(copy.status()).toBe(200);
    expect(await copy.finished()).toBeNull();
    await expect(page.getByText('۱ مشتری', { exact: false }).first()).toBeVisible();

    await page.goto(customer);
    await page.locator('summary').filter({ hasText: 'بایگانی مشتری' }).click();
    await page.getByRole('checkbox', { name: 'این مشتری به بایگانی منتقل شود؟' }).check();
    await button('بایگانی مشتری').click();
    await expect(page.getByText('مشتری بایگانی شد.')).toBeVisible();

    await page.goto('/app/pilot/data');
    await page.getByRole('link', { name: 'بررسی این نسخه' }).first().click();
    await expect(page.getByText('۱ مشتری بایگانی‌شده برمی‌گردد.')).toBeVisible();
    await check('copy-plan');
    await button('برگرداندن این مشتری‌ها').click();
    await yes('برگرداندن این مشتری‌ها');
    await expect(page.getByText('مشتری‌ها برگشتند.')).toBeVisible();
    await page.goto(customer);
    await expect(page.getByRole('heading', { name: 'نرگس احمدی' })).toBeVisible();

    // The worker makes the file. No worker runs beside this test, so the test does its part.
    await page.goto('/app/pilot/data');
    await button('درخواست خروجی کامل').click();
    await yes('درخواست خروجی کامل');
    await expect(page.getByText(/وقتی آماده شد/)).toBeVisible();
    await workOnExports();
    await page.reload();
    const download = page.waitForEvent('download');
    await page.getByRole('link', { name: 'گرفتن فایل' }).click();
    const saved = await download;
    expect(saved.suggestedFilename()).toBe('crm-export.zip');
    const files = unzipSync(readFileSync((await saved.path())!));
    expect(new TextDecoder().decode(files['data.json'])).toContain('نرگس احمدی');

    await page.goto('/app/pilot/data');
    await page.locator('summary').filter({ hasText: 'درخواست حذف کسب‌وکار' }).click();
    const typed = page.getByRole('textbox', { name: /برای تایید بنویسید/ });
    const name = (await page.getByText(/^همهٔ اطلاعات «/).innerText()).match(/«(.+)»/)![1]!;
    await typed.fill('نام دیگر');
    await button('درخواست حذف کسب‌وکار').click();
    await expect(page.getByText('نام را درست مثل نام کسب‌وکار بنویسید.')).toBeVisible();
    await typed.fill(name);
    await button('درخواست حذف کسب‌وکار').click();
    await expect(page.getByText(/زودترین زمان حذف/)).toBeVisible();
    await check('erasure');
    await button('پس گرفتن درخواست حذف').click();
    await yes('پس گرفتن درخواست حذف');
    await expect(page.getByText(/زودترین زمان حذف/)).toHaveCount(0);
  });
}

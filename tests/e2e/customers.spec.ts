import { expect, test } from '@playwright/test';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { hashToken, newToken } from '../../src/lib/accounts/token';
import { connect, newBusinesses, urls } from '../support/database';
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

for (const theme of ['light', 'dark'])
  for (const width of [360, 1440]) {
    test(`customer lifecycle at ${width} in ${theme}`, async ({ page, context }) => {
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
      await page.getByRole('link', { name: 'رضا کریمی' }).click();
      await page.locator('summary').filter({ hasText: 'بایگانی مشتری' }).click();
      await page.getByRole('checkbox', { name: 'این مشتری به بایگانی منتقل شود؟' }).check();
      await page.getByRole('button', { name: 'بایگانی مشتری' }).click();
      await expect(page.getByText('مشتری بایگانی شد.')).toBeVisible();
      await expect(page.getByRole('link', { name: 'رضا کریمی' })).toHaveCount(0);
      await page.getByRole('button', { name: 'برگرداندن مشتری' }).click();
      await expect(page.getByRole('heading', { name: 'رضا کریمی' })).toBeVisible();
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
  }

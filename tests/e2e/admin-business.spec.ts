import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import type { Client } from 'pg';
import { hashToken, newToken } from '../../src/lib/accounts/token';
import { connect, newBusinesses, urls } from '../support/database';
import { newMember } from '../support/members';
import { emptyPlatform, newStaff } from '../support/platform';
import { choose, expectAccessible, expectNoSideScroll, PHONE } from './support';

// A server of its own on the test database, because our people are made and removed here.
const PORT = 3136;
const APP = `http://localhost:${PORT}`;
const RUN = String(Date.now()).slice(-6);
const BUSINESS = `داروخانه ${RUN}`;
/** Another one in each run, from the range for films. */
const CUSTOMER = `+161755501${String(Date.now() % 100).padStart(2, '0')}`;
const REASON = `قرارداد تمام شد ${RUN}`;

test.use({ baseURL: APP, viewport: PHONE });
test.describe.configure({ mode: 'serial' });

let server: ChildProcess;
let owner: Client;
let cookie = '';

test.beforeAll(async () => {
  owner = await connect('owner');
  await emptyPlatform(owner);
  const args = ['tools/local.mjs', 'tools/next.mjs', 'start', '-H', 'localhost', '-p', `${PORT}`];
  server = spawn(process.execPath, args, {
    env: {
      ...process.env,
      CRM_APP_URL: APP,
      CRM_DATABASE_URL: urls.app,
      CRM_ADMIN: 'on',
      CRM_ADMIN_DATABASE_URL: urls.platform,
      CRM_ADMIN_ADDRESSES: '127.0.0.1,::1',
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  await expect
    .poll(
      () =>
        fetch(`${APP}/api/health/live`).then(
          (r) => r.status,
          () => 0,
        ),
      { timeout: 60_000 },
    )
    .toBe(200);
  // The sign-in of our people has a test of its own. Here the session is simply there.
  cookie = newToken();
  await owner.query(
    `insert into "PlatformSession" ("staffId", "tokenHash", "provedWith", "expiresAt")
     values ($1, $2, 'passkey', now() + interval '1 hour')`,
    [await newStaff(owner, { role: 'owner' }), hashToken(cookie)],
  );
});
test.beforeEach(async ({ context }) => {
  await owner.query('update "PlatformSession" set "provedAt" = now()');
  await context.addCookies([
    {
      name: '__Secure-crm-admin',
      value: cookie,
      domain: 'localhost',
      path: '/admin',
      secure: true,
      httpOnly: true,
      sameSite: 'Strict',
    },
  ]);
});
test.afterAll(async () => {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  } else server.kill();
  await emptyPlatform(owner);
  await owner.end();
});

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const inDialog = (page: Page) => page.getByRole('alertdialog').or(page.getByRole('dialog'));
async function good(page: Page) {
  // A page arrives in pieces. Before its heading and its title are there, axe measures the skeleton.
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect(page).toHaveTitle(/./);
  await expectAccessible(page);
  await expectNoSideScroll(page);
}

for (const path of [
  'businesses',
  'businesses/new',
  'accounts',
  'plans',
  'plans/new',
  'flags',
  'announcements',
  'announcements/new',
  'settings',
  'health',
  'copies',
  'retention',
  'money',
  'money/sale',
  'disputes',
  'erasures',
  'mass',
  'mass/new',
]) {
  test(`admin page /${path} is there and accessible on a phone`, async ({ page }) => {
    await page.goto(`/admin/${path}`);
    await expect(page.getByRole('heading', { level: 1 }), path).toBeVisible();
    await good(page);
  });
}

test('a business is made for a customer, found by the number, suspended and opened', async ({
  page,
}) => {
  await page.goto('/admin/businesses/new');
  await page.getByRole('textbox', { name: 'شماره‌ی موبایل صاحب کسب‌وکار' }).fill('0912');
  await page.getByRole('textbox', { name: 'نام صاحب کسب‌وکار' }).fill('نگار');
  await page.getByRole('textbox', { name: 'نام کسب‌وکار', exact: true }).fill(BUSINESS);
  await page.getByRole('combobox').first().selectOption({ index: 1 });
  await button(page, 'ساختن کسب‌وکار').click();
  // The problem stands at the field, and what was typed is still there.
  await expect(page.getByText('یک شماره‌ی موبایل درست بنویسید', { exact: false })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'نام صاحب کسب‌وکار' })).toHaveValue('نگار');
  await page.getByRole('textbox', { name: 'شماره‌ی موبایل صاحب کسب‌وکار' }).fill(CUSTOMER);
  await button(page, 'ساختن کسب‌وکار').click();
  await expect(page.getByRole('heading', { level: 1, name: BUSINESS })).toBeVisible();
  await good(page);

  await page.goto('/admin/businesses');
  await page.getByRole('textbox', { name: 'جست‌وجو' }).fill(CUSTOMER);
  await button(page, 'جست‌وجو').click();
  await expect(page.getByRole('heading', { level: 1, name: BUSINESS })).toBeVisible();
  // The number is in no address.
  expect(page.url()).not.toContain(CUSTOMER.slice(-6));

  await button(page, 'معلق کردن').click();
  await expect(inDialog(page).getByText('اطلاعات پاک نمی‌شود', { exact: false })).toBeVisible();
  await inDialog(page).getByRole('textbox', { name: 'دلیل' }).fill(REASON);
  await inDialog(page).getByRole('button', { name: 'معلق کردن' }).click();
  await expect(page.getByText('کسی به این کسب‌وکار دسترسی ندارد.', { exact: false })).toBeVisible();
  await expect(page.getByText(REASON).first()).toBeVisible();
  await good(page);
  await button(page, 'باز کردن').click();
  await inDialog(page).getByRole('textbox', { name: 'دلیل' }).fill(REASON);
  await inDialog(page).getByRole('button', { name: 'باز کردن' }).click();
  await expect(button(page, 'معلق کردن')).toBeVisible();
});

test('an announcement: draft, preview, publish, withdraw', async ({ page }) => {
  await page.goto('/admin/announcements/new');
  await page.getByRole('textbox', { name: 'عنوان فارسی' }).fill(`خبر ${RUN}`);
  await page.getByRole('textbox', { name: 'متن فارسی' }).fill('جمعه شب کوتاه قطع می‌شویم.');
  await page.getByRole('textbox', { name: 'عنوان انگلیسی' }).fill(`News ${RUN}`);
  await page.getByRole('textbox', { name: 'متن انگلیسی' }).fill('A short break on Friday night.');
  await button(page, 'ذخیره‌ی پیش‌نویس').click();
  await expect(page.getByRole('heading', { level: 1, name: `خبر ${RUN}` })).toBeVisible();
  await expect(page.getByText('A short break on Friday night.').first()).toBeVisible();
  await good(page);
  await button(page, 'انتشار').click();
  await inDialog(page).getByRole('button', { name: 'انتشار' }).click();
  await expect(page.getByText('در حال نمایش')).toBeVisible();
  await expect(inDialog(page)).toHaveCount(0);
  await button(page, 'برداشتن اطلاعیه').click();
  await inDialog(page).getByRole('button', { name: 'برداشتن اطلاعیه' }).click();
  await expect(page.getByText('برداشته‌شده')).toBeVisible();
});

test('a mass action shows the number first and begins only with it', async ({ page }) => {
  await page.goto('/admin/mass/new?kind=business.limits');
  await button(page, 'نمایش تعداد').click();
  await expect(page).toHaveURL(/kind=business\.limits/);
  await page.getByRole('textbox', { name: 'عدد جدا' }).fill('۵۰');
  await page.getByRole('textbox', { name: 'دلیل' }).fill(REASON);
  const typed = page.locator('input[name="typed"]');
  await typed.fill('0');
  await page.getByRole('button', { name: /^شروع برای/ }).click();
  await expect(
    page.getByText('این عدد با تعداد کسب‌وکارها یکی نیست', { exact: false }),
  ).toBeVisible();
  await good(page);
  const { rows } = await owner.query('select count(*)::int as n from "MassAction"');
  expect(rows[0].n).toBe(0);
});

test.describe('operations', () => {
  test.beforeAll(async () => {
    const [business] = (await newBusinesses(owner, 1)) as [string];
    const boss = await newMember(owner, business, { role: 'owner' });
    await owner.query('truncate "OperationIncident", "OperationError"');
    await owner.query(`
    insert into "OperationReport" ("kind", "ok", "scope", "reason", "data") values
      ('backup', true, 'test', null, '{"bytes": 5242880, "seconds": 12}'),
      ('drill', false, 'live', 'checksum', '{}')`);
    await owner.query(
      `insert into "OperationIncident" ("key", "data") values ('drill_failed', '{}')`,
    );
    await owner.query('begin');
    await owner.query(`select set_config('app.tenant_id', $1, true)`, [business]);
    await owner.query(
      `insert into "BusinessSignal" ("businessId", "kind", "day", "data") values ($1, 'health', now(), $2)`,
      [
        business,
        {
          colour: 'red',
          reasons: ['nobody_active'],
          activeDays: 0,
          answered: 0,
          waiting: 7,
          approvals: 0,
        },
      ],
    );
    await owner.query('alter table "ErasureRequest" disable trigger user');
    await owner.query(
      `insert into "ErasureRequest" ("businessId", "requestedBy", "readyAt")
     values ($1, $2, now() + interval '30 days')`,
      [business, boss],
    );
    await owner.query('alter table "ErasureRequest" enable trigger user');
    await owner.query('commit');
  });
  const pages = {
    health: 'آزمون بازیابی شکست خورد. نسخه را سالم فرض نکنید',
    copies: 'فقط آزمون ساختگی',
    retention: 'یک هفته کسی وارد نشده',
    erasures: 'منتظر بررسی',
  };
  for (const [path, text] of Object.entries(pages)) {
    for (const theme of ['light', 'dark'])
      for (const width of [360, 1440]) {
        test(`${path} at ${width} in ${theme}`, async ({ page, context }) => {
          await choose(context, APP, { theme });
          await page.setViewportSize({ width, height: width === 360 ? 740 : 900 });
          await page.goto(`/admin/${path}`);
          await expect(page.getByText(text).first()).toBeVisible();
          await good(page);
          await page.screenshot({
            path: `test-results/look/admin-${path}-${width}-${theme}.png`,
            fullPage: true,
          });
        });
      }
  }
  test('only one person has accepted the erasure request', async ({ page, context }) => {
    await choose(context, APP, { theme: 'dark' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/admin/erasures');
    await expect(page.getByText(pages.erasures).first()).toBeVisible();
    // Only one person of the platform is here, so nobody else could agree.
    await button(page, 'پذیرفتن درخواست حذف').first().click();
    await inDialog(page).getByRole('button', { name: 'پذیرفتن درخواست حذف' }).click();
    await expect(page.getByText('پذیرفته شده').first()).toBeVisible();
  });
});

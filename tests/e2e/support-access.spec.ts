import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { expect, test, type Browser, type Page } from '@playwright/test';
import type { Client } from 'pg';
import { hashToken, newToken } from '../../src/lib/accounts/token';
import { connect, urls } from '../support/database';
import { emptyPlatform, newStaff } from '../support/platform';
import { choose, expectAccessible, expectNoSideScroll, PHONE } from './support';

// A server of its own on the test database, because our people are made and removed here. The code
// of the owner of the business is only in the output of this server.
const PORT = 3134;
const APP = `http://localhost:${PORT}`;
const RUN = String(Date.now()).slice(-6);
const BUSINESS = `کلینیک ${RUN}`;
/** Another one in each run, from the range for films. */
const OWNER = `+130555501${40 + (Date.now() % 50)}`;
const REASON = `همکار تازه نمی‌تواند وارد شود ${RUN}`;

test.use({ baseURL: APP, viewport: PHONE });
test.describe.configure({ mode: 'serial' });

let server: ChildProcess;
let output = '';
let owner: Client;
let boss: Page;
let helper: Page;

test.beforeAll(async ({ browser }) => {
  owner = await connect('owner');
  await emptyPlatform(owner);
  const args = ['tools/local.mjs', 'tools/next.mjs', 'start', '-H', 'localhost', '-p', `${PORT}`];
  server = spawn(process.execPath, args, {
    env: {
      ...process.env,
      CRM_APP_URL: APP,
      CRM_SMS: 'log',
      CRM_DATABASE_URL: urls.app,
      CRM_ADMIN: 'on',
      CRM_ADMIN_DATABASE_URL: urls.platform,
      CRM_ADMIN_ADDRESSES: '127.0.0.1,::1',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  server.stdout!.on('data', (chunk: Buffer) => (output += chunk.toString()));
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
  boss = await visitor(browser);
  helper = await visitor(browser);
  // The sign-in of our people has a test of its own. Here the session is simply there.
  const token = newToken();
  await owner.query(
    `insert into "PlatformSession" ("staffId", "tokenHash", "provedWith", "expiresAt")
     values ($1, $2, 'passkey', now() + interval '1 hour')`,
    [await newStaff(owner, { role: 'owner' }), hashToken(token)],
  );
  await helper.context().addCookies([
    {
      name: '__Secure-crm-admin',
      value: token,
      domain: 'localhost',
      path: '/admin',
      secure: true,
      httpOnly: true,
      sameSite: 'Strict',
    },
  ]);
});
test.afterAll(async () => {
  for (const page of [boss, helper]) await page?.context().close();
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  } else server.kill();
  await emptyPlatform(owner);
  await owner.end();
});

const visitor = async (browser: Browser) =>
  (await browser.newContext({ baseURL: APP, viewport: PHONE })).newPage();
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
async function good(page: Page) {
  // A page arrives in pieces. Before its heading and its title are there, axe measures the skeleton.
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect(page).toHaveTitle(/./);
  await expectAccessible(page);
  await expectNoSideScroll(page);
}
/** The question of a dangerous button, and its yes. */
async function agree(page: Page, label: string) {
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await expectAccessible(page, '[role="alertdialog"]');
  await dialog.getByRole('button', { name: label }).click();
}

test('the owner of a business signs in and sees that nobody was here', async () => {
  await boss.goto('/signin');
  await boss.getByRole('textbox', { name: 'شماره‌ی موبایل' }).fill(OWNER);
  await button(boss, 'فرستادن کد').click();
  await expect(boss.getByRole('heading', { name: 'کد پیامک را بنویسید' })).toBeFocused();
  const codes = () => [...output.matchAll(/"signInCode":"(\d{6})"/g)].map(([, code]) => code!);
  await expect.poll(() => codes().length).toBe(1);
  await boss.getByRole('textbox', { name: 'کد ۶ رقمی' }).fill(codes()[0]!);
  await boss.getByRole('button', { name: 'ورود', exact: true }).click();
  await expect(boss).not.toHaveURL(/signin\/code/);
  await boss.goto('/signin/new-business');
  await boss.getByRole('textbox', { name: 'نام کسب‌وکار' }).fill(BUSINESS);
  await boss.getByRole('combobox', { name: 'نوع کار' }).selectOption('clinic');
  await boss.getByRole('radio', { name: /^ایران/ }).check();
  await button(boss, 'ساختن کسب‌وکار').click();
  await expect(boss).toHaveURL('/app');

  await boss.goto('/app/support-access');
  await expect(boss.getByText('هنوز بازدیدی نبوده')).toBeVisible();
  await good(boss);
});

test('support asks, and what was typed stays after a problem', async () => {
  await helper.goto('/admin/support');
  await good(helper);
  await helper.getByRole('link', { name: 'درخواست دسترسی' }).click();
  await helper.getByRole('textbox', { name: 'نام یا شناسه‌ی کسب‌وکار' }).fill(RUN);
  await button(helper, 'پیدا کن').click();
  await helper.getByRole('link', { name: `انتخاب ${BUSINESS}` }).click();
  await expect(helper.getByText(`کسب‌وکار: ${BUSINESS}`)).toBeVisible();
  const reason = helper.getByRole('textbox', { name: 'چرا لازم است؟' });
  await reason.fill('ab');
  await button(helper, 'فرستادن درخواست').click();
  await expect(helper.getByText('دلیل را در چند کلمه بنویسید')).toBeVisible();
  await expect(reason).toHaveValue('ab');
  await good(helper);
  await reason.fill(REASON);
  await helper.getByRole('radio', { name: /^دیدن و تغییر/ }).check();
  await button(helper, 'فرستادن درخواست').click();
  await expect(helper).toHaveURL('/admin/support');
  await expect(helper.getByText('منتظر جواب صاحب کسب‌وکار', { exact: false })).toBeVisible();
});

test('the owner gives less than was asked for, and everybody sees the line', async () => {
  await boss.goto('/app/support-access');
  await expect(boss.getByText(REASON)).toBeVisible();
  await good(boss);
  await boss.getByRole('combobox', { name: 'تا چند ساعت باز باشد؟' }).first().selectOption('1');
  await button(boss, 'اجازه می‌دهم').click();
  const line = boss.getByRole('region', { name: 'دسترسی باز پشتیبانی' });
  await expect(line).toContainText('می‌تواند این کسب‌وکار را ببیند.');
  await boss.goto('/app');
  await expect(line).toBeVisible();
  await good(boss);
});

test('support is inside a clear frame, until the owner ends it', async () => {
  await helper.goto('/admin/support');
  await helper.getByRole('link', { name: `ورود به ${BUSINESS}` }).click();
  await expect(helper.getByRole('heading', { level: 1, name: BUSINESS })).toBeVisible();
  await expect(helper.getByText('داخل کسب‌وکار یک مشتری هستید')).toBeVisible();
  await expect(helper.getByText('فقط دیدن')).toBeVisible();
  await good(helper);

  await button(boss, /^بستن دسترسی/).click();
  await agree(boss, 'بستن دسترسی');
  // While the question is open, the page behind it is hidden from getByRole(), so the line would
  // seem to be gone before anything has happened.
  await expect(boss.getByRole('alertdialog')).toHaveCount(0);
  await expect(boss.getByRole('region', { name: 'دسترسی باز پشتیبانی' })).toHaveCount(0);
  await helper.reload();
  await expect(helper.getByRole('heading', { name: 'این دسترسی باز نیست' })).toBeVisible();
  await good(helper);
});

test('the owner reads all of it afterwards', async ({ browser }) => {
  await boss.goto('/app/support-access');
  await expect(boss.getByText('مشخصات کسب‌وکار، پلن و بخش‌ها را دید')).toBeVisible();
  await boss.goto('/app/audit');
  await good(boss);
  const list = boss.getByRole('list', { name: 'کارهای انجام‌شده، تازه‌ترین اول' });
  await expect(list.getByRole('listitem').first()).toContainText('دسترسی پشتیبانی بسته شد');
  await boss.getByRole('combobox', { name: 'نوع کار' }).selectOption('business');
  await button(boss, 'نشان بده').click();
  await expect(boss).toHaveURL(/kind=business/);
  await expect(list).not.toContainText('پشتیبانی');
  await expect(list).toContainText('کسب‌وکار ساخته شد');
  await list.getByText('جزئیات').first().click();
  await good(boss);

  for (const place of ['support', 'support/new', 'security', 'audit']) {
    await helper.goto(`/admin/${place}`);
    await expect(helper.getByRole('heading', { level: 1 })).toBeVisible();
    await good(helper);
  }
  await choose(boss.context(), APP, { theme: 'dark', locale: 'en' });
  for (const place of ['support-access', 'audit']) {
    await boss.goto(`/app/${place}`);
    await good(boss);
  }
  const stranger = await visitor(browser);
  expect((await stranger.goto('/admin/audit'))?.status()).toBe(404);
  await stranger.context().close();
});

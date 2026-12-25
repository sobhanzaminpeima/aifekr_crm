import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import type { Client } from 'pg';
import { hashToken, newToken } from '../../src/lib/accounts/token';
import { authenticatorCode } from '../../src/lib/credentials/authenticator';
import { connect, urls } from '../support/database';
import { emptyPlatform, newStaff } from '../support/platform';
import { expectAccessible, expectNoSideScroll, PHONE } from './support';

// A server of its own on the test database: the people of /admin are made and removed here, and the
// development database must keep its own. "localhost" and not 127.0.0.1: a passkey belongs to a name.
const PORT = 3115;
const APP = `http://localhost:${PORT}`;
const PASSWORD = 'seven green boats at noon';

test.use({ baseURL: APP, viewport: PHONE });
test.describe.configure({ mode: 'serial' });

let server: ChildProcess;
let owner: Client;
let link = '';
let login = '';
let secret = '';
let recovery: string[] = [];

const clean = async () => {
  await emptyPlatform(owner);
  await owner.query('truncate "PlatformRateCount", "PlatformDataKey"');
};

test.beforeAll(async () => {
  owner = await connect('owner');
  await clean();
  const id = await newStaff(owner, { role: 'owner' });
  login = (await owner.query('select "login" from "PlatformStaff" where "id" = $1', [id])).rows[0]
    .login;
  const token = newToken();
  await owner.query(
    `insert into "PlatformStep" ("tokenHash", "purpose", "staffId", "expiresAt")
     values ($1, 'setup', $2, now() + interval '1 hour')`,
    [hashToken(token), id],
  );
  link = `${APP}/admin/signin/setup#${token}`;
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
});
test.afterAll(async () => {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  } else server.kill();
  await clean();
  await owner.end();
});

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const field = (page: Page, name: string) => page.getByRole('textbox', { name });
async function good(page: Page) {
  // A page arrives in pieces. Before its heading and its title are there, axe measures the skeleton.
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect(page).toHaveTitle(/./);
  await expectAccessible(page);
  await expectNoSideScroll(page);
}
/** Each code counts once, so the test does not wait for the next one. */
async function code() {
  await owner.query('update "PlatformAuthenticator" set "lastUsedStep" = null');
  return authenticatorCode(secret, new Date());
}
async function setPassword(page: Page) {
  await page.getByLabel('رمز تازه', { exact: true }).fill(PASSWORD);
  await page.getByLabel('تکرار رمز تازه').fill(PASSWORD);
  await button(page, 'ادامه').click();
}
/** Until the codes are on the page. Returns the key and the codes. */
async function finishSetup(page: Page) {
  const key = page.locator('p.font-mono').first();
  await expect(key).toBeVisible();
  const made = (await key.innerText()).replaceAll(/\s/g, '');
  await good(page);
  await field(page, 'کد ۶ رقمی برنامه').fill(authenticatorCode(made, new Date()));
  await button(page, 'تأیید و ورود').click();
  await expect(
    page.getByRole('heading', { name: 'این کدها را همین حالا نگه دارید' }),
  ).toBeFocused();
  const codes = await page.locator('ol.font-mono li').allInnerTexts();
  expect(codes).toHaveLength(10);
  return { made, codes };
}
async function signIn(page: Page) {
  await page.goto('/admin/signin');
  await field(page, 'نام ورود').fill(login);
  await page.getByLabel('رمز', { exact: true }).fill(PASSWORD);
  await button(page, 'ادامه').click();
  await expect(page).toHaveURL('/admin/signin/second');
  await field(page, 'کد برنامه یا کد بازیابی').fill(await code());
  await button(page, 'ادامه').click();
  await expect(page).toHaveURL('/admin');
}

test('the setup link: a password, a second step, the codes once, and then it is over', async ({
  page,
}) => {
  await page.goto(link);
  await good(page);
  await button(page, 'شروع').click();
  await expect(page.getByText(login)).toBeVisible();
  await good(page);
  await setPassword(page);
  ({ made: secret, codes: recovery } = await finishSetup(page));
  await good(page);
  await button(page, 'نگه داشتم، ورود به مدیریت').click();
  await expect(page).toHaveURL('/admin');
  await good(page);

  await page.goto('/admin/signin/setup');
  await expect(page.getByRole('heading', { name: 'این پیوند کار نمی‌کند' })).toBeVisible();
  await good(page);
});

test('the sign-in, with one answer for a wrong name and a wrong password', async ({ page }) => {
  await page.goto('/admin/signin');
  await good(page);
  for (const name of [login, 'nobody.here']) {
    await field(page, 'نام ورود').fill(name);
    await page.getByLabel('رمز', { exact: true }).fill('not the right words');
    await button(page, 'ادامه').click();
    await expect(page.getByText('نام ورود یا رمز درست نیست.')).toBeVisible();
  }
  // Without a session there is no page.
  expect((await page.goto('/admin/staff'))?.status()).toBe(404);
  await signIn(page);
  await page.goto('/admin/signin/emergency');
  await expect(page).toHaveURL('/admin');
});

test('a colleague is invited, and the filled form is there after the proof', async ({
  page,
  browser,
}) => {
  await signIn(page);
  await owner.query(`update "PlatformSession" set "provedAt" = now() - interval '6 minutes'`);
  await page.goto('/admin/staff/invite');
  await good(page);
  await field(page, 'نام').first().fill('همکار آزمایشی');
  await field(page, 'نام ورود').fill('test.colleague');
  await button(page, 'ساختن پیوند دعوت').click();
  await expect(page).toHaveURL(/\/admin\/prove\?next=/);
  await good(page);
  // A recovery code proves it too.
  await field(page, 'کد برنامه یا کد بازیابی').fill(recovery[0]!);
  await button(page, 'تأیید').click();
  await expect(page).toHaveURL('/admin/staff/invite');
  await expect(field(page, 'نام ورود')).toHaveValue('test.colleague');
  await button(page, 'ساختن پیوند دعوت').click();
  const invitation = await page.getByTestId('setup-link').innerText();
  await good(page);

  const other = await browser.newContext({ viewport: PHONE, baseURL: APP });
  const colleague = await other.newPage();
  await colleague.goto(invitation);
  await button(colleague, 'شروع').click();
  await setPassword(colleague);
  await finishSetup(colleague);
  await button(colleague, 'نگه داشتم، ورود به مدیریت').click();
  await expect(colleague).toHaveURL('/admin');
  // Support sees neither the staff nor a way to become an owner.
  await colleague.goto('/admin/staff');
  await expect(colleague).toHaveURL('/admin/no-access');

  // The new colleague is the second person, so a new owner needs that yes.
  await page.goto('/admin/staff');
  await good(page);
  await page.getByRole('link', { name: 'همکار آزمایشی' }).click();
  await expect(page.getByRole('heading', { name: 'همکار آزمایشی' })).toBeVisible();
  await good(page);
  await field(page, 'دلیل').fill('دو صاحب لازم داریم');
  await button(page, 'فرستادن درخواست تأیید').click();
  await expect(page.getByText('درخواست شما منتظر جواب نفر دوم است.')).toBeVisible();
  await colleague.goto('/admin/approvals');
  await expect(colleague.getByText('دو صاحب لازم داریم')).toBeVisible();
  await good(colleague);
  await colleague.getByRole('button', { name: /^رد می‌کنم/ }).click();
  await expect(colleague.getByText('رد شد')).toBeVisible();

  // Closed at once.
  await page.reload();
  await button(page, 'بستن حساب').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'بستن حساب' }).click();
  await expect(page.getByText('حساب بسته شد.')).toBeVisible();
  expect((await colleague.goto('/admin'))?.status()).toBe(404);
  await other.close();
});

test('the own account and the emergency account', async ({ page }) => {
  await signIn(page);
  for (const path of [
    '',
    '/password',
    '/passkeys',
    '/authenticator',
    '/codes',
    '/sessions',
    '/alerts',
  ]) {
    await page.goto(`/admin/me${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await good(page);
  }
  await page.goto('/admin/staff/emergency');
  await field(page, 'نام ورود').fill('red-button');
  await button(page, 'ساختن حساب اضطراری').click();
  await expect(page.getByText('red-button').first()).toBeVisible();
  const codes = await page.locator('ol.font-mono li').allInnerTexts();
  expect(codes).toHaveLength(10);
  await good(page);
  await button(page, 'نگه داشتم، ادامه').click();
  await page.getByRole('button', { name: 'خروج از مدیریت' }).click();
  await expect(page).toHaveURL('/admin/signin');

  await page.getByRole('link', { name: 'ورود با حساب اضطراری' }).click();
  await expect(page).toHaveURL('/admin/signin/emergency');
  await expect(field(page, 'یکی از کدهای این حساب')).toBeVisible();
  await good(page);
  await field(page, 'نام ورود').fill('red-button');
  await field(page, 'یکی از کدهای این حساب').fill(codes[0]!);
  await button(page, 'ادامه').click();
  await expect(page).toHaveURL('/admin');
  await expect(page.getByText('با حساب اضطراری وارد شده‌اید', { exact: false })).toBeVisible();
  await good(page);
});

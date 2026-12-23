import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { choose, DESKTOP, expectAccessible, expectNoSideScroll, PHONE } from './support';

// A server of its own, because the code is only in its output. It needs the data of
// `npm run db:seed`: the first number is in two businesses, the second in one.
const PORT = 3112;
const APP = `http://127.0.0.1:${PORT}`;
const TWO_BUSINESSES = '۰۹۱۲۱۲۳۴۵۶۷';
const ONE_BUSINESS = '+12025550123';
/** In no business. Another one in each run, from the range for films, so that runs do not add up. */
const NO_BUSINESS = `+1 (212) 555-01${String(Date.now() % 100).padStart(2, '0')}`;

test.use({ baseURL: APP, viewport: PHONE });
test.describe.configure({ mode: 'serial' });

let server: ChildProcess;
let output = '';
let address = 0;

test.beforeAll(async () => {
  const args = ['tools/local.mjs', 'tools/next.mjs', 'start', '-H', '127.0.0.1', '-p', `${PORT}`];
  server = spawn(process.execPath, args, {
    env: { ...process.env, CRM_APP_URL: APP, CRM_SMS: 'log' },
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
});
test.afterAll(() => {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  } else server.kill();
});
// Each test is another visitor. Otherwise a second run within a minute would have to wait.
test.beforeEach(async ({ context }) => {
  const run = Date.now() % 250;
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': `198.18.${run}.${++address}` });
});

const codes = () => [...output.matchAll(/"signInCode":"(\d{6})"/g)].map(([, code]) => code!);
const persian = (digits: string) => digits.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]!);

async function askForCode(page: Page, phone: string) {
  const before = codes().length;
  await page.getByRole('textbox', { name: 'شماره‌ی موبایل' }).fill(phone);
  await page.getByRole('button', { name: 'فرستادن کد' }).click();
  await expect(page.getByRole('heading', { name: 'کد پیامک را بنویسید' })).toBeFocused();
  await expect.poll(() => codes().length).toBe(before + 1);
  return codes().at(-1)!;
}
const codeField = (page: Page) => page.getByRole('textbox', { name: 'کد ۶ رقمی' });
const enter = (page: Page) => page.getByRole('button', { name: 'ورود', exact: true }).click();

test('with two businesses: number, code, choice, business, sign-out', async ({ page, context }) => {
  await page.goto('/app?from=test');
  await expect(page).toHaveURL('/signin?next=%2Fapp%3Ffrom%3Dtest');
  await expectAccessible(page);
  await expectNoSideScroll(page);

  const code = await askForCode(page, TWO_BUSINESSES);
  await expect(codeField(page)).toHaveAttribute('autocomplete', 'one-time-code');
  await expectAccessible(page);
  await expectNoSideScroll(page);
  await codeField(page).fill(persian(code));
  await enter(page);

  await expect(page.getByRole('heading', { name: 'کجا کار می‌کنید؟' })).toBeVisible();
  await expectAccessible(page);
  await expectNoSideScroll(page);
  await page.getByRole('button', { name: /فروشگاه نمونه بهار/ }).click();
  await expect(page).toHaveURL('/app?from=test');
  await expect(page.getByRole('banner')).toContainText('فروشگاه نمونه بهار');
  await expectAccessible(page);
  await expectNoSideScroll(page);

  const session = (await context.cookies()).find(({ name }) => name === '__Host-crm-session')!;
  expect(session).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' });
  expect(await page.evaluate(() => document.cookie)).not.toContain('session');

  await page.getByRole('button', { name: 'حساب شما' }).click();
  await page.getByRole('menuitem', { name: 'خروج از حساب' }).click();
  await expect(page).toHaveURL('/signin');
  // The copy of a cookie is worth nothing after the sign-out.
  await context.addCookies([{ ...session, url: undefined }]);
  await page.goto('/app');
  await expect(page).toHaveURL('/signin');
});

test('with one business there is nothing to choose', async ({ page }) => {
  await page.goto('/signin');
  const code = await askForCode(page, ONE_BUSINESS);
  await codeField(page).fill(code);
  await enter(page);
  await expect(page).toHaveURL('/app');
  await expect(page.getByRole('banner')).toContainText('Example Studio');
});

test('without a business: a clear page', async ({ page }) => {
  await page.goto('/signin?next=//evil.example');
  const code = await askForCode(page, NO_BUSINESS);
  await codeField(page).fill(code);
  await enter(page);
  await expect(page.getByRole('heading', { name: 'هنوز عضو کسب‌وکاری نیستید' })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'خروج از حساب' }).click();
  await expect(page).toHaveURL('/signin');
});

test('five wrong codes, then a new one', async ({ page }) => {
  await page.goto('/signin');
  const code = await askForCode(page, NO_BUSINESS);
  const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
  for (const left of ['۴', '۳', '۲', '۱']) {
    await codeField(page).fill(wrong);
    await enter(page);
    await expect(page.getByText(`${left} بار دیگر می‌توانید امتحان کنید`)).toBeVisible();
  }
  await enter(page);
  await expect(page.getByRole('heading', { name: 'کد چند بار اشتباه بود' })).toBeVisible();
  await expect(codeField(page)).toHaveCount(0);
  await expectAccessible(page);
  // Not an own page state: it is the same after a reload.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'کد چند بار اشتباه بود' })).toBeVisible();
});

test('a wrong number is explained in the field', async ({ page }) => {
  await page.goto('/signin');
  await page.getByRole('textbox', { name: 'شماره‌ی موبایل' }).fill('0912');
  await page.getByRole('button', { name: 'فرستادن کد' }).click();
  await expect(page.getByText('شماره درست نیست. مثل')).toBeVisible();
  await expect(page).toHaveURL('/signin');
});

for (const theme of ['light', 'dark']) {
  test(`${theme} on a wide screen, in English`, async ({ page, context }) => {
    await choose(context, APP, { theme, locale: 'en' });
    await page.setViewportSize(DESKTOP);
    await page.goto('/signin');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await expectAccessible(page);
    await expectNoSideScroll(page);
  });
}

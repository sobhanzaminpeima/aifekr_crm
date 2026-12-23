import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { DESKTOP, expectAccessible, expectNoSideScroll, PHONE } from './support';

// A server of its own, because the codes are only in its output. "localhost" and not 127.0.0.1:
// a passkey belongs to a name. It needs the data of `npm run db:seed`.
const PORT = 3114;
const APP = `http://localhost:${PORT}`;
/** In one business of the example data. The test leaves its account as it was. */
const PERSON = '+12025550123';
/** From the range for films, for the change that is cancelled again. */
const NEXT = `+1 (212) 555-01${String(20 + (Date.now() % 80)).padStart(2, '0')}`;

test.use({ baseURL: APP, viewport: PHONE });
test.describe.configure({ mode: 'serial' });

let server: ChildProcess;
let output = '';
let address = 0;

test.beforeAll(async () => {
  const args = ['tools/local.mjs', 'tools/next.mjs', 'start', '-H', 'localhost', '-p', `${PORT}`];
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
test.beforeEach(async ({ context }) => {
  const run = Date.now() % 250;
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': `198.19.${run}.${++address}` });
});

const codes = () => [...output.matchAll(/"signInCode":"(\d{6})"/g)].map(([, code]) => code!);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function good(page: Page) {
  await expectAccessible(page);
  await expectNoSideScroll(page);
}
async function askForCode(page: Page) {
  const before = codes().length;
  await page.goto('/signin');
  await page.getByRole('textbox', { name: 'شماره‌ی موبایل' }).fill(PERSON);
  await button(page, 'فرستادن کد').click();
  await expect.poll(() => codes().length).toBe(before + 1);
  await page.getByRole('textbox', { name: 'کد ۶ رقمی' }).fill(codes().at(-1)!);
  await button(page, 'ورود').click();
}

test('the other ways of the sign-in, and one answer for a wrong password', async ({ page }) => {
  await page.goto('/signin');
  await page.getByRole('link', { name: 'ورود با رمز' }).click();
  await expect(page.getByRole('heading', { name: 'ورود با رمز' })).toBeVisible();
  await good(page);
  await page.getByRole('textbox', { name: 'شماره‌ی موبایل' }).fill(NEXT);
  await page.getByLabel('رمز', { exact: true }).fill('not the right words');
  await button(page, 'ورود').click();
  await expect(page.getByText('شماره یا رمز درست نیست')).toBeVisible();
  await page.goto('/signin/passkey');
  await expect(button(page, 'استفاده از کلید عبور')).toBeVisible();
  await good(page);
  await page.goto('/signin/recover');
  await expect(page.getByRole('heading', { name: 'شماره‌تان را از دست داده‌اید؟' })).toBeVisible();
  await good(page);
});

test('a passkey: made, used as the second step and alone, and removed', async ({
  page,
  context,
}) => {
  const devtools = await context.newCDPSession(page);
  await devtools.send('WebAuthn.enable');
  await devtools.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await askForCode(page);
  await expect(page).toHaveURL('/app');

  await page.goto('/app/account/passkeys');
  await good(page);
  await page.getByRole('textbox', { name: 'نام کلید' }).fill('کلید آزمایش');
  await button(page, 'ساختن کلید').click();
  const passkey = page.getByRole('heading', { name: 'کلید آزمایش' });
  const kept = button(page, 'نگه داشتم، ادامه');
  await expect(kept.or(passkey)).toBeVisible();
  // Only the first run makes recovery codes; later this person still has them.
  if (await kept.isVisible()) {
    await expect(page.getByRole('listitem').filter({ hasText: /\d{5}/ })).toHaveCount(10);
    await good(page);
    await kept.click();
  }
  await expect(passkey).toBeVisible();

  await context.clearCookies();
  await askForCode(page);
  await expect(page.getByRole('heading', { name: 'یک مرحله‌ی دیگر' })).toBeVisible();
  await good(page);
  await page.goto('/app');
  await expect(page).toHaveURL('/signin');

  await page.goto('/signin/passkey');
  await button(page, 'استفاده از کلید عبور').click();
  await expect(page).toHaveURL('/app');
  await page.goto('/app/account/passkeys');
  await button(page, 'حذف کلید «کلید آزمایش»').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'حذف کلید' }).click();
  await expect(page.getByRole('heading', { name: 'هنوز کلید عبوری ندارید' })).toBeVisible();
});

test('the pages of the account, and a new number that is cancelled', async ({ page }) => {
  await askForCode(page);
  await expect(page).toHaveURL('/app');
  await page.getByRole('button', { name: 'حساب شما' }).click();
  await page.getByRole('menuitem', { name: 'حساب شما' }).click();
  await expect(page).toHaveURL('/app/account');
  await good(page);
  for (const place of ['password', 'authenticator', 'codes', 'sessions', 'alerts', 'phone']) {
    await page.goto(`/app/account/${place}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await good(page);
  }
  const before = codes().length;
  await page.getByRole('textbox', { name: 'شماره‌ی تازه' }).fill(NEXT);
  await button(page, 'فرستادن کد').click();
  await expect.poll(() => codes().length).toBe(before + 1);
  await page.getByRole('textbox', { name: 'کد ۶ رقمی' }).fill(codes().at(-1)!);
  await button(page, 'ثبت شماره').click();
  await expect(page.getByRole('heading', { name: 'شماره در حال عوض شدن است' })).toBeVisible();
  await good(page);
  await page.setViewportSize(DESKTOP);
  await good(page);
  await button(page, 'لغو درخواست').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'لغو درخواست' }).click();
  await expect(page.getByRole('heading', { name: 'شماره در حال عوض شدن است' })).toHaveCount(0);
});

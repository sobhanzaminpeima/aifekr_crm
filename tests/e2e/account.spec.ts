import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { authenticatorCode } from '../../src/lib/credentials/authenticator';
import { choose, DESKTOP, expectAccessible, expectNoSideScroll, PHONE } from './support';

// A server of its own, because the codes are only in its output. "localhost" and not 127.0.0.1:
// a passkey belongs to a name.
const PORT = 3114;
const APP = `http://localhost:${PORT}`;
/**
 * A new person in each run, from the range for films, with a business of its own. Not somebody of the
 * example data: a passkey that stays after a failure would close the sign-in of all other tests.
 */
const RUN = Date.now();
const AREA = ['312', '415', '503', '617'][Math.floor(RUN / 100) % 4];
const PERSON = `+1 (${AREA}) 555-01${String(RUN % 100).padStart(2, '0')}`;
/** Another new person, who connects an app and has no business. */
const APP_PERSON = `+1 (907) 555-01${String(RUN % 100).padStart(2, '0')}`;
/** From the range for films, for the change that is cancelled again. */
const NEXT = `+1 (702) 555-01${String(RUN % 100).padStart(2, '0')}`;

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
/** From one address a number gets a code only once in a minute. */
const moveOn = (context: BrowserContext) =>
  context.setExtraHTTPHeaders({ 'x-forwarded-for': `198.19.${RUN % 250}.${++address}` });
test.beforeEach(({ context }) => moveOn(context));

const codes = () => [...output.matchAll(/"signInCode":"(\d{6})"/g)].map(([, code]) => code!);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function good(page: Page) {
  await expectAccessible(page);
  await expectNoSideScroll(page);
}
async function askForCode(page: Page, phone = PERSON) {
  const before = codes().length;
  await moveOn(page.context());
  await page.goto('/signin');
  await page.getByRole('textbox', { name: 'شماره‌ی موبایل' }).fill(phone);
  await button(page, 'فرستادن کد').click();
  await expect.poll(() => codes().length).toBe(before + 1);
  await page.getByRole('textbox', { name: 'کد ۶ رقمی' }).fill(codes().at(-1)!);
  await button(page, 'ورود').click();
}

async function makeBusiness(page: Page) {
  await expect(page).toHaveURL('/signin/new-business');
  await page.getByRole('textbox', { name: 'نام کسب‌وکار' }).fill('آزمایش حساب');
  await page.getByRole('combobox', { name: 'نوع کار' }).selectOption('instagram_shop');
  await page.getByRole('radio', { name: /^ایران/ }).check();
  await button(page, 'ساختن کسب‌وکار').click();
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
  // The account opens without a business, and its frame does not stay around the next pages.
  await page.getByRole('link', { name: 'حساب شما' }).click();
  await expect(page).toHaveURL('/app/account');
  await page.getByRole('link', { name: 'کسب‌وکارهای من' }).click();
  await makeBusiness(page);
  await expect(page).toHaveURL('/app');
  await expect(page.getByRole('banner')).toContainText('آزمایش حساب');

  await page.goto('/app/account/passkeys');
  await good(page);
  await page.getByRole('textbox', { name: 'نام کلید' }).fill('کلید آزمایش');
  await button(page, 'ساختن کلید').click();
  const passkey = page.getByRole('heading', { name: 'کلید آزمایش' });
  const kept = button(page, 'نگه داشتم، ادامه');
  // The first second factor also makes the recovery codes.
  await expect(kept).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: /\d{5}/ })).toHaveCount(10);
  await good(page);
  await kept.click();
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

test('an authenticator: a picture and a key, then the codes alone, and removed', async ({
  page,
  context,
}) => {
  await askForCode(page, APP_PERSON);
  await expect(page).toHaveURL('/signin/new-business');
  await page.goto('/app/account/authenticator');
  await button(page, 'وصل کردن برنامه').click();
  const picture = page.getByRole('img', { name: /تصویر کلید/ });
  await expect(picture).toBeVisible();
  await good(page);
  await choose(context, APP, { theme: 'dark' });
  await page.reload();
  await expect(picture.locator('rect')).toHaveCSS('fill', 'rgb(255, 255, 255)');
  await expect(picture.locator('path')).toHaveCSS('fill', 'rgb(0, 0, 0)');
  await good(page);

  const again = button(page, 'ساختن کلید دیگر');
  await expect(again).toBeVisible();
  const key = (await page.getByText(/^[A-Z2-7]{4}( [A-Z2-7]{1,4})+$/).textContent())!;
  await page
    .getByRole('textbox', { name: 'کد ۶ رقمی برنامه' })
    .fill(authenticatorCode(key.replaceAll(' ', '')));
  await button(page, 'تأیید و روشن کردن').click();
  await expect(page.getByRole('listitem').filter({ hasText: /\d{5}/ })).toHaveCount(10);
  await expect(again).toHaveCount(0);
  await good(page);
  await button(page, 'نگه داشتم، ادامه').click();
  await button(page, 'جدا کردن برنامه').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'جدا کردن برنامه' }).click();
  await expect(button(page, 'وصل کردن برنامه')).toBeVisible();
});

test('the pages of the account, and a new number that is cancelled', async ({ page }) => {
  await askForCode(page);
  await expect(page).toHaveURL('/app');
  await page.getByRole('button', { name: 'حساب شما' }).click();
  await page.getByRole('menuitem', { name: 'حساب شما' }).click();
  await expect(page).toHaveURL('/app/account');
  await expect(page.getByRole('menu')).toHaveCount(0);
  // Navigation closes the menu before the account overview finishes streaming.
  await expect(
    page.getByRole('heading', { level: 1, name: 'حساب شما', exact: true }),
  ).toBeVisible();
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

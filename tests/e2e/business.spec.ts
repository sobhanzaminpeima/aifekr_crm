import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { choose, DESKTOP, expectAccessible, expectNoSideScroll, PHONE } from './support';

// A server of its own, because the code is only in its output. It needs `npm run db:seed`: the
// second person owns one business on the professional plan.
const PORT = 3121;
const APP = `http://127.0.0.1:${PORT}`;
/** Another one in each run, from the range for films. */
const NEW_PERSON = `+1 (213) 555-01${String(Date.now() % 100).padStart(2, '0')}`;
const SEEDED_OWNER = '+12025550123';
const RUN = String(Date.now()).slice(-6);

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
test.beforeEach(async ({ context }) => {
  const run = Date.now() % 250;
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': `198.19.${run}.${++address}` });
});

const codes = () => [...output.matchAll(/"signInCode":"(\d{6})"/g)].map(([, code]) => code!);

async function signIn(page: Page, phone: string) {
  await page.goto('/signin');
  const before = codes().length;
  await page.getByRole('textbox', { name: 'شماره‌ی موبایل' }).fill(phone);
  await page.getByRole('button', { name: 'فرستادن کد' }).click();
  await expect(page.getByRole('heading', { name: 'کد پیامک را بنویسید' })).toBeFocused();
  await expect.poll(() => codes().length).toBe(before + 1);
  await page.getByRole('textbox', { name: 'کد ۶ رقمی' }).fill(codes().at(-1)!);
  await page.getByRole('button', { name: 'ورود', exact: true }).click();
  await expect(page).not.toHaveURL(/signin\/code/);
}
async function expectGood(page: Page) {
  await expectAccessible(page);
  await expectNoSideScroll(page);
}

test('a new business, from the form to its settings', async ({ page }) => {
  await signIn(page, NEW_PERSON);
  await page.goto('/signin/new-business');
  await expect(page.getByText('محل کسب‌وکار بعد از ساختن عوض نمی‌شود')).toBeVisible();
  await expectGood(page);

  // What is typed stays after an answer with problems.
  const name = page.getByRole('textbox', { name: 'نام کسب‌وکار' });
  const make = page.getByRole('button', { name: 'ساختن کسب‌وکار' });
  await name.fill(`گل‌فروشی ${RUN}`);
  await make.click();
  await expect(page.getByText('محل کسب‌وکار را انتخاب کنید.')).toBeVisible();
  await expect(name).toHaveValue(`گل‌فروشی ${RUN}`);
  await expectGood(page);

  await page.getByRole('combobox', { name: 'نوع کار' }).selectOption('instagram_shop');
  await page.getByRole('radio', { name: /^ایران/ }).check();
  await make.click();
  await expect(page).toHaveURL('/app');
  await expect(page.getByRole('banner')).toContainText(`گل‌فروشی ${RUN}`);

  await page.goto('/app/settings/business');
  await page.getByRole('textbox', { name: 'نام کسب‌وکار' }).fill(`گل‌خانه ${RUN}`);
  await page.getByRole('button', { name: 'ذخیره' }).click();
  await expect(page.getByText('مشخصات کسب‌وکار ذخیره شد.')).toBeVisible();
  await expect(page.getByRole('banner')).toContainText(`گل‌خانه ${RUN}`);
  await expectGood(page);

  await page.goto('/app/settings/plan');
  await expect(page.getByText('پلن شما: رایگان')).toBeVisible();
  // Only the title of the card: the price does not say it again.
  await expect(page.getByText('رایگان', { exact: true })).toHaveCount(1);
  await expect(page.getByText('۹۹۰٬۰۰۰ تومان')).toBeVisible();
  // Each plan with a price can be taken, and none is taken without its own page first.
  await expect(page.getByRole('link', { name: 'انتخاب پایه، ماهانه' })).toBeVisible();
  await expect(page.getByText('هنوز صورت‌حسابی ندارید', { exact: false })).toBeVisible();
  await expectGood(page);

  // The free plan has no optional part: explained, and nothing to switch.
  await page.goto('/app/settings/modules');
  await expect(page.getByText('در پلن شما نیست.')).toHaveCount(1);
  await expect(page.getByText('در پلن شما نیست.')).toBeVisible();
  await expect(page.getByRole('switch')).toHaveCount(0);
  await expectGood(page);
  await page.goto('/app/settings/branches');
  await expect(page.getByRole('heading', { name: 'این بخش خاموش است' })).toBeVisible();
  await expectGood(page);
});

test('branches and their module', async ({ page, context }) => {
  await page.setViewportSize(DESKTOP);
  await signIn(page, SEEDED_OWNER);
  await page.goto('/app/settings/branches');
  await expectGood(page);

  const [first, second] = [`شعبه ${RUN}`, `شعبه‌ی تازه ${RUN}`];
  await page.getByRole('button', { name: 'شعبه‌ی تازه', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'نام شعبه' })).toBeFocused();
  await page.getByRole('textbox', { name: 'نام شعبه' }).fill(first);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: first })).toBeVisible();

  await page.getByRole('button', { name: `تغییر نام «${first}»` }).click();
  await page.getByRole('textbox', { name: 'نام شعبه' }).fill(second);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: second })).toBeVisible();

  // The sign-in was just now, so no other proof is needed.
  await page.getByRole('button', { name: `بستن شعبه: ${second}` }).click();
  await expect(page.getByRole('alertdialog')).toContainText('پاک نمی‌شود');
  await expectAccessible(page, '[role="alertdialog"]');
  await page.getByRole('alertdialog').getByRole('button', { name: 'بستن شعبه' }).click();
  await expect(page.getByRole('heading', { name: second })).toHaveCount(0);

  const inMenu = page.getByRole('link', { name: 'شعبه‌ها' });
  await page.goto('/app/settings/modules');
  await expect(inMenu).toBeVisible();
  const branches = page.getByRole('switch', { name: 'شعبه‌ها' });
  await branches.press('Space');
  await expect(inMenu).toHaveCount(0);
  await expect(branches).not.toBeChecked();
  await expectGood(page);
  await branches.press('Space');
  await expect(inMenu).toBeVisible();

  await choose(context, APP, { theme: 'dark', locale: 'en' });
  for (const place of ['business', 'branches', 'modules', 'plan']) {
    await page.goto(`/app/settings/${place}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectGood(page);
  }
});

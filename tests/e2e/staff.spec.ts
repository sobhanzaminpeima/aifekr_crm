import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { choose, DESKTOP, expectAccessible, expectNoSideScroll, PHONE } from './support';

// A server of its own, because the code is only in its output. It needs the data of
// `npm run db:seed`: this number owns "Example Studio", which has the professional plan.
const PORT = 3132;
const APP = `http://127.0.0.1:${PORT}`;
const OWNER = '+12025550123';
const BUSINESS = 'Example Studio';
const persian = (digits: string) => digits.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]!);
/**
 * The invited person: another number in each run, from the range for films. The name belongs to the
 * number, because a later run may meet the same person again. The test closes the access at the end,
 * so runs do not fill the plan.
 */
const RUN = String(Date.now() % 100).padStart(2, '0');
const INVITED = `+130555501${RUN}`;
const NAME = `نگار ${persian(RUN)}`;
/** The number that this person asks for and then does not want. */
const NEXT = `+180855501${RUN}`;

test.use({ baseURL: APP, viewport: PHONE });
test.describe.configure({ mode: 'serial' });

let server: ChildProcess;
let output = '';
let address = 0;
let boss: Page;

test.beforeAll(async ({ browser }) => {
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
  // One sign-in for all tests of the owner, because a number gets only a few codes.
  boss = await visitor(browser);
  await signIn(boss, OWNER);
  await expect(boss).toHaveURL('/app');
});
test.afterAll(async () => {
  await boss?.context().close();
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  } else server.kill();
});

/** Somebody at another address, so that a second run within a minute does not have to wait. */
async function visitor(browser: Browser) {
  const context = await browser.newContext({
    baseURL: APP,
    viewport: PHONE,
    extraHTTPHeaders: { 'x-forwarded-for': `198.19.${Date.now() % 250}.${++address}` },
  });
  return context.newPage();
}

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
  await expect(page).not.toHaveURL(/\/signin\/code/);
}
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
async function expectGood(page: Page) {
  await expectAccessible(page);
  await expectNoSideScroll(page);
}

test('invite, accept, change the role, close the access', async ({ browser }) => {
  await boss.goto('/app/staff');
  await expect(heading(boss, 'همکاران')).toBeVisible();
  await expectGood(boss);
  await boss.getByRole('link', { name: 'دعوت همکار' }).click();
  await expect(heading(boss, 'دعوت همکار')).toBeVisible();
  await expectGood(boss);

  // After a problem everything that was typed is still there.
  await boss.getByRole('textbox', { name: 'نام همکار' }).fill(NAME);
  await boss.getByRole('textbox', { name: 'شماره‌ی موبایل همکار' }).fill('0912');
  await boss.getByRole('radio', { name: /^فروشنده/ }).check();
  await boss.getByRole('button', { name: 'ثبت دعوت' }).click();
  await expect(boss.getByText('شماره درست نیست.')).toBeVisible();
  await expect(boss.getByRole('textbox', { name: 'نام همکار' })).toHaveValue(NAME);
  await expect(boss.getByRole('radio', { name: /^فروشنده/ })).toBeChecked();
  await expectGood(boss);
  await boss.getByRole('textbox', { name: 'شماره‌ی موبایل همکار' }).fill(INVITED);
  await boss.getByRole('button', { name: 'ثبت دعوت' }).click();
  await expect(boss).toHaveURL('/app/staff');
  const waiting = boss.getByRole('table', { name: 'دعوت‌هایی که هنوز قبول نشده‌اند' });
  await expect(waiting.getByRole('row', { name: new RegExp(NAME) })).toContainText('باز است');
  await expectGood(boss);

  const guest = await visitor(browser);
  await signIn(guest, INVITED);
  await guest.goto('/invite');
  await expect(heading(guest, 'دعوت‌های شما')).toBeVisible();
  await expectGood(guest);
  await guest.getByRole('button', { name: `قبول دعوت ${BUSINESS}` }).click();
  await expect(guest).toHaveURL('/app');
  await expect(guest.getByRole('banner')).toContainText(BUSINESS);
  // A seller sees nobody, also with the address.
  await guest.goto('/app/staff');
  await expect(heading(guest, 'اجازه‌ی دیدن این بخش را ندارید')).toBeVisible();
  await expectGood(guest);

  // A change of the number that still waits when the access is closed.
  await guest.goto('/app/account/phone');
  const before = codes().length;
  await guest.getByRole('textbox', { name: 'شماره‌ی تازه' }).fill(NEXT);
  await guest.getByRole('button', { name: 'فرستادن کد' }).click();
  await expect.poll(() => codes().length).toBe(before + 1);
  await guest.getByRole('textbox', { name: 'کد ۶ رقمی' }).fill(codes().at(-1)!);
  await guest.getByRole('button', { name: 'ثبت شماره' }).click();
  await expect(heading(guest, 'شماره در حال عوض شدن است')).toBeVisible();

  await boss.goto('/app/staff');
  const people = boss.getByRole('table', { name: 'همکاران این کسب‌وکار' });
  await people.getByRole('link', { name: NAME }).click();
  await expect(heading(boss, NAME)).toBeVisible();
  await expectGood(boss);
  await boss.getByRole('radio', { name: /^پشتیبان/ }).check();
  await boss.getByRole('button', { name: 'ذخیره‌ی دسترسی' }).click();
  await expect(boss.getByText(`دسترسی ${NAME} ذخیره شد.`)).toBeVisible();
  await expect(boss.getByRole('definition').first()).toHaveText('پشتیبان');

  await boss.getByRole('button', { name: 'بستن دسترسی' }).click();
  await expect(boss.getByText('کارها فقط به یک همکار فعال دیگر می‌رسد.')).toBeVisible();
  await boss.getByRole('combobox', { name: 'کارها به چه کسی برسد؟' }).selectOption({ index: 1 });
  await boss.getByRole('button', { name: 'بستن دسترسی' }).click();
  const question = boss.getByRole('alertdialog');
  await expect(question).toContainText(NAME);
  await expectAccessible(boss, '[role="alertdialog"]');
  await question.getByRole('button', { name: 'بستن دسترسی' }).click();
  await expect(boss.getByText(`دسترسی ${NAME} بسته شد.`)).toBeVisible();
  await expect(boss.getByRole('button', { name: 'باز کردن دسترسی' })).toBeVisible();

  // The session of the guest worked in this business, so it is over.
  await guest.goto('/app');
  await expect(guest).toHaveURL('/signin');
  await guest.context().close();
});

test('somebody who was removed still sees a change of the own number, and stops it', async ({
  browser,
}) => {
  const person = await visitor(browser);
  await signIn(person, INVITED);
  await expect(person).toHaveURL('/signin/new-business');
  await expectGood(person);
  await person.getByRole('link', { name: 'حساب شما' }).click();
  await expect(person).toHaveURL('/app/account');
  await expect(person.getByRole('navigation')).toHaveCount(0);
  await expectGood(person);
  for (const page of ['password', 'authenticator', 'passkeys', 'codes', 'sessions']) {
    await person.goto(`/app/account/${page}`);
    await expect(person).toHaveURL(`/app/account/${page}`);
    await expect(person.getByRole('heading', { level: 1 })).toBeVisible();
  }
  await person.goto('/app/account/alerts');
  await expect(person.getByText(`«${BUSINESS}»`).first()).toBeVisible();
  await expectGood(person);

  await person.goto('/app/account/phone');
  const waiting = heading(person, 'شماره در حال عوض شدن است');
  await expect(waiting).toBeVisible();
  await expectGood(person);
  await person.getByRole('button', { name: 'لغو درخواست' }).click();
  await person.getByRole('alertdialog').getByRole('button', { name: 'لغو درخواست' }).click();
  await expect(waiting).toHaveCount(0);

  // Everything of a business stays closed.
  for (const page of ['', '/staff', '/roles', '/settings/business', '/settings/plan']) {
    await person.goto(`/app${page}`);
    await expect(person).toHaveURL(/\/signin\/(new-)?business$/);
  }
  await person.context().close();
});

test('the only owner is told why nothing can be closed here', async () => {
  await boss.goto('/app/staff');
  const people = boss.getByRole('table', { name: 'همکاران این کسب‌وکار' });
  await people.getByRole('row', { name: /صاحب/ }).getByRole('link').click();
  await expect(boss.getByText('این نفر تنها صاحب فعال کسب‌وکار است.')).toBeVisible();
  await expect(boss.getByRole('button', { name: 'بستن دسترسی' })).toHaveCount(0);
  await expectGood(boss);
});

test('make a role and delete it', async () => {
  const role = `سرپرست ${NAME}`;
  await boss.goto('/app/roles');
  await expect(heading(boss, 'نقش‌های ویژه')).toBeVisible();
  await expectGood(boss);
  await boss.getByRole('link', { name: 'ساختن نقش' }).click();
  await expect(heading(boss, 'ساختن نقش ویژه')).toBeVisible();
  await boss.getByRole('textbox', { name: 'نام نقش' }).fill(role);
  await boss.getByRole('button', { name: 'ذخیره‌ی نقش' }).click();
  await expect(boss.getByText('دست‌کم یک اجازه انتخاب کنید.')).toBeVisible();
  await expectGood(boss);
  await boss.getByRole('checkbox', { name: 'دیدن سفارش‌ها' }).check();
  await boss.getByRole('button', { name: 'ذخیره‌ی نقش' }).click();
  await expect(boss).toHaveURL('/app/roles');
  await boss.getByRole('link', { name: role }).click();
  await expect(boss.getByRole('checkbox', { name: 'دیدن سفارش‌ها' })).toBeChecked();
  await expectGood(boss);
  await boss.getByRole('button', { name: 'حذف نقش' }).click();
  await boss.getByRole('alertdialog').getByRole('button', { name: 'حذف نقش' }).click();
  await expect(boss).toHaveURL('/app/roles');
  await expect(boss.getByRole('link', { name: role })).toHaveCount(0);
});

test('wide and dark, in English', async () => {
  await choose(boss.context(), APP, { theme: 'dark', locale: 'en' });
  await boss.setViewportSize(DESKTOP);
  for (const [path, title] of [
    ['/app/staff', 'Staff'],
    ['/app/staff/invite', 'Invite a colleague'],
    ['/app/roles', 'Custom roles'],
    ['/invite', 'There is no invitation for you'],
  ] as const) {
    await boss.goto(path);
    await expect(heading(boss, title)).toBeVisible();
    await expectGood(boss);
  }
});

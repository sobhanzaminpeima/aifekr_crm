import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';
import { help } from '../../src/messages/fa/help';
import { choose, expectAccessible, expectNoSideScroll } from './support';

// A server as in the pilot: CRM_PILOT is on and the tools of developers are off.
const PORT = 3161;
const APP = `http://localhost:${PORT}`;
const SITE = 'http://localhost:3162';
/** In no business. Another one in each run, from the range for films. */
const NEW_PERSON = `+1 (415) 555-01${String(Date.now() % 100).padStart(2, '0')}`;
test.use({ baseURL: APP });
test.describe.configure({ mode: 'serial' });

let server: ChildProcess;
let output = '';
test.beforeAll(async () => {
  const args = ['tools/local.mjs', 'tools/next.mjs', 'start', '-H', 'localhost', '-p', `${PORT}`];
  const env: NodeJS.ProcessEnv = { ...process.env, CRM_APP_URL: APP, CRM_SMS: 'log' };
  delete env.CRM_SHOWCASE;
  server = spawn(process.execPath, args, {
    env: { ...env, CRM_PILOT: 'on' },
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
  if (process.platform === 'win32')
    spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  else server.kill();
});

const pages = ['help', 'help/start', 'help/telegram', 'help/staff', 'help/approvals', 'help/api'];
for (const path of [...pages, 'privacy', 'terms', 'status', 'signin']) {
  test(`public page /${path} on a phone and a desktop`, async ({ page, context }) => {
    for (const theme of ['light', 'dark'])
      for (const width of [360, 1440]) {
        await choose(context, APP, { theme });
        await page.setViewportSize({ width, height: width === 360 ? 740 : 900 });
        await page.goto(`/${path}`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expectNoSideScroll(page);
        await expectAccessible(page);
        await page.screenshot({
          path: `test-results/look/public-${path.replace('/', '-')}-${width}-${theme}.png`,
          fullPage: true,
        });
      }
  });
}
test('legal drafts and missing help pages', async ({ page, context }) => {
  await choose(context, APP, { theme: 'dark' });
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const path of ['privacy', 'terms']) {
    await page.goto(`/${path}`);
    await expect(page.getByText(help.legal.draft)).toBeVisible();
  }
  expect((await page.goto('/help/there-is-none'))!.status()).toBe(404);
});

test('a new person follows the help from the sign-up to the first answer', async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  // What stands in the help is what the person looks for on the screen.
  const step = (name: keyof typeof help.start.steps, ...words: string[]) => {
    for (const word of words) expect(help.start.steps[name].text).toContain(word);
  };
  await page.goto('/signin');
  await page.getByRole('link', { name: 'راهنما', exact: true }).click();
  await expect(page.getByRole('heading', { name: help.start.title })).toBeVisible();

  step('s1', 'ورود', 'شمارهٔ موبایل', 'کد پیامک');
  await page.getByRole('link', { name: 'باز کردن برنامه' }).click();
  await page.getByRole('textbox', { name: 'شماره‌ی موبایل' }).fill(NEW_PERSON);
  await page.getByRole('button', { name: 'فرستادن کد' }).click();
  await expect(page.getByRole('heading', { name: 'کد پیامک را بنویسید' })).toBeVisible();
  const codes = () => [...output.matchAll(/"signInCode":"(\d{6})"/g)].map(([, code]) => code!);
  await expect.poll(() => codes().length).toBe(1);
  await page.getByRole('textbox', { name: 'کد ۶ رقمی' }).fill(codes()[0]!);
  await page.getByRole('button', { name: 'ورود', exact: true }).click();

  step('s2', 'نام', 'نوع کار', 'محل کسب‌وکار');
  await page.getByRole('textbox', { name: 'نام کسب‌وکار' }).fill('گل‌فروشی یاس');
  await page.getByRole('combobox', { name: 'نوع کار' }).selectOption({ index: 1 });
  await page.getByRole('radio', { name: /^ایران/ }).check();
  await page.getByRole('button', { name: 'ساختن کسب‌وکار' }).click();
  await expect(page).toHaveURL('/app');

  step('s3', 'صندوق پیام‌ها', 'اتصال چت وب', 'نام کانال', 'شعبه');
  await page.getByRole('link', { name: 'صندوق پیام‌ها' }).first().click();
  await page.getByLabel('نام کانال').fill('سایت من');
  await page.getByLabel('نشانی سایت').fill(SITE);
  const branches = page.locator('select[name=branchId]');
  await branches.selectOption({ index: (await branches.locator('option').count()) - 1 });
  await page.getByRole('button', { name: 'اتصال چت وب' }).click();

  step('s4', 'کد نصب در سایت');
  await expect(page.getByText('کد نصب در سایت')).toBeVisible();
  const snippet = await page.locator('code').innerText();
  // Nothing of the tools of developers is on a server of the pilot.
  await expect(page.getByText('ثبت کانال آزمایشی')).toHaveCount(0);
  expect((await page.request.get('/showcase')).status()).toBe(404);
  const site = createServer((_request, response) => {
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    response.end(`<!doctype html><html lang="fa" dir="rtl"><body>${snippet}</body></html>`);
  });
  await new Promise<void>((resolve) => site.listen(3162, 'localhost', resolve));
  const visitor = await browser.newPage();
  try {
    step('s5', 'گفت‌وگوی آنلاین');
    await visitor.goto(SITE);
    await visitor.getByRole('button', { name: /گفت‌وگوی آنلاین/ }).click();
    await visitor.getByLabel('متن پیام').fill('امروز باز هستید؟');
    await visitor.getByRole('button', { name: 'ارسال', exact: true }).click();
    await expect(visitor.getByText(/امروز باز هستید/)).toBeVisible();

    step('s6', 'صندوق پیام‌ها', 'متن پیام', 'ارسال');
    await page.goto('/app/inbox');
    await page.getByRole('link', { name: /بازدیدکننده/ }).click();
    await page.getByLabel('متن پیام').fill('بله، تا ساعت ۸ شب.');
    await page.getByRole('button', { name: 'ارسال', exact: true }).click();
    await expect(visitor.getByText(/تا ساعت ۸ شب/)).toBeVisible({ timeout: 15_000 });
  } finally {
    await visitor.close();
    site.close();
  }
});

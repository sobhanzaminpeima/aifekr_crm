import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { messagesOf } from '../../src/messages';
import { ownServer, prepareShop } from './shop-office';
import { expectAccessible } from './support';

const { automation, billing, connect, helpers, reports } = messagesOf.fa;
const address = ownServer(3154);
const prepare = prepareShop.bind(null, address, 'growth');
const SIZES = [360, 1440].flatMap((width) => ['light', 'dark'].map((theme) => ({ width, theme })));

for (const { width, theme } of SIZES)
  test(`a plan is bought and cancelled in three steps at ${width} in ${theme}`, async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    const check = await prepare(page, context, width, theme);
    const main = page.getByRole('main');
    const button = (name: string | RegExp) => main.getByRole('button', { name });

    await page.goto('/app/settings/plan');
    await check('plan');
    await main.getByRole('link', { name: 'انتخاب حرفه‌ای، ماهانه' }).click();
    await expect(main.getByText('۲٬۴۹۰٬۰۰۰').first()).toBeVisible();
    await check('plan-choose');
    await button(billing.choose.order).click();
    await expect(page).toHaveURL(/plan\/invoice\/[\w-]{36}$/);
    await check('plan-invoice');
    // A transfer with a wrong number is taken back, and the invoice can be paid again.
    await main.getByLabel(billing.pay.code).fill('12345678');
    await button(billing.pay.report).click();
    await expect(main.getByText(billing.pay.reported)).toBeVisible();
    await check('plan-reported');
    await button(billing.pay.takeBack).click();
    await button(/^پرداخت ۲٬۴۹۰٬۰۰۰/).click();
    // The test bank streams its title after navigation. Check the destination before scanning it.
    await expect(button(billing.pay.testPaid)).toBeVisible();
    await expect(page).toHaveTitle(/\S/);
    await check('plan-bank');
    await button(billing.pay.testPaid).click();
    await expect(main.getByRole('heading', { level: 1 })).toHaveText(billing.pay.paidTitle);
    await check('plan-paid');

    await page.goto('/app/settings/plan');
    await expect(main.getByText(billing.refund.amount)).toBeVisible();
    await check('plan-refund');

    await page.goto('/app/settings/plan/credits');
    await expect(main.getByRole('heading', { level: 1 })).toBeVisible();
    await check('plan-credits');

    // One: the link. Two: the button. There is no third, and nobody is asked for a reason.
    await page.goto('/app/settings/plan');
    await main.getByRole('link', { name: billing.leave.link }).click();
    await expect(main.getByRole('heading', { level: 1 })).toHaveText(billing.leave.title);
    await check('plan-cancel');
    await button(billing.leave.do).click();
    await expect(main.getByText(billing.leave.done)).toBeVisible();
    await expect(button(billing.now.keep)).toBeVisible();
    await check('plan-cancelled');
    // The data stays within reach.
    await page.goto('/app/pilot/data');
    await expect(main.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(button(/خروجی|نسخه/).first()).toBeEnabled();
  });

for (const { width, theme } of SIZES)
  test(`automations, reports and assistants at ${width} in ${theme}`, async ({ page, context }) => {
    test.setTimeout(120_000);
    const check = await prepare(page, context, width, theme);
    const main = page.getByRole('main');
    const button = (name: string | RegExp) => main.getByRole('button', { name, exact: true });

    await page.goto('/app/automations');
    await expect(main.getByText(automation.emptyTitle)).toBeVisible();
    await check('automations-empty');
    await page.goto('/app/automations/new?from=hello');
    await check('automation-new');
    await button(automation.builder.saveNew).click();
    await expect(page).toHaveURL(/automations\/[\w-]{36}/);
    await button(automation.test).click();
    await expect(main.getByText(automation.runs.test, { exact: true }).first()).toBeVisible();
    await button(automation.on).click();
    await expect(main.getByText(automation.states.on, { exact: true }).first()).toBeVisible();
    await check('automation');

    // A question in words becomes a report that says how it was counted.
    await page.goto('/app/reports');
    await check('reports');
    await page.getByLabel(reports.ask).fill('مشتری‌های این ماه از کجا آمده‌اند؟');
    await button(reports.askDo).click();
    await expect(page).toHaveURL(/reports\/view/);
    // What somebody has asked stays out of the address.
    expect(decodeURIComponent(page.url())).not.toContain('مشتری');
    await expect(main.getByText('۱', { exact: true }).first()).toBeVisible();
    await main.locator('summary', { hasText: reports.result.howTitle }).click();
    await expect(main.getByText(reports.result.how.customers)).toBeVisible();
    await check('report');
    const coming = page.waitForEvent('download');
    await main.getByRole('link', { name: reports.file.do }).click();
    expect(readFileSync(await (await coming).path(), 'utf8')).toContain('1');
    await page.goto('/app/reports/targets');
    await page.getByLabel(reports.targets.amount).fill('۱۰٬۰۰۰٬۰۰۰');
    await button(reports.targets.save).click();
    await expect(main.getByText('۱۰٬۰۰۰٬۰۰۰').first()).toBeVisible();
    await check('targets');

    for (const name of ['leads', 'advice'] as const) {
      await page.goto(`/app/agents/${name}`);
      await expect(main.getByText(helpers[name].none)).toBeVisible();
      await check(`assistant-${name}`);
    }
    await page.goto('/app/agents/settings');
    const adviser = main.locator('section').filter({
      has: page.getByRole('heading', { name: helpers.settings.adviser, exact: true }),
    });
    await adviser.getByText(helpers.settings.on, { exact: true }).click();
    await adviser.getByRole('button', { name: helpers.settings.save }).click();
    await expect(page.getByText(helpers.settings.saved)).toBeVisible();
    await page.reload();
    await expect(adviser.getByRole('switch')).toBeChecked();
    await check('assistant-settings');
  });

test('a key is shown once, works within its scopes and dies when it is revoked', async ({
  page,
  context,
  request,
}) => {
  test.setTimeout(120_000);
  const check = await prepare(page, context, 360, 'light');
  const main = page.getByRole('main');
  await page.goto('/app/settings/api');
  await check('api');
  await main.locator('summary', { hasText: connect.keys.add }).click();
  await page.getByLabel(connect.keys.name).fill('سایت فروش');
  await page.getByLabel(connect.scopes.customers_read).check();
  await page.getByLabel(connect.scopes.customers_write).check();
  await check('api-new');
  await main.getByRole('button', { name: connect.keys.add }).click();
  const shown = main.getByText(/^crm_live_[\w-]{43}$/);
  await expect(shown).toBeVisible();
  const key = (await shown.textContent())!;
  await expectAccessible(page);
  await main.getByRole('button', { name: connect.secret.kept }).click();
  await expect(shown).toHaveCount(0);
  await page.reload();
  expect(await page.content()).not.toContain(key);
  await expect(main.getByText('سایت فروش').first()).toBeVisible();

  const Authorization = `Bearer ${key}`;
  const api = (path: string) =>
    request.get(`${address}/api/v1/${path}`, { headers: { Authorization } });
  const add = () =>
    request.post(`${address}/api/v1/customers`, {
      headers: { Authorization, 'Idempotency-Key': 'signup-10452' },
      data: { name: 'Sara' },
    });
  expect((await api('me')).status()).toBe(200);
  const [first, second] = [await add(), await add()];
  expect(first.status()).toBe(201);
  expect(await second.json()).toEqual(await first.json());
  expect((await (await api('customers')).json()).data).toHaveLength(2);
  expect((await (await api('orders')).json()).error.code).toBe('api.scope');

  await main.locator('summary', { hasText: connect.hooks.add }).click();
  await page.getByLabel(connect.hooks.url).fill('https://example.com/hook');
  await main.getByLabel(automation.events.order_paid).check();
  await main.getByRole('button', { name: connect.hooks.add }).click();
  await expect(main.getByText(/^whsec_[\w-]{43}$/)).toBeVisible();
  await main.getByRole('button', { name: connect.secret.kept }).click();
  await expect(main.getByText('https://example.com/hook')).toBeVisible();
  await check('api-full');

  await main.getByRole('button', { name: `${connect.keys.revoke}: سایت فروش` }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: connect.keys.revoke, exact: true })
    .click();
  await expect(main.getByText(connect.keys.state.revoked)).toBeVisible();
  expect((await api('me')).status()).toBe(401);
});

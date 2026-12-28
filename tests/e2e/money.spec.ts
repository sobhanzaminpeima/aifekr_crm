import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { ownServer, prepareShop } from './shop-office';
import { choose } from './support';

const address = ownServer(3153);
const prepare = prepareShop.bind(null, address, 'money');

/** Opens a part of a page that is folded. */
const unfold = async (page: Page, name: string) => {
  const summary = page.getByRole('main').locator('summary').filter({ hasText: name }).first();
  const isOpen = await summary.evaluate((one) => (one.parentElement as HTMLDetailsElement).open);
  if (!isOpen) await summary.click();
};

for (const theme of ['light', 'dark'])
  for (const width of [360, 1440])
    test(`from the quote to the paid invoice at ${width} in ${theme}`, async ({
      page,
      context,
    }) => {
      test.setTimeout(180_000);
      const check = await prepare(page, context, width, theme);
      const main = page.getByRole('main');
      const button = (name: string | RegExp) =>
        main.getByRole('button', { name, exact: typeof name === 'string' });

      for (const [name, path] of Object.entries({
        'quotes-empty': '/app/quotes',
        'invoices-empty': '/app/invoices',
        'contracts-empty': '/app/contracts',
        'cheques-empty': '/app/cheques',
        'deposits-empty': '/app/invoices/deposits',
        'assistant-empty': '/app/invoices/assistant',
        'quote-templates-empty': '/app/quotes/templates',
      })) {
        await page.goto(path);
        await check(name);
      }

      // Who writes on the paper.
      await page.goto('/app/settings/money');
      await check('setting');
      await page.getByLabel('نشانی').fill('تهران، خیابان نمونه، پلاک ۱۲');
      await button('ذخیره').click();
      await expect(main.getByText('ذخیره شد').first()).toBeVisible();

      // A quote. The sum is there while somebody still types.
      await page.goto('/app/quotes/new');
      await check('quote-who');
      await main.getByRole('link', { name: 'مشتری نمونه' }).click();
      await page.getByLabel('عنوان', { exact: true }).fill('لباس فرم کارکنان');
      await page.getByLabel('شرح').fill('مانتو فرم اداری (سایز ۳۸)');
      await page.getByLabel('تعداد').fill('۱۲');
      await page.getByLabel('قیمت واحد').fill('۱٬۹۵۰٬۰۰۰');
      await page.getByLabel('مالیات').fill('۱۰');
      await expect(main.getByText('۲۵٬۷۴۰٬۰۰۰').first()).toBeVisible();
      await check('quote-new');
      await main.locator('form button[type="submit"]').last().click();
      await expect(main.getByText('پیش‌نویس').first()).toBeVisible();
      await expect(main.getByText('۲۵٬۷۴۰٬۰۰۰').first()).toBeVisible();
      await check('quote-draft');
      await button('نهایی‌کردن این نسخه').click();
      await button('مشتری قبول کرد').click();
      await expect(main.getByText('قبول شد').first()).toBeVisible();
      await check('quote-accepted');
      const quotePath = new URL(page.url()).pathname;

      // Its invoice gets a number, and then nobody can edit it.
      await button('تبدیل به فاکتور').click();
      await expect(page).toHaveURL(/\/app\/invoices\/[\w-]{36}/);
      const invoicePath = new URL(page.url()).pathname;
      // The redirect updates the URL before the streamed invoice replaces the loading state.
      await expect(main.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(main.getByRole('link', { name: 'ویرایش', exact: true })).toBeVisible();
      await check('invoice-draft');
      await main.getByRole('link', { name: 'ویرایش', exact: true }).click();
      await expect(page).toHaveURL(/edit$/);
      await check('invoice-edit');
      await page.goto(invoicePath);
      await button('صدور فاکتور').click();
      await expect(main.getByText('منتظر پرداخت').first()).toBeVisible();
      await expect(main.getByRole('heading', { level: 1 })).toContainText('-۱');
      await expect(main.getByRole('link', { name: 'ویرایش', exact: true })).toHaveCount(0);
      const coming = page.waitForEvent('download');
      await main.getByRole('link', { name: 'دریافت PDF' }).click();
      expect(
        readFileSync(await (await coming).path())
          .subarray(0, 5)
          .toString(),
      ).toBe('%PDF-');

      // A part by hand, the rest by a link.
      await unfold(page, 'ثبت دریافت دستی');
      await page.getByLabel('مبلغ', { exact: true }).first().fill('۵٬۷۴۰٬۰۰۰');
      await button('ثبت دریافت دستی').click();
      await expect(main.getByText('بخشی پرداخت شده').first()).toBeVisible();
      await unfold(page, 'لینک پرداخت');
      await button('ساختن لینک پرداخت').click();
      const link = main
        .getByText(/\/pay\//)
        .or(main.locator('input[value*="/pay/"]'))
        .first();
      await expect(link).toBeVisible();
      await check('invoice-link');
      const said = (await link.evaluate(
        (one) => (one as HTMLInputElement).value || one.textContent,
      ))!;
      const url = /http\S+\/pay\/\S+/.exec(said)![0];
      const phone = await context.browser()!.newContext({ viewport: page.viewportSize() });
      await choose(phone, address, { theme });
      const buyer = await phone.newPage();
      await buyer.goto(url);
      await expect(buyer.getByText('۲۰٬۰۰۰٬۰۰۰')).toBeVisible();
      await check('pay', buyer);
      await buyer.getByRole('button', { name: 'پرداخت', exact: true }).click();
      await buyer.getByRole('button', { name: 'پرداخت موفق' }).click();
      await expect(buyer.getByRole('heading', { name: 'پرداخت انجام شد' })).toBeVisible();
      await check('pay-done', buyer);
      await phone.close();
      await page.goto(invoicePath);
      await expect(main.getByText('تسویه شده').first()).toBeVisible();

      // One piece comes back.
      await unfold(page, 'برگشت از فاکتور');
      await page.getByLabel(/^تعداد برگشتی/).fill('۱');
      await page.getByLabel('علت').fill('اندازه نبود');
      await check('invoice-credit');
      await button('صدور سند برگشت').click();
      await expect(main.getByText('سند برگشت').first()).toBeVisible();
      await expect(main.getByText('۲٬۱۴۵٬۰۰۰').first()).toBeVisible();
      await check('invoice-credited');

      // A second one is paid in parts, and a cheque comes for it.
      await page.goto('/app/invoices/new');
      await main.getByRole('link', { name: 'مشتری نمونه' }).click();
      await page.getByLabel('شرح').fill('خدمات دوخت');
      await page.getByLabel('قیمت واحد').fill('۴٬۰۰۰٬۰۰۰');
      await check('invoice-new');
      await main.locator('form button[type="submit"]').last().click();
      await button('صدور فاکتور').click();
      await expect(main.getByText('منتظر پرداخت').first()).toBeVisible();
      await unfold(page, 'قسط‌بندی');
      await page.getByLabel('تعداد قسط').fill('۴');
      await page.getByLabel('تاریخ اولین قسط', { exact: true }).fill('۱۴۰۶/۰۲/۰۱');
      await button('ساختن قسط‌ها').click();
      await expect(main.getByText('۱٬۰۰۰٬۰۰۰').first()).toBeVisible();
      await check('invoice-plan');
      await page.goto('/app/cheques');
      await unfold(page, 'ثبت چک');
      await page.getByLabel('شماره‌ی چک').fill('۱۰۰۲۴۵');
      await page.getByLabel('بانک و شعبه').fill('ملت، نمونه');
      await page.getByLabel('صاحب چک یا گیرنده').fill('مشتری نمونه');
      await page.getByLabel('مبلغ', { exact: true }).fill('۱٬۰۰۰٬۰۰۰');
      await page.getByLabel('تاریخ سررسید', { exact: true }).fill('۱۴۰۶/۰۱/۱۵');
      await button('ثبت چک').click();
      await expect(main.getByText('100245').first()).toBeVisible();
      await check('cheques');

      // The contract knows both sides and the amount.
      await page.goto(quotePath);
      await unfold(page, 'ذخیره به‌عنوان قالب');
      await button('ذخیره به‌عنوان قالب').click();
      await expect(page).toHaveURL(/done=template/);
      await page.goto('/app/quotes/templates');
      await expect(main.getByText('لباس فرم کارکنان')).toBeVisible();
      await page.goto('/app/contracts/new');
      await main.getByRole('link', { name: 'مشتری نمونه' }).click();
      await page.getByLabel('موضوع قرارداد').fill('دوخت لباس فرم');
      await check('contract-new');
      await main.locator('form button[type="submit"]').last().click();
      await expect(page).toHaveURL(/\/app\/contracts\/[\w-]{36}/);
      await expect(main.getByText('میان').first()).toBeVisible();
      await check('contract');
      await page.goto('/app/contracts/templates');
      await check('contract-templates');

      for (const [name, path] of Object.entries({
        quotes: '/app/quotes',
        invoices: '/app/invoices',
        contracts: '/app/contracts',
        assistant: '/app/invoices/assistant',
      })) {
        await page.goto(path);
        await check(name);
      }
    });

test('a deposit goes to its invoice after a yes', async ({ page, context }) => {
  test.setTimeout(60_000);
  const check = await prepare(page, context, 360, 'light');
  const main = page.getByRole('main');
  const button = (name: string | RegExp) => main.getByRole('button', { name });
  await page.goto('/app/invoices/new');
  await main.getByRole('link', { name: 'مشتری نمونه' }).click();
  await page.getByLabel('شرح').fill('خدمات دوخت');
  await page.getByLabel('قیمت واحد').fill('۴٬۰۰۰٬۰۰۰');
  await main.locator('form button[type="submit"]').last().click();
  await button('صدور فاکتور').click();
  await expect(main.getByText('منتظر پرداخت').first()).toBeVisible();
  const path = new URL(page.url()).pathname;
  await page.goto('/app/invoices/deposits');
  await unfold(page, 'ثبت واریزی');
  await page.getByLabel('مبلغ', { exact: true }).fill('۴٬۰۰۰٬۰۰۰');
  await main.locator('form button[type="submit"]').first().click();
  await expect(button(/^ثبت برای فاکتور/)).toBeVisible();
  await check('deposits');
  await page.goto('/app/invoices/assistant');
  await button(/^پیشنهاد ثبت/).click();
  await expect(button('تأیید و انجام')).toBeVisible();
  await check('assistant-waiting');
  await page.goto(path);
  await expect(main.getByText('منتظر پرداخت').first()).toBeVisible();
  await page.goto('/app/invoices/assistant');
  await button('تأیید و انجام').click();
  await expect(page).toHaveURL(/done=done/);
  await page.goto(path);
  await expect(main.getByText('تسویه شده').first()).toBeVisible();
});

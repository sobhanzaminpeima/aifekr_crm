import { expect, test } from '@playwright/test';
import { ownServer, prepareShop } from './shop-office';

const address = ownServer(3155);
for (const theme of ['light', 'dark'])
  for (const width of [360, 1440])
    test(`shipping zone, local label and tracking at ${width} in ${theme}`, async ({
      page,
      context,
    }) => {
      test.setTimeout(120_000);
      const check = await prepareShop(
        address,
        'shipping',
        page,
        context,
        width,
        theme,
        async (shop) => {
          await shop.goods(5);
        },
      );
      const main = page.getByRole('main');
      const button = (name: string) => main.getByRole('button', { name, exact: true });
      await page.goto('/app/orders');
      await main.getByRole('link', { name: 'منطقه‌های ارسال' }).click();
      await main.getByLabel('نام منطقه').fill('نزدیک');
      await main.getByLabel('شهرها یا محله‌ها').fill('تهران، کرج');
      await main.getByLabel('هزینه‌ی ارسال', { exact: true }).fill('۸۵۰۰۰');
      await main.locator('input[name=freeFrom]').fill('۲٬۰۰۰٬۰۰۰');
      await main.getByLabel('زمان تحویل به روز').fill('۲');
      await button('افزودن منطقه').click();
      await expect(main.getByRole('heading', { name: /نزدیک/ })).toBeVisible();
      await check('zones');

      await page.goto('/app/orders/new');
      await main.getByRole('link', { name: 'مشتری نمونه' }).click();
      await button('مانتو آوا').click();
      await main
        .locator('input[inputmode="numeric"][data-cell], table input, [role="grid"] input')
        .first()
        .fill('۱');
      await button('گذاشتن در سفارش').click();
      const method = main.getByLabel('روش تحویل');
      await method.selectOption({ label: 'نزدیک' });
      await expect(main.getByText('۱٬۰۸۵٬۰۰۰').first()).toBeVisible();
      await method.selectOption('pickup');
      await expect(main.getByText('رایگان', { exact: true })).toBeVisible();
      await method.selectOption({ label: 'نزدیک' });
      await expect(main.getByText('۱٬۰۸۵٬۰۰۰').first()).toBeVisible();
      await check('choice');
      await button('ثبت سفارش').click();
      await expect(button('تأیید بدون پرداخت')).toBeVisible();
      const path = new URL(page.url()).pathname;
      await main.getByText('ویرایش گیرنده و نشانی', { exact: true }).click();
      await main.locator('textarea[name=address]').fill('تهران، خیابان نمونه، پلاک ۱۲');
      await button('ذخیره').click();
      await expect(main.locator('p').filter({ hasText: 'خیابان نمونه' })).toBeVisible();
      await button('تأیید بدون پرداخت').click();
      await main.locator('input[name=shipmentCode]').fill('LOCAL-۸۰۰');
      await check('packing');
      await button('ساخت برچسب').click();
      await main.getByRole('link', { name: 'برچسب مرسوله' }).click();
      await expect(main.getByRole('article')).toContainText('خیابان نمونه');
      await expect(main.getByRole('img', { name: 'LOCAL-800' })).toBeVisible();
      await check('label');
      await page.emulateMedia({ media: 'print' });
      await expect(page.getByRole('navigation')).toHaveCount(0);
      await expect(main.getByRole('article')).toBeVisible();
      await page.emulateMedia({ media: 'screen' });
      await page.goto(path);
      await button('ارسال شد').click();
      await button('ثبت خروج برای تحویل').click();
      await expect(main.getByText('در مسیر تحویل', { exact: true })).toBeVisible();
      await button('تحویل شد').click();
      await expect(
        main
          .locator('ol')
          .filter({ hasText: 'در مسیر تحویل' })
          .getByText('تحویل شد', { exact: true }),
      ).toBeVisible();
      await check('history');
    });

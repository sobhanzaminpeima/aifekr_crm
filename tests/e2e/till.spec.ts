import { expect, test } from '@playwright/test';
import { ownServer, prepareShop } from './shop-office';

const address = ownServer(3194);
for (const theme of ['light', 'dark'])
  for (const width of [360, 1440])
    test(`cashier holds, splits, prints and returns at ${width} in ${theme}`, async ({
      page,
      context,
    }) => {
      test.setTimeout(120000);
      const check = await prepareShop(address, 'till', page, context, width, theme, async (a) => {
        await a.goods(2, { barcode: '12345' });
        await a.goods(1, { name: 'کیف' });
      });
      await page.goto('/app/till');
      const main = page.getByRole('main');
      const button = (name: string) => main.getByRole('button', { name, exact: true });
      await main.getByLabel('نام صندوق').fill('صندوق مرکزی');
      await main.getByLabel('موجودی آغاز شیفت').fill('۱۰۰۰۰۰');
      await check('open');
      await button('باز کردن صندوق').click();
      await main.getByLabel(/بارکد/).fill('۱۲۳۴۵');
      await button('جست‌وجو').click();
      await expect(page).toHaveURL(/q=12345|q=%/);
      await expect(button('افزودن')).toHaveCount(1);
      await button('افزودن').click();
      await main.getByRole('link', { name: 'نگه داشتن و فروش تازه' }).click();
      await main.getByRole('link', { name: /ادامه فروش/ }).click();
      await main.locator('input[name=cash]').fill('۳۰۰۰۰۰');
      await main.locator('input[name=card]').fill('۷۰۰۰۰۰');
      await check('split');
      await button('ثبت پرداخت و صدور رسید').click();
      await expect(main.getByRole('heading', { name: /رسید فروش/ })).toBeVisible();
      await check('receipt');
      await page.emulateMedia({ media: 'print' });
      await expect(main.getByRole('heading', { name: /رسید فروش/ })).toBeVisible();
      await expect(main.getByText('دفتر صندوق', { exact: true })).toBeHidden();
      await page.emulateMedia({ media: 'screen' });
      await main.locator('summary').filter({ hasText: 'ثبت مرجوعی' }).click();
      await main.getByLabel('تعداد مرجوعی').fill('۱');
      await main.getByLabel('علت مرجوعی').fill('نمونه');
      await main.locator('select[name=method]').selectOption('card');
      await check('return');
      await button('ثبت مرجوعی و بازپرداخت').click();
      await expect(
        main
          .getByText('مرجوعی', { exact: false })
          .filter({ hasText: /کارت‌خوان/ })
          .last(),
      ).toBeVisible();
      await main.getByLabel('نقد شمارش‌شده').fill('۳۹۰۰۰۰');
      await button('بستن صندوق').click();
      await expect(main.getByRole('heading', { name: 'گزارش پایان شیفت' })).toBeVisible();
      await expect(main.getByText('اختلاف شمارش با دفتر').locator('..')).toContainText('۱۰٬۰۰۰');
      await check('report');
    });

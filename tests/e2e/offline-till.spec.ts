import { expect, test } from '@playwright/test';
import { openTill } from '../../src/lib/shop/till';
import { testDatabase } from '../support/database';
import { ownServer, prepareShop } from './shop-office';

const address = ownServer(3195);
for (const theme of ['light', 'dark'])
  for (const width of [360, 1440]) {
    const count = theme === 'light' && width === 1440 ? 200 : 1;
    test(`posts ${count} offline cash sales once after reconnect at ${width} in ${theme}`, async ({
      context,
      page,
    }) => {
      test.setTimeout(count === 200 ? 540000 : 120000);
      let businessId = '',
        shiftId = '';
      const check = await prepareShop(
        address,
        'offline',
        page,
        context,
        width,
        theme,
        async (a) => {
          businessId = a.businessId;
          await a.goods(count - 1, { barcode: '12345' });
          shiftId = await a.as(a.boss, (s) =>
            openTill(s, { branchId: a.branchId, name: 'یک', cash: 0n, nonce: crypto.randomUUID() }),
          );
        },
      );
      const main = page.getByRole('main');
      const button = (name: string) => main.getByRole('button', { name, exact: true });
      await page.goto('/app/till');
      await main.getByRole('link', { name: 'صندوق بدون اینترنت' }).click();
      await button('آماده‌سازی فروش نقدی').click();
      await expect(button('افزودن')).toBeVisible();
      await main.getByLabel(/بارکد/).fill('۱۲۳۴۵');
      await context.setOffline(true);
      await expect(main.getByText(/اتصال قطع است/)).toBeVisible();
      const pending = main.getByText('در انتظار ارسال').locator('bdi');
      for (let i = 1; i <= count; i++) {
        await button('افزودن').click();
        await button('پول نقد را گرفتم').click();
        await expect(pending).toHaveText(i.toLocaleString('fa'));
      }
      await expect(button('پایان کار بدون اینترنت')).toBeDisabled();
      await page.evaluate(() => window.scrollTo(0, 0));
      await check('waiting');
      const db = testDatabase(2);
      try {
        const read = () =>
          db.withTenant({ businessId, actor: { type: 'system', id: 'test' } }, async ({ tx }) => ({
            orders: await tx.order.findMany({
              where: { shiftId },
              select: { id: true, saleKey: true, number: true, paid: true },
            }),
            payments: await tx.payment.findMany({
              select: { orderId: true, amount: true, method: true },
            }),
            entries: await tx.tillEntry.findMany({
              where: { shiftId, kind: 'sale' },
              orderBy: { position: 'asc' },
            }),
            conflicts: await tx.tillConflict.findMany(),
            stock: await tx.stockItem.findFirst(),
          }));
        expect((await read()).orders).toHaveLength(0);
        if (count === 200) {
          // Commit the first real POST, lose its acknowledgement, then restart the page.
          let dropped = false;
          await page.route('**/app/till/offline**', async (route) => {
            if (!dropped && route.request().method() === 'POST') {
              dropped = true;
              await route.fetch();
              await route.abort('failed');
            } else await route.continue();
          });
          await context.setOffline(false);
          await expect(main.getByText(/ارسال تأیید نشد/)).toBeVisible({ timeout: 30000 });
          expect((await read()).orders).toHaveLength(1);
          await expect(pending).toHaveText('۲۰۰');
          await page.reload();
          await button('ادامه و ارسال فروش‌ها').click();
        } else await context.setOffline(false);
        await expect(pending).toHaveText('۰', { timeout: count === 200 ? 360000 : 30000 });
        const data = await read();
        expect(data.orders).toHaveLength(count);
        expect(new Set(data.orders.map((o) => o.saleKey)).size).toBe(count);
        expect(data.payments).toHaveLength(count);
        const ids = new Set(data.orders.map((o) => o.id));
        expect(new Set(data.payments.map((p) => p.orderId))).toEqual(ids);
        expect(new Set(data.entries.map((e) => e.orderId))).toEqual(ids);
        expect(data.payments.every((p) => p.amount === 10000000n && p.method === 'cash')).toBe(
          true,
        );
        const positions = new Map(
          data.orders.map((o) => [o.id, Number(o.saleKey?.split(':').at(-1))]),
        );
        expect(data.entries.map((e) => positions.get(e.orderId!))).toEqual(
          Array.from({ length: count }, (_, i) => i + 1),
        );
        expect(data.entries).toHaveLength(count);
        expect(data.entries.map((e) => e.position)).toEqual(
          Array.from({ length: count }, (_, i) => i + 2),
        );
        expect(data.entries.reduce((sum, e) => sum + e.amount, 0n)).toBe(BigInt(count) * 10000000n);
        expect(data.stock?.onHand).toBe(0);
        expect(data.conflicts).toMatchObject([{ missing: 1, state: 'open' }]);
      } finally {
        await db.close();
      }
      await button('پایان کار بدون اینترنت').click();
      await expect(main.getByRole('heading', { name: 'کسری فروش‌های آفلاین' })).toBeVisible();
      await expect(main.getByText('تعداد کسری ۱', { exact: true })).toBeVisible();
      if (count === 1) await check('conflict');
      await main.getByLabel('نتیجهٔ بررسی').fill('شمارش شد');
      await button('ثبت نتیجه و بستن تعارض').click();
      await expect(main.getByRole('heading', { name: 'کسری فروش‌های آفلاین' })).toHaveCount(0);
    });
  }

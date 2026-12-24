import { expect, test, type Locator, type Page } from '@playwright/test';
import { ui } from '../../src/messages/fa/ui';
import { admin, business, shop, store, till } from '../../src/messages/preview';
import { hrefOf as areaHref, PLACE_NAMES, PLACES } from '../../src/preview/areas/names';
import { hrefOf, SCREENS, statesOf } from '../../src/preview/business/names';
import { choose, DESKTOP, expectAccessible, PHONE } from '../e2e/support';

/*
 * Tasks of somebody who sees the product for the first time, going only by what is on the screen,
 * and what the critique in docs/screens/CRITIQUE.md has mended. Answering, approving, a customer and
 * an order are counted in taps in business.spec.ts.
 */

const button = (place: Page | Locator, name: string | RegExp) =>
  place.getByRole('button', { name, exact: true });
const main = (page: Page) => page.locator('#content');
const menu = (page: Page) => page.getByRole('navigation', { name: ui.nav.main });
const boxOf = async (place: Locator) => (await place.boundingBox())!;

for (const viewport of [PHONE, DESKTOP]) {
  test.describe(`the first day at ${viewport.width} px`, () => {
    test.use({ viewport, hasTouch: true });

    test('connect Telegram', async ({ page }) => {
      const { channels } = business;
      const { name } = channels.items.telegram;
      const connect = channels.connect.replace('{name}', name);
      await page.goto(hrefOf({ screen: 'home', state: 'empty' }));
      await page.getByRole('link', { name: business.home.firstConnect }).tap();
      await button(page, connect).tap();
      await expect(page.getByRole('dialog').getByText(channels.steps.telegram[0])).toBeVisible();
      await expectAccessible(page, '[role=dialog]');
      await button(page, channels.allow).tap();
      await expect(page.getByText(channels.connected.replace('{name}', name))).toBeVisible();
      await expect(main(page).getByText(channels.on, { exact: true })).toHaveCount(1);
      await expect(button(page, connect)).toHaveCount(0);
    });

    test('add a product with sizes, then its stock', async ({ page }) => {
      const { products } = business;
      const { form } = products;
      await page.goto(hrefOf({ screen: 'products', state: 'empty' }));
      await button(main(page), products.add).tap();
      const drawer = page.getByRole('dialog');
      await expect(drawer.getByLabel(form.name)).toBeFocused();
      await button(drawer, form.save).tap();
      for (const problem of [
        form.nameProblem,
        form.priceProblem,
        form.coloursProblem,
        form.sizesProblem,
      ]) {
        await expect(drawer.getByText(problem)).toBeVisible();
      }
      await expectAccessible(page, '[role=dialog]');
      await drawer.getByLabel(form.name).fill('پیراهن نخی تابستانی');
      await drawer.getByLabel(form.price).fill('۹۸۰۰۰۰');
      await drawer.getByText(products.colours.navy, { exact: true }).tap();
      for (const size of ['۳۸', '۴۰']) await drawer.getByText(size, { exact: true }).tap();
      await button(drawer, form.save).tap();
      await expect(drawer).toHaveCount(0);
      const cells = main(page).getByRole('textbox', { name: new RegExp(products.colours.navy) });
      await expect(cells).toHaveCount(2);
      await cells.first().fill('۶');
      await button(page, ui.variants.save).tap();
      await expect(main(page).getByText(ui.variants.saved)).toBeVisible();
      await expect(cells.first()).toHaveValue('۶');
    });
  });
}

test('the sales of today are on the first page, with a way to the report', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto(hrefOf({ screen: 'home' }));
  await expect(main(page).getByText(/۱۸٬۵۰۰٬۰۰۰/)).toBeVisible();
  await page.getByRole('link', { name: business.home.toReport }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(business.screens.report);
});

// ---- What the critique has mended ----------------------------------------------------------------

test.describe('on a phone', () => {
  test.use({ viewport: PHONE });

  test('the whole first suggestion can be read without scrolling', async ({ page }) => {
    await page.goto(hrefOf({ screen: 'home' }));
    const words = await boxOf(main(page).getByText(/سلام آقای طباطبایی/));
    const bar = await boxOf(menu(page).filter({ visible: true }));
    expect(words.y + words.height).toBeLessThanOrEqual(bar.y);
  });

  test('every size of a product stands above the button, and the bar covers none', async ({
    page,
  }) => {
    await page.goto(areaHref('product'));
    const add = await boxOf(button(page, store.product.add));
    const sizes = page.getByRole('radiogroup', { name: store.product.size }).locator('label');
    for (const size of await sizes.all()) {
      const box = await boxOf(size);
      expect(box.y + box.height).toBeLessThan(add.y);
    }
  });

  test('an order that is filled in can be saved at once', async ({ page }) => {
    await page.goto(hrefOf({ screen: 'orders', id: 'new', person: 'sara' }));
    await expect(button(page, business.orders.save)).toBeInViewport({ ratio: 1 });
  });

  test('what has the focus is never behind a bar', async ({ page }) => {
    for (const path of [
      hrefOf({ screen: 'home' }),
      hrefOf({ screen: 'orders', id: 'new', person: 'sara' }),
      hrefOf({ screen: 'customers' }),
      areaHref('product'),
    ]) {
      await page.goto(path);
      for (let step = 0; step < 40; step++) {
        await page.keyboard.press('Tab');
        const covered = await page.evaluate(() => {
          const one = document.activeElement;
          if (!one || one === document.body || one.closest('.sr-only')) return undefined;
          const shown = one.matches('input.sr-only') ? one.closest('label')! : one;
          const { left, top, width, height } = shown.getBoundingClientRect();
          if (width < 2 || height < 2) return undefined;
          const on = document.elementFromPoint(left + width / 2, top + height / 2);
          return on && (shown.contains(on) || on.contains(shown))
            ? undefined
            : shown.outerHTML.slice(0, 160);
        });
        expect(covered, `${path}, Tab ${step + 1}`).toBeUndefined();
      }
    }
  });

  test('the history of a customer is short, and the rest is one tap away', async ({ page }) => {
    await page.goto(hrefOf({ screen: 'customers', id: 'maryam' }));
    const old = main(page).getByText(business.shop.log.maryam[4].text);
    await expect(old).toHaveCount(0);
    await button(page, ui.timeline.more).click();
    await expect(old).toBeVisible();
  });

  test('the names in the preview switch are whole', async ({ page }) => {
    const pages = [
      ...SCREENS.flatMap((screen) => statesOf(screen).map((state) => hrefOf({ screen, state }))),
      ...PLACE_NAMES.flatMap((place) =>
        PLACES[place].states.map((state) => areaHref(place, state)),
      ),
    ];
    // Every name once; the switch is the same on every page of an area.
    await page.goto(pages[0]!);
    for (const place of ['business', 'areas'] as const) {
      if (place === 'areas') await page.goto(areaHref('models'));
      const cut = await page.locator('[data-preview-tools] select').evaluateAll((all) =>
        (all as HTMLSelectElement[]).flatMap((select) =>
          [...select.options]
            .filter((option) => {
              select.value = option.value;
              const pen = document.createElement('canvas').getContext('2d')!;
              const style = getComputedStyle(select);
              pen.font = `${style.fontSize} ${style.fontFamily}`;
              const arrow = 20;
              const room =
                select.clientWidth -
                parseFloat(style.paddingInlineStart) -
                parseFloat(style.paddingInlineEnd) -
                arrow;
              return pen.measureText(option.label).width > room;
            })
            .map(({ label }) => label),
        ),
      );
      expect(cut).toEqual([]);
    }
  });
});

test('the preview offers no language that it does not speak, and a way back from one', async ({
  page,
  context,
  baseURL,
}) => {
  await page.setViewportSize(DESKTOP);
  const languages = page.getByRole('radio', { name: 'English' });
  for (const path of [hrefOf({ screen: 'home' }), areaHref('admin'), areaHref('signin')]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('English')).toHaveCount(0);
  }
  await choose(context, baseURL, { locale: 'en' });
  await page.goto(hrefOf({ screen: 'home' }));
  await expect(languages.or(page.getByText('English')).first()).toBeAttached();
});

test('the platform says its name once', async ({ page }) => {
  for (const viewport of [PHONE, DESKTOP]) {
    await page.setViewportSize(viewport);
    await page.goto(areaHref('admin'));
    await expect(page.getByText(admin.place).filter({ visible: true })).toHaveCount(1);
  }
});

test('on a busy day nobody has the same next step as another', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto(hrefOf({ screen: 'customers', state: 'busy' }));
  for (const [index, name] of shop.moreNames.entries()) {
    const row = page.getByRole('row').filter({ hasText: name });
    await expect(row).toContainText(business.shop.crowd[index]!.next);
  }
  const steps = business.shop.crowd.map(({ next }) => next);
  expect(new Set(steps).size).toBe(shop.moreNames.length);
});

test('till: a large catalogue is found by group and by name', async ({ page }) => {
  await page.goto(areaHref('till'));
  const goods = main(page).getByRole('list').first().getByRole('listitem');
  expect(await goods.count()).toBeGreaterThan(20);
  await button(page, till.groups.small).click();
  await expect(goods).toHaveCount(5);
  await page.getByLabel(till.search).fill('پلیسه');
  await expect(goods).toHaveCount(1);
  await expect(goods).toContainText(till.goods.pleat);
});

import { expect, test, type Locator, type Page } from '@playwright/test';
import { ui } from '../../src/messages/fa/ui';
import { groups, shop, words } from '../../src/messages/preview';
import { FRAMES, GROUPS, GROUP_STATES, groupHref } from '../../src/preview/groups/names';
import { UNDO_MS } from '../../src/preview/undo';
import { choose, DESKTOP, expectAccessible, expectNoSideScroll, PHONE } from '../e2e/support';

/** The first words of a text, up to where a page fills something in. */
const start = (text: string) => text.split('{')[0]!.trim();
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (_, name: string) => values[name]!);
const button = (place: Page | Locator, name: string) =>
  place.getByRole('button', { name, exact: true });
const pages = [
  '/preview/parts',
  ...GROUPS.map((group) => groupHref(group)),
  ...FRAMES.map((frame) => `/preview/frames/${frame}`),
];

/** Everything that a box cuts off or that stands beside the window. */
const outsideOf = (page: Page) =>
  page.evaluate(() => {
    const scrolls = (element: Element) => {
      for (let one = element.parentElement; one; one = one.parentElement) {
        if (/auto|scroll/.test(getComputedStyle(one).overflowX)) return true;
      }
      return false;
    };
    return [...document.querySelectorAll('body *')]
      .filter((one) => !one.closest('.sr-only, svg, [aria-hidden="true"]') && !scrolls(one))
      .filter((one) => {
        const { width, left, right } = one.getBoundingClientRect();
        return width > 1 && (left < -1 || right > innerWidth + 1);
      })
      .map((one) => one.outerHTML.slice(0, 160));
  });

for (const theme of ['light', 'dark']) {
  test(`every part and frame is accessible and quiet: ${theme}`, async ({
    page,
    context,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    const complaints: string[] = [];
    page.on('console', (one) => one.type() === 'error' && complaints.push(one.text()));
    page.on('pageerror', (error) => complaints.push(String(error)));
    await choose(context, baseURL, { theme });
    for (const viewport of [PHONE, DESKTOP]) {
      await page.setViewportSize(viewport);
      for (const path of pages) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 }), path).toHaveCount(1);
        await test.step(`${path} ${viewport.width}`, () => expectAccessible(page));
      }
    }
    expect(complaints).toEqual([]);
  });
}

test('no side scroll at 360 px, in every state of every part', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(PHONE);
  for (const path of [
    ...GROUPS.flatMap((group) => GROUP_STATES.map((state) => groupHref(group, state))),
    ...FRAMES.map((frame) => `/preview/frames/${frame}`),
  ]) {
    await page.goto(path);
    await expect(page.locator('#content'), path).toBeVisible();
    await expectNoSideScroll(page);
    expect(await outsideOf(page), path).toEqual([]);
  }
});

test('the states of the parts are accessible, and an error offers a way on', async ({ page }) => {
  test.setTimeout(90_000);
  for (const group of GROUPS) {
    for (const state of ['long', 'empty', 'error', 'forbidden'] as const) {
      await page.goto(groupHref(group, state));
      await test.step(`${group} ${state}`, () => expectAccessible(page));
    }
  }
  await page.goto(groupHref('customer', 'error'));
  await button(page, ui.retry).first().click();
  await expect(page.getByRole('heading', { name: shop.talks.maryam.name })).toBeVisible();
});

test('the parts also work in English, from left to right', async ({ page, context, baseURL }) => {
  await choose(context, baseURL, { locale: 'en' });
  await page.setViewportSize(PHONE);
  for (const path of pages) {
    await page.goto(path);
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expectNoSideScroll(page);
    expect(await outsideOf(page), path).toEqual([]);
  }
});

test.describe('approval slip', () => {
  const { silent, coupon, debt } = shop.slips;
  const slip = (page: Page, ask: string) =>
    page.getByRole('article').filter({ hasText: start(ask) });

  test('change the text, approve it, and take it back, by keyboard', async ({ page }) => {
    await page.goto(groupHref('decisions'));
    const one = slip(page, silent.ask).first();
    await button(one, ui.slip.edit).focus();
    await page.keyboard.press('Enter');
    const field = one.getByRole('textbox');
    await expect(field).toBeFocused();
    await field.fill('');
    await button(one, silent.yes).press('Enter');
    await expect(one.getByText(ui.slip.empty)).toBeVisible();
    await field.fill('سلام، سایز ۴۰ آماده است.');
    await button(one, silent.yes).press('Enter');
    const back = button(page, ui.undo);
    await expect(back).toBeVisible();
    await expect(page.getByText(ui.slip.changed)).toBeVisible();
    await back.press('Enter');
    await expect(button(one, silent.yes)).toBeVisible();
  });

  test('risky work is asked twice and has no way back', async ({ page }) => {
    await page.goto(groupHref('decisions'));
    const one = slip(page, coupon.ask).first();
    await button(one, coupon.yes).click();
    await expect(page.getByText(coupon.confirmTitle)).toBeVisible();
    await button(page, ui.slip.notYet).click();
    await expect(button(one, coupon.yes)).toBeVisible();
    await button(one, coupon.yes).click();
    await button(page, coupon.confirmYes).click();
    await expect(page.getByText(start(coupon.done)).first()).toBeVisible();
    await expect(button(page, ui.undo)).toHaveCount(0);
  });

  test('a refused approval stays open and says why; a reader has no buttons', async ({ page }) => {
    await page.goto(groupHref('decisions'));
    const one = slip(page, debt.ask).first();
    await button(one, debt.yes).click();
    await expect(one.getByRole('alert')).toHaveText(groups.refused);
    await expect(button(one, debt.yes)).toBeEnabled();
    const reading = slip(page, silent.ask).last();
    await expect(reading.getByText(ui.slip.notYours)).toBeVisible();
    await expect(button(reading, silent.yes)).toHaveCount(0);
  });
});

test('conversation: send, take back, send again, and older messages', async ({ page }) => {
  await page.clock.install();
  await page.goto(groupHref('talk'));
  const field = page.getByRole('textbox');
  const talk = page.getByRole('region', { name: words.screens.messages });
  await button(talk, ui.talk.takeOver).click();
  await field.fill('الان می‌فرستم.');
  await button(talk, ui.talk.send).click();
  await expect(talk.getByText(ui.talk.sending)).toBeVisible();
  await expect(field).toHaveValue('');
  await button(talk, ui.undo).click();
  await expect(field).toHaveValue('الان می‌فرستم.');
  await button(talk, ui.talk.send).click();
  await page.clock.runFor(UNDO_MS + 100);
  await expect(talk.getByText(ui.talk.sending)).toHaveCount(0);
  await expect(talk.getByText('الان می‌فرستم.')).toBeVisible();

  await expect(talk.getByText(groups.talk.failed)).toBeVisible();
  await button(talk, ui.retry).click();
  await page.clock.runFor(UNDO_MS + 100);
  await expect(talk.getByText(groups.talk.failed)).toHaveCount(0);
  await button(talk, ui.talk.older).click();
  await expect(talk.getByText(groups.talk.older)).toBeAttached();
});

test('customer: the menu by keyboard, undo of an agent, older entries', async ({ page }) => {
  await page.goto(groupHref('customer'));
  const { customer } = groups;
  const more = page.getByRole('button', { name: start(ui.customer.more) });
  await more.press('Enter');
  await expect(page.getByRole('menuitem').first()).toBeFocused();
  await expectAccessible(page, '[role="menu"]');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByText(fill(customer.done, { name: customer.remove }))).toBeVisible();

  await button(page, ui.undo).click();
  await expect(page.getByText(customer.entries.size)).toHaveCount(0);
  await button(page, ui.timeline.more).click();
  await expect(page.getByText(customer.entries.task)).toBeVisible();
  await expect(button(page, ui.timeline.more)).toHaveCount(0);
});

test.describe('stages', () => {
  const { names, cards, refused } = groups.stages;
  const moveOf = (page: Page, title: string) =>
    page.getByRole('button', { name: fill(ui.stages.move, { name: title }), exact: true });
  const column = (page: Page, stage: string) =>
    page.getByRole('region', { name: stage, exact: true });

  test('a card moves with the arrow keys, and the focus goes with it', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto(groupHref('stages'));
    const { title } = cards.uniform;
    await moveOf(page, title).press('ArrowLeft'); // forward, because time runs to the left
    await expect(column(page, names.price).getByText(title)).toBeVisible();
    await expect(moveOf(page, title)).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(column(page, names.new).getByText(title)).toBeVisible();
    await expect(moveOf(page, title)).toBeFocused();
    // There is nothing before the first stage.
    await page.keyboard.press('ArrowRight');
    await expect(column(page, names.new).getByText(title)).toBeVisible();
  });

  test('cards stay inside their column, also with long names and amounts', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    for (const state of ['normal', 'long'] as const) {
      await page.goto(groupHref('stages', state));
      const outside = await page.locator('[data-stage]').evaluateAll((columns) =>
        columns.flatMap((column) => {
          const { left, right } = column.getBoundingClientRect();
          return [...column.querySelectorAll('*')]
            .filter((one) => {
              const place = one.getBoundingClientRect();
              return place.width > 0 && (place.left < left || place.right > right);
            })
            .map((one) => one.outerHTML.slice(0, 160));
        }),
      );
      expect(outside, state).toEqual([]);
    }
  });

  test('a card moves with the menu, and back', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto(groupHref('stages'));
    const { title } = cards.scarf;
    await moveOf(page, title).click();
    await page
      .getByRole('menuitem', { name: fill(ui.stages.moveTo, { stage: names.paid }) })
      .click();
    await expect(column(page, names.paid).getByText(title)).toBeVisible();
    await expect(
      page.getByText(fill(ui.stages.moved, { name: title, stage: names.paid })),
    ).toBeVisible();
    await button(page, ui.undo).click();
    await expect(column(page, names.price).getByText(title)).toBeVisible();
  });

  test('a card moves by dragging, and goes back when it is refused', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto(groupHref('stages'));
    const card = (title: string) => page.getByRole('listitem').filter({ hasText: title });
    await card(cards.scarf.title).dragTo(column(page, names.wait));
    await expect(column(page, names.wait).getByText(cards.scarf.title)).toBeVisible();
    await card(cards.gift.title).dragTo(column(page, names.deal));
    await expect(page.getByText(refused)).toBeVisible();
    await expect(column(page, names.wait).getByText(cards.gift.title)).toBeVisible();
  });

  test('on a phone it is a list behind tabs', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto(groupHref('stages'));
    const { title } = cards.uniform;
    await moveOf(page, title).click();
    await page
      .getByRole('menuitem', { name: fill(ui.stages.moveTo, { stage: names.price }) })
      .click();
    const said = page.getByText(fill(ui.stages.moved, { name: title, stage: names.price }));
    await expect(said).toBeFocused();
    await page.getByRole('tab', { name: names.price }).click();
    await expect(page.getByRole('tabpanel').getByText(title)).toBeVisible();
  });
});

test.describe('colours and sizes, amount, files', () => {
  const { rows } = groups.order;
  const cell = (page: Page, row: string, size: string) =>
    page.getByRole('textbox', {
      name: fill(ui.variants.cell, { row, column: size }),
      exact: true,
    });

  test('the grid is edited like a sheet', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto(groupHref('order'));
    const save = button(page, ui.variants.save);
    await expect(save).toBeDisabled();
    await cell(page, rows.cream, '۳۶').focus();
    await page.keyboard.type('12');
    await page.keyboard.press('Enter');
    await expect(cell(page, rows.olive, '۳۶')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(cell(page, rows.olive, '۳۸')).toBeFocused();
    await page.keyboard.type('x');
    await page.keyboard.press('Tab');
    await save.click();
    await expect(page.getByText(ui.variants.countProblem)).toBeVisible();
    await expect(cell(page, rows.olive, '۳۸')).toBeFocused();
    await page.keyboard.type('۷');
    await save.click();
    await expect(page.getByText(ui.variants.saved)).toBeVisible();
    await expect(cell(page, rows.cream, '۳۶')).toHaveValue('۱۲');
    await expect(cell(page, rows.navy, '۴۴')).toHaveCount(0);
  });

  test('cells of Excel can be pasted', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto(groupHref('order'));
    await cell(page, rows.cream, '۴۰').evaluate((input) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', '۵\t6\r\n7\t8\r\n');
      input.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
    });
    await expect(cell(page, rows.cream, '۴۰')).toHaveValue('۵');
    await expect(cell(page, rows.cream, '۴۲')).toHaveValue('6');
    await expect(cell(page, rows.olive, '۴۲')).toHaveValue('8');
  });

  test('an amount in any digits becomes whole rials', async ({ page }) => {
    await page.goto(groupHref('order'));
    const field = page.getByRole('textbox', { name: groups.order.amount });
    const rials = page.locator('[data-part="rials"]');
    for (const typed of ['1250000', '۱۲۵۰۰۰۰', '١٢٥٠٠٠٠', '1,250,000']) {
      await field.fill(typed);
      await expect(rials).toContainText('۱۲٬۵۰۰٬۰۰۰');
      await field.blur();
      await expect(field).toHaveValue('۱٬۲۵۰٬۰۰۰');
    }
    await expect(page.getByText('۱ میلیون و ۲۵۰ هزار تومان')).toBeVisible();
    await field.fill('12.5.1');
    await field.blur();
    await expect(page.getByText(ui.amount.problems.format)).toBeVisible();
    await expect(field).toHaveAttribute('aria-invalid', 'true');
  });

  test('a file is checked by its content, and can be taken away', async ({ page }) => {
    await page.goto(groupHref('order'));
    const inputs = page.locator('input[type="file"]');
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
    await inputs.first().setInputFiles([
      { name: 'one.png', mimeType: 'image/png', buffer: png },
      { name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('MZ this is a program') },
    ]);
    await expect(page.getByText('one.png')).toBeVisible();
    await expect(page.getByText(ui.files.problems.content)).toBeVisible();
    await button(page, fill(ui.files.remove, { name: 'one.png' })).click();
    await expect(page.getByText('one.png')).toHaveCount(0);
    await inputs.last().setInputFiles({
      name: 'large.csv',
      mimeType: 'text/csv',
      buffer: Buffer.alloc(1024 * 1024 + 1, 'a'),
    });
    await expect(page.getByText(start(ui.files.problems.large)).last()).toBeVisible();
  });
});

test.describe('lists', () => {
  const { filters, views, actions, done } = groups.lists;
  const { maryam } = shop.talks;

  test('filter, keep it as a view, rename and delete the view', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto(groupHref('lists'));
    await button(page, filters.city).press('Enter');
    await expectAccessible(page, '[role="menu"]');
    await page.getByRole('menuitemcheckbox', { name: maryam.city }).click();
    await page.keyboard.press('Escape');
    const chip = button(page, fill(ui.filter.remove, { name: `${filters.city}: ${maryam.city}` }));
    await expect(chip).toBeVisible();
    await button(page, ui.views.save).click();
    await button(page.getByRole('dialog'), ui.save).click();
    await expect(page.getByText(ui.views.nameProblem)).toBeVisible();
    await page.getByRole('textbox', { name: ui.views.name }).fill('نمای من');
    await page.keyboard.press('Enter');
    await expect(button(page, 'نمای من')).toHaveAttribute('aria-pressed', 'true');

    await button(page, fill(ui.views.manage, { name: 'نمای من' })).click();
    await page.getByRole('menuitem', { name: ui.views.remove }).click();
    await button(page.getByRole('alertdialog'), ui.views.remove).click();
    await expect(button(page, 'نمای من')).toHaveCount(0);
    await expect(chip).toHaveCount(0);
  });

  test('filters in the drawer of a phone, and work on several', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto(groupHref('lists'));
    await button(page, ui.filter.open).click();
    const drawer = page.getByRole('dialog');
    await drawer.getByRole('checkbox', { name: maryam.city }).check();
    await expectAccessible(page, '[role="dialog"]');
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    await page.getByRole('checkbox').first().check();
    const bar = page.getByRole('region', { name: ui.bulk.label });
    await expect(bar).toBeInViewport({ ratio: 1 });
    await button(bar, ui.bulk.more).click();
    await page.getByRole('menuitem', { name: actions.archive }).click();
    await expect(
      page.getByText(fill(done, { action: actions.archive, count: '۱' })).first(),
    ).toBeVisible();
    await expect(bar).toHaveCount(0);
    await expect(page.getByRole('button', { name: new RegExp(`^${views.all}`) })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});

test('command box: open by keyboard, find a customer, go there, or give an order', async ({
  page,
}) => {
  await page.goto(groupHref('command'));
  await expect(button(page, ui.command.label)).toBeVisible();
  await page.keyboard.press('Control+k');
  const field = page.getByRole('combobox', { name: ui.command.label });
  await expect(field).toBeFocused();
  await expect(page.getByRole('option').first()).toBeVisible();
  await expectAccessible(page, '[role="dialog"]');
  await field.fill('تاييد'); // with the Arabic letter
  await expect(page.getByRole('option', { name: words.screens.approval })).toBeVisible();
  await field.fill('zzzz');
  await expect(page.getByText(ui.command.none)).toBeVisible();
  await page.keyboard.press('Enter'); // the only thing left is to give it to the Team lead
  await expect(page.getByText(fill(groups.command.given, { text: 'zzzz' }))).toBeVisible();
  await expect(button(page, ui.command.label)).toBeFocused();

  await page.keyboard.press('Control+k');
  await expect(field).toHaveValue('');
  await field.fill('مریم');
  await expect(page.getByRole('option', { name: shop.talks.maryam.name })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/preview\/b\/messages\?talk=maryam/);
});

test('command box: a failed search and a refused order say so', async ({ page }) => {
  await page.goto(groupHref('command', 'error'));
  await button(page, ui.command.label).click();
  await page.getByRole('combobox').fill('مریم');
  await expect(page.getByText(ui.command.failed)).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText(groups.problem);
});

test('chart: a point under the mouse, and the same numbers as a table', async ({ page }) => {
  await page.goto(groupHref('report'));
  const chart = page.getByRole('figure').first();
  await expect(chart.getByText(groups.report.weekConclusion)).toBeVisible();
  const box = (await chart.locator('svg').boundingBox())!;
  // The first day stands at the right, because time runs to the left.
  await page.mouse.move(box.x + box.width * 0.88, box.y + box.height / 2);
  await expect(chart.locator('p')).toContainText('۱۴٬۲۰۰٬۰۰۰');
  await page.mouse.move(0, 0);
  await expect(chart.locator('p')).toContainText('۳۱٬۲۰۰٬۰۰۰');
  await chart.getByText(ui.chart.table).press('Enter');
  await expect(chart.getByRole('row')).toHaveCount(8);
  await expect(chart.getByRole('cell', { name: '۱۴٬۲۰۰٬۰۰۰ تومان' })).toBeVisible();
});

test.describe('frames', () => {
  const colourOf = (place: Locator) =>
    place.evaluate((one) => getComputedStyle(one).backgroundColor);

  test('admin and partner cannot be mistaken for the business', async ({ page }) => {
    await page.goto('/preview/frames/business');
    await expect(page.locator('[data-area]')).toHaveCount(0);
    const seen = new Set<string>();
    for (const area of ['admin', 'partner'] as const) {
      await page.goto(`/preview/frames/${area}`);
      const bar = page.locator(`[data-area="${area}"]`);
      await expect(bar).toContainText(ui.frame[area]);
      seen.add(await colourOf(bar));
    }
    expect(seen.size).toBe(2);
  });

  test('the shop has its own colour, not ours', async ({ page }) => {
    const action = () =>
      page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--action-bg').trim());
    await page.goto('/preview/frames/business');
    const ours = await action();
    await page.goto('/preview/frames/shop');
    expect(ours).not.toBe('');
    expect(await action()).not.toBe(ours);
  });

  test('the phone keeps the menu below, with what is waiting', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto('/preview/frames/business');
    const menu = page.getByRole('navigation', { name: ui.nav.main });
    await expect(menu).toHaveCount(1);
    await expect(menu).toBeInViewport({ ratio: 1 });
    await expect(menu.getByText(fill(ui.waitingCount, { count: '۴' }))).toBeAttached();
    await button(menu, ui.nav.more).click();
    const drawer = page.getByRole('dialog');
    await expect(drawer.getByRole('link', { name: groups.frame.items.stages })).toBeVisible();
    await expectAccessible(page, '[role="dialog"]');
  });

  test('without a connection it says so', async ({ page, context }) => {
    await page.goto('/preview/frames/business');
    await context.setOffline(true);
    await expect(page.getByText(ui.frame.offline)).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByText(ui.frame.offline)).toHaveCount(0);
  });

  test('the total and the way to pay stay in sight at the till', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto('/preview/frames/till');
    const pay = button(page, ui.frame.pay);
    await expect(pay).toBeInViewport({ ratio: 1 });
    expect((await pay.boundingBox())!.height).toBeGreaterThanOrEqual(64);
    const total = page.getByRole('complementary');
    await expect(total).toContainText('۲٬۷۳۰٬۰۰۰');
    await page.getByRole('button', { name: groups.frame.till.products[1] }).click();
    await expect(total).toContainText('۴٬۰۱۰٬۰۰۰');
    await pay.click();
    await expect(page.getByText(groups.frame.till.paid)).toBeVisible();
  });
});

import { expect, test, type Locator, type Page } from '@playwright/test';
import { compare, shop, words } from '../../src/messages/preview';
import { DIRECTIONS, SCREENS, statesOf } from '../../src/preview/view';
import { UNDO_MS } from '../../src/preview/undo';
import { choose, DESKTOP, expectAccessible, expectNoSideScroll, PHONE } from '../e2e/support';

const { slip, talks, home, problems } = words;
const { debt, coupon, stock } = shop.slips;

/** What the browser complains about: errors, refused by the CSP, or a request to another host. */
function complaintsOf(page: Page, baseURL: string | undefined): string[] {
  const found: string[] = [];
  page.on('console', (message) => message.type() === 'error' && found.push(message.text()));
  page.on('pageerror', (error) => found.push(String(error)));
  page.on('request', (request) => {
    if (!request.url().startsWith(baseURL!) && !request.url().startsWith('data:')) {
      found.push(request.url());
    }
  });
  return found;
}

/** Reaches a control with the Tab key only, and presses a key on it. */
async function tabTo(page: Page, target: Locator, key: string) {
  const isThere = () => target.evaluate((element) => element === document.activeElement);
  for (let presses = 0; presses < 60 && !(await isThere()); presses++) {
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
  await expect(target).toBeInViewport({ ratio: 0.9 });
  await page.keyboard.press(key);
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const result = (page: Page, id: string) => page.locator(`[data-result="${id}"]`);

for (const theme of ['light', 'dark']) {
  test(`every screen of every direction is accessible and quiet: ${theme}`, async ({
    page,
    context,
    baseURL,
  }) => {
    test.setTimeout(90_000);
    const complaints = complaintsOf(page, baseURL);
    await choose(context, baseURL, { theme });
    for (const viewport of [PHONE, DESKTOP]) {
      await page.setViewportSize(viewport);
      for (const direction of DIRECTIONS) {
        for (const screen of SCREENS) {
          await page.goto(`/preview/${direction}/${screen}`);
          await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
          await expectAccessible(page);
        }
      }
      await page.goto('/preview');
      await expectAccessible(page);
    }
    expect(complaints).toEqual([]);
  });
}

for (const direction of DIRECTIONS) {
  test(`${direction}: no side scroll on a phone, in every state`, async ({ page }) => {
    await page.setViewportSize(PHONE);
    const main = page.locator('#content');
    for (const screen of SCREENS) {
      for (const state of statesOf(screen)) {
        const opened = { home: '', messages: '&talk=maryam', approval: '&slip=coupon' }[screen];
        for (const rest of new Set(['', opened])) {
          await page.goto(`/preview/${direction}/${screen}?state=${state}${rest}`);
          await expectNoSideScroll(page);
          // Also what a box cuts off, because then the page itself does not scroll.
          const outside = await main.evaluate((box) => {
            const { left, right } = box.getBoundingClientRect();
            return [...box.querySelectorAll('*')]
              .filter((one) => !one.closest('.sr-only'))
              .filter((one) => {
                const place = one.getBoundingClientRect();
                return place.width > 0 && (place.left < left - 1 || place.right > right + 1);
              })
              .map((one) => one.outerHTML.slice(0, 120));
          });
          expect(outside, `${screen} ${state} ${rest}`).toEqual([]);
        }
      }
    }
  });

  test(`${direction}: change a draft, send it and take it back, by keyboard`, async ({ page }) => {
    await page.clock.install();
    await page.goto(`/preview/${direction}/messages`);
    await tabTo(page, page.getByRole('link', { name: shop.talks.maryam.name }), 'Enter');
    await expect(page).toHaveURL(/talk=maryam/);
    const field = page.getByRole('textbox', { name: talks.draft });
    await expect(field).toHaveValue(shop.talks.maryam.draft);
    await tabTo(page, field, 'Control+End');
    const more = ` ${shop.talks.fatemeh.messages.one}`;
    await page.keyboard.insertText(more);
    await expect(page.getByText(`(${talks.edited})`)).toBeVisible();
    await tabTo(page, button(page, talks.send), 'Enter');

    const sent = page.getByText(shop.talks.maryam.draft + more);
    await expect(sent).toBeVisible();
    await tabTo(page, button(page, talks.undo), 'Enter');
    await expect(field).toBeFocused();
    await expect(field).toHaveValue(shop.talks.maryam.draft + more);

    // Sent again, and this time nobody takes it back.
    await tabTo(page, button(page, talks.send), 'Enter');
    await page.clock.fastForward(UNDO_MS + 100);
    await expect(page.getByText(talks.sent, { exact: true })).toBeVisible();
    await expect(button(page, talks.undo)).toHaveCount(0);
  });

  test(`${direction}: approve, change and reject, by keyboard`, async ({ page }) => {
    await page.clock.install();
    await page.goto(`/preview/${direction}/approval?slip=debt`);
    await tabTo(page, button(page, debt.yes), 'Enter');
    await expect(result(page, 'debt')).toBeFocused();
    await expect(result(page, 'debt')).toContainText(slip.soon);
    await tabTo(page, button(page, slip.undo), 'Enter');
    await expect(page.getByRole('heading', { name: debt.ask })).toBeFocused();
    await tabTo(page, button(page, debt.yes), 'Enter');
    await page.clock.fastForward(UNDO_MS + 100);
    await expect(result(page, 'debt')).toContainText(debt.done);
    await expect(button(page, slip.undo)).toHaveCount(0);

    // Another number of pieces, first a wrong one. A purchase stays a draft: always reversible.
    await page.goto(`/preview/${direction}/approval?slip=stock`);
    await tabTo(page, button(page, slip.edit), 'Enter');
    const count = page.getByRole('textbox', { name: slip.editCount });
    await expect(count).toBeFocused();
    await page.keyboard.press('Control+A');
    await page.keyboard.insertText('۰');
    await tabTo(page, button(page, stock.yes), 'Enter');
    await expect(page.getByText(slip.countProblem)).toBeVisible();
    await count.fill('۲۵');
    await tabTo(page, button(page, stock.yes), 'Enter');
    await expect(result(page, 'stock')).toContainText(stock.done.replace('{count}', '۲۵'));
    await page.clock.fastForward(UNDO_MS * 10);
    await expect(button(page, slip.undo)).toBeVisible();

    await page.goto(`/preview/${direction}/approval?slip=silent`);
    await tabTo(page, button(page, slip.reject), 'Enter');
    await expect(result(page, 'silent')).toContainText(slip.rejected);
    await tabTo(page, button(page, slip.undo), 'Enter');
    await expect(button(page, slip.reject)).toBeVisible();
  });

  test(`${direction}: risky work is asked twice and has no way back`, async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto(`/preview/${direction}/approval?slip=coupon`);
    await expect(page.getByText('۲۱۴', { exact: true })).toBeVisible();
    await button(page, coupon.yes).click();
    await expect(page.getByRole('group', { name: coupon.confirmTitle })).toBeInViewport();
    // The harmless answer has the focus.
    await expect(button(page, slip.notYet)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(result(page, 'coupon')).toHaveCount(0);
    await button(page, coupon.yes).click();
    await button(page, coupon.confirmYes).click();
    await expect(result(page, 'coupon')).toContainText(coupon.done);
    await expect(button(page, slip.undo)).toHaveCount(0);
  });

  test(`${direction}: from home to a decision and an answer in three taps`, async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto(`/preview/${direction}/home`);
    await button(page, debt.yes).click();
    await expect(result(page, 'debt').filter({ visible: true })).toBeVisible();

    const menu = page.getByRole('navigation', { name: words.menu }).filter({ visible: true });
    await menu.getByRole('link', { name: words.screens.messages }).click();
    await page.getByRole('link', { name: shop.talks.elham.name }).click();
    await button(page, talks.send).click();
    await expect(page.getByText(talks.sending)).toBeVisible();
    // The count in the menu follows: two of three conversations are left.
    await expect(menu.getByText(words.waitingCount.replace('{count}', '۲'))).toBeAttached();
  });
}

test('taking over, putting a draft aside and working offline lose nothing', async ({ page }) => {
  await page.goto('/preview/b/messages?talk=elham');
  await button(page, talks.discard).click();
  await expect(page.getByRole('textbox', { name: talks.write })).toBeFocused();
  await button(page, talks.undo).click();
  const draft = page.getByRole('textbox', { name: talks.draft });
  await expect(draft).toHaveValue(/RX 4821 0937 55 IR/);
  await button(page, talks.takeOver).click();
  await expect(page.getByText(talks.mine)).toBeVisible();
  await button(page, talks.send).click();
  await expect(page.getByText(talks.empty)).toBeVisible();
  await button(page, talks.giveBack).click();
  await expect(draft).toBeVisible();

  await page.goto('/preview/b/messages?talk=elham&state=offline');
  await button(page, talks.send).click();
  await expect(page.getByText(problems.kept)).toBeVisible();
  await expect(draft).toHaveValue(/RX 4821/);
  await page.goto('/preview/a/approval?slip=debt&state=offline');
  await button(page, debt.yes).click();
  await expect(page.getByText(problems.kept)).toBeVisible();
});

test('the states can be chosen, and an error leads back', async ({ page }) => {
  await page.goto('/preview/c/messages');
  const states = page.getByRole('combobox', { name: words.bar.state });
  for (const [state, title] of [
    ['empty', talks.emptyTitle],
    ['off', problems.offTitle.replace('{name}', words.screens.messages)],
    ['error', problems.title],
  ] as const) {
    await states.selectOption(state);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  }
  await page.getByRole('main').getByRole('button').click();
  await expect(states).toHaveValue('normal');
});

test('the line on top of home finds a person, a decision and says when it does not know', async ({
  page,
}) => {
  await page.goto('/preview/a/home');
  const ask = page.getByRole('textbox', { name: words.ask.label });
  await ask.fill('الهام');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/messages\?talk=elham/);
  await page.goto('/preview/a/home');
  await ask.fill('تخفیف');
  await page.getByRole('search').getByRole('link').click();
  await expect(page).toHaveURL(/approval\?slip=coupon/);
  await page.goto('/preview/a/home');
  await ask.fill('هواشناسی');
  await expect(page.getByText(words.ask.none)).toBeVisible();
});

test('the comparison leads to each direction, and a reseller colour works in all', async ({
  page,
  baseURL,
}) => {
  const complaints = complaintsOf(page, baseURL);
  await page.setViewportSize(PHONE);
  await page.goto('/preview');
  await expectNoSideScroll(page);
  const colour = () =>
    page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--action-bg'));
  const own = await colour();
  const { brand, directions } = compare;
  await button(page, brand.names.yellow).click();
  await expect(page.getByText(brand.problems.too_light)).toBeVisible();
  expect(await colour()).toBe(own);
  await button(page, brand.names.green).click();
  await expect(page.getByText(brand.good)).toBeVisible();
  expect(await colour()).toBe('#0f766e');
  await expectAccessible(page);
  await page.getByRole('button', { name: words.bar.toDark }).click();
  expect(await colour()).not.toBe('#0f766e');
  await expectAccessible(page);

  await page.getByRole('radio', { name: words.bar.desktop }).check({ force: true });
  await expectNoSideScroll(page);
  await page.getByRole('radio', { name: words.screens.approval }).check({ force: true });
  await page.getByRole('link', { name: compare.open.replace('{name}', directions.c.name) }).click();
  await expect(page).toHaveURL(/\/preview\/c\/approval\?slip=coupon/);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expectAccessible(page);
  await page.goto('/preview/a/home');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(home.hello);
  expect(complaints).toEqual([]);
});

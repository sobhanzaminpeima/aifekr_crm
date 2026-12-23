import { expect, test, type Locator, type Page } from '@playwright/test';
import { ui } from '../../src/messages/fa/ui';
import { business, clinic, compare, law, shop } from '../../src/messages/preview';
import {
  hrefOf,
  PAGES,
  SCREENS,
  statesOf,
  type Address,
  type State,
} from '../../src/preview/business/names';
import { UNDO_MS } from '../../src/preview/undo';
import { choose, DESKTOP, expectAccessible, expectNoSideScroll, PHONE } from '../e2e/support';

const words = business.shop.words;
const { maryam, sara, tabatabaei } = shop.talks;
const HOME = hrefOf({ screen: 'home' });
const button = (place: Page | Locator, name: string) =>
  place.getByRole('button', { name, exact: true });
const main = (page: Page) => page.locator('#content');
const pathOf = (href: string) => new URL(href, 'http://x').pathname;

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

/** The words of an element in the order in which they stand on the screen, from right to left. */
const seenOrder = (place: Locator, parts: readonly string[]) =>
  place.evaluate((element, wanted) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    return wanted
      .map((part) => {
        const node = nodes.find((one) => one.data.includes(part));
        if (!node) return { part: `missing: ${part}`, left: 0 };
        const range = document.createRange();
        range.setStart(node, node.data.indexOf(part));
        range.setEnd(node, node.data.indexOf(part) + part.length);
        return { part, left: range.getBoundingClientRect().left };
      })
      .sort((one, other) => other.left - one.left)
      .map(({ part }) => part);
  }, parts);

// ---- Every page and state ------------------------------------------------------------------------

for (const theme of ['light', 'dark']) {
  test(`every page is accessible and quiet: ${theme}`, async ({ page, context, baseURL }) => {
    test.setTimeout(240_000);
    const complaints: string[] = [];
    page.on('console', (one) => one.type() === 'error' && complaints.push(one.text()));
    page.on('pageerror', (error) => complaints.push(String(error)));
    await choose(context, baseURL, { theme });
    for (const viewport of [PHONE, DESKTOP]) {
      await page.setViewportSize(viewport);
      for (const address of PAGES) {
        const path = hrefOf(address);
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 }), path).toHaveCount(1);
        await test.step(`${path} ${viewport.width}`, () => expectAccessible(page));
      }
    }
    expect(complaints).toEqual([]);
  });
}

const sign: Record<Exclude<State, 'normal' | 'busy' | 'empty'>, string> = {
  loading: ui.loading,
  error: ui.retry,
  forbidden: ui.noPermission.title,
};
const allStates = SCREENS.flatMap((screen) =>
  statesOf(screen).map((state): Address & { state: State } => ({ screen, state })),
);

test('every state of every page opens, says what it is and fits 360 px', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize(PHONE);
  for (const address of allStates) {
    const path = hrefOf(address);
    await test.step(path, async () => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      const { state } = address;
      if (state in sign) {
        const text = sign[state as keyof typeof sign];
        await expect(main(page).getByText(text).first()).toBeAttached();
      }
      await expectNoSideScroll(page);
      expect(await outsideOf(page)).toEqual([]);
      if (state !== 'normal') await expectAccessible(page);
    });
  }
});

test('no page scrolls sideways at 360 px', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(PHONE);
  for (const address of PAGES) {
    await page.goto(hrefOf(address));
    await expect(main(page)).toBeVisible();
    await expectNoSideScroll(page);
    expect(await outsideOf(page), hrefOf(address)).toEqual([]);
  }
});

test('no link of any page leads to nothing', async ({ page, request }) => {
  test.setTimeout(120_000);
  const links = new Set<string>();
  for (const address of PAGES) {
    await page.goto(hrefOf(address));
    const found = await page
      .locator('a[href^="/"]')
      .evaluateAll((all) => all.map((one) => one.getAttribute('href')!));
    found.forEach((one) => links.add(one));
  }
  expect(links.size).toBeGreaterThan(50);
  for (const link of links) {
    expect((await request.get(link)).status(), link).toBe(200);
    if (!link.startsWith('/preview/business/')) continue;
    await page.goto(link);
    await expect(main(page).getByText(business.missing.title), link).toHaveCount(0);
  }
});

test('the first preview page leads here, and the switches change state and industry', async ({
  page,
}) => {
  await page.goto('/preview');
  await expect(page.getByRole('heading', { name: compare.title })).toBeVisible();
  await page.getByRole('link', { name: business.open }).click();
  await expect(page).toHaveURL(HOME);
  await page.getByLabel(business.tools.state).selectOption('error');
  await button(page, ui.retry).click();
  await expect(page.getByRole('heading', { name: business.shop.hello })).toBeVisible();
  await page.getByLabel(business.tools.state).selectOption('empty');
  await button(page, words.add).first().waitFor();
  await page.getByRole('link', { name: business.home.firstLook }).click();
  for (const [trade, text] of [
    ['clinic', clinic],
    ['law', law],
  ] as const) {
    await page.getByLabel(business.tools.trade).selectOption(trade);
    await expect(page.getByRole('heading', { name: text.hello })).toBeVisible();
    await expect(button(main(page), text.words.make)).toBeVisible();
    await expect(page.getByRole('link', { name: business.screens.pipeline })).toHaveCount(0);
  }
  await page.goto(hrefOf({ screen: 'pipeline', trade: 'law' }));
  const off = business.off.title.replace('{name}', business.screens.pipeline);
  await expect(page.getByRole('heading', { name: off })).toBeVisible();
});

test('the layout is the same in the three industries', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  const shapes: string[] = [];
  for (const trade of ['shop', 'clinic', 'law'] as const) {
    await page.goto(hrefOf({ screen: 'home', trade }));
    const sections = main(page).locator('section > h2');
    await expect(sections.first()).toBeAttached();
    shapes.push(
      await sections.evaluateAll((all) =>
        all
          .map((one) => Math.round(one.parentElement!.getBoundingClientRect().left))
          .concat(all.length)
          .join(' '),
      ),
    );
  }
  expect(new Set(shapes).size).toBe(1);
});

// ---- The four main tasks -------------------------------------------------------------------------

for (const viewport of [PHONE, DESKTOP]) {
  test.describe(`at most three taps from home at ${viewport.width} px`, () => {
    test.use({ viewport, hasTouch: true });

    /** Counts real taps of the page, not what the test believes to have done. */
    async function start(page: Page) {
      let taps = 0;
      await page.exposeFunction('countTap', () => taps++);
      await page.addInitScript(() =>
        addEventListener(
          'pointerdown',
          () => (window as unknown as { countTap: () => void }).countTap(),
          true,
        ),
      );
      await page.goto(HOME);
      await expect(page.getByRole('heading', { name: business.shop.hello })).toBeVisible();
      return () => taps;
    }

    test('answer a message', async ({ page }) => {
      const taps = await start(page);
      const talks = business.home.talksLink.replace('{count}', '۳');
      await main(page).getByRole('link', { name: talks, exact: true }).tap();
      if (viewport === PHONE) {
        await page.getByRole('link', { name: new RegExp(maryam.name) }).tap();
      }
      await button(page, ui.talk.send).tap();
      await expect(page.getByRole('log').getByText(maryam.draft)).toBeVisible();
      expect(taps()).toBe(viewport === PHONE ? 3 : 2);
    });

    test('approve', async ({ page }) => {
      const taps = await start(page);
      await button(page, shop.slips.debt.yes).first().tap();
      await expect(button(page, ui.undo)).toBeVisible();
      expect(taps()).toBe(1);
    });

    test('approve something that cannot be undone', async ({ page }) => {
      const taps = await start(page);
      const { coupon } = shop.slips;
      await main(page).getByRole('link', { name: coupon.topic }).tap();
      await button(page, coupon.yes).tap();
      await button(page, coupon.confirmYes).tap();
      await expect(button(page, coupon.yes)).toHaveCount(0);
      await expect(page.getByText(business.approvals.soon)).toHaveCount(0);
      expect(taps()).toBe(3);
    });

    test('add a customer', async ({ page }) => {
      const taps = await start(page);
      await button(page, words.add).tap();
      // The first field already has the focus, so the name costs no tap.
      await expect(page.getByLabel(business.people.fullName)).toBeFocused();
      await page.keyboard.type('پگاه نادری');
      await page.getByLabel(business.people.phone).tap();
      await page.keyboard.type('۰۹۱۲۱۲۳۴۵۶۷');
      await button(page, business.people.save.replace('{one}', words.one)).tap();
      await expect(page.getByRole('heading', { level: 1, name: 'پگاه نادری' })).toBeVisible();
      expect(taps()).toBe(3);
    });

    test('make an order', async ({ page }) => {
      const taps = await start(page);
      await main(page).getByRole('link', { name: words.make }).tap();
      await main(page)
        .getByRole('link', { name: new RegExp(sara.name) })
        .tap();
      await button(page, business.orders.save).tap();
      await expect(page.getByRole('heading', { level: 1, name: /SH-1209/ })).toBeVisible();
      expect(taps()).toBe(3);
    });
  });
}

/** React has taken over the page from the server. Before that, it would put its own text back. */
const alive = (place: Locator) =>
  expect
    .poll(() => place.evaluate((one) => Object.keys(one).some((key) => key.startsWith('__react'))))
    .toBe(true);

// ---- One thing changes the others ----------------------------------------------------------------

/** Goes on inside the prototype. A new load would forget everything that was done. */
const go = async (page: Page, name: string) => {
  await page
    .getByRole('navigation', { name: ui.nav.main })
    .getByRole('link', { name: new RegExp(`^${name}`) })
    .click();
};
const waitingOf = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: ui.nav.main })
    .getByRole('link', { name: new RegExp(`^${name}`) });

test('an approved message is in the conversation and at the customer, until it is taken back', async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP);
  await page.goto(HOME);
  await expect(waitingOf(page, business.screens.approvals)).toContainText('۴');
  await button(page, shop.slips.debt.yes).first().click();
  await expect(waitingOf(page, business.screens.approvals)).toContainText('۳');
  await go(page, words.many);
  await page.getByRole('link', { name: tabatabaei.name }).click();
  await expect(main(page).getByText(shop.slips.debt.done)).toBeVisible();
  await button(page, ui.customer.more.replace('{name}', tabatabaei.name)).click();
  await page.getByRole('menuitem', { name: business.person.write }).click();
  await expect(page.getByRole('log').getByText('INV-1405-0871')).toHaveCount(2);
  await go(page, business.screens.home);
  await button(page, ui.undo).click();
  await expect(waitingOf(page, business.screens.approvals)).toContainText('۴');
});

test('an answer lowers the count, and can be taken back into the field', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto(hrefOf({ screen: 'messages', id: 'maryam' }));
  const field = page.getByRole('textbox');
  await alive(field);
  await field.fill('الان بررسی می‌کنم.');
  await button(page, ui.talk.send).click();
  await expect(waitingOf(page, business.screens.messages)).toContainText('۲');
  await button(page, ui.undo).click();
  await expect(field).toHaveValue('الان بررسی می‌کنم.');
  await expect(waitingOf(page, business.screens.messages)).toContainText('۳');
  await button(page, ui.talk.send).click();
  await go(page, words.many);
  await page.getByRole('link', { name: maryam.name }).click();
  await expect(main(page).getByText('الان بررسی می‌کنم.')).toBeVisible();
});

test('an order changes stock, sales, the list and the customer', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto(HOME);
  await expect(main(page).getByText(/۱۸٬۵۰۰٬۰۰۰/)).toBeVisible();
  await main(page).getByRole('link', { name: words.make }).click();
  await main(page)
    .getByRole('link', { name: new RegExp(sara.name) })
    .click();
  const cell = page.getByRole('textbox').filter({ visible: true });
  const filled = cell.and(page.locator('[value="۱"]'));
  await filled.fill('۳');
  await button(page, business.orders.save).click();
  await expect(page.getByText(ui.variants.tooMany)).toBeVisible();
  await page.locator('[aria-invalid="true"]').fill('2');
  await button(page, business.orders.save).click();
  await expect(page.getByRole('heading', { level: 1, name: /SH-1209/ })).toBeVisible();
  await button(page, business.orders.next.new).click();
  await go(page, business.screens.orders);
  const row = page.getByRole('row').filter({ hasText: 'SH-1209' });
  await expect(row).toContainText(business.orders.steps.paid);
  await expect(row).toContainText('۲٬۵۶۰٬۰۰۰');
  await go(page, business.screens.home);
  await expect(main(page).getByText(/۲۱٬۰۶۰٬۰۰۰/)).toBeVisible();
  await go(page, words.many);
  await page.getByRole('link', { name: sara.name }).click();
  await expect(main(page).getByText('SH-1209')).toBeVisible();
  await go(page, business.screens.products);
  await page.getByText(business.products.names.satin, { exact: true }).last().click();
  await expect(page.getByRole('textbox', { name: /سبز.*۳۸|۳۸.*سبز/ })).toHaveValue('۰');
});

test('a stopped agent leaves its conversations to the owner', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto(hrefOf({ screen: 'agents', id: 'responder' }));
  const { name } = shop.agents.responder;
  await button(page, business.agents.stop.replace('{name}', name)).click();
  await expect(waitingOf(page, business.screens.messages)).toContainText('۴');
  await button(page, business.agents.start).click();
  await expect(waitingOf(page, business.screens.messages)).toContainText('۳');
  // Money and messages to many people always need the owner.
  await page.goto(hrefOf({ screen: 'agents', id: 'finance' }));
  await expect(page.getByRole('radio', { name: business.agents.levels.alone })).toBeDisabled();
});

test('staff: invite, change a role, and close with a colleague who takes over', async ({
  page,
}) => {
  const { staff, people } = business;
  await page.goto(hrefOf({ screen: 'staff' }));
  await button(page, staff.invite).click();
  const drawer = page.getByRole('dialog');
  await button(drawer, staff.send).click();
  await expect(drawer.getByText(people.nameProblem)).toBeVisible();
  await drawer.getByLabel(people.fullName).fill('پگاه نادری');
  await drawer.getByLabel(staff.phone).fill('09121234567');
  await drawer.getByRole('radio', { name: new RegExp(staff.roles.cashier.name) }).check();
  await expectAccessible(page, '[role=dialog]');
  await button(drawer, staff.send).click();
  await expect(page.getByRole('row').filter({ hasText: 'پگاه نادری' })).toContainText(
    staff.roles.cashier.name,
  );
  const { name } = staff.people.seller;
  await button(page, staff.more.replace('{name}', name)).click();
  await page.getByRole('menuitem', { name: staff.remove }).click();
  await button(drawer, staff.remove).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.getByRole('row').filter({ hasText: name })).toContainText(staff.closed);
  // The owner has no such menu.
  await expect(button(page, staff.more.replace('{name}', staff.people.owner.name))).toHaveCount(0);
});

test('an appointment of the clinic becomes the next step of the patient', async ({ page }) => {
  await page.goto(hrefOf({ screen: 'customers', id: 'samira', trade: 'clinic' }));
  await button(page, clinic.words.make).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel(clinic.words.what).fill('لیزر');
  await drawer.getByRole('textbox', { name: business.meeting.day }).fill('۱۴۰۵/۱۰/۵');
  await drawer.getByLabel(business.meeting.time).fill('۲۷');
  const save = business.meeting.save.replace('{what}', clinic.words.make);
  await button(drawer, save).click();
  await expect(drawer.getByText(business.meeting.timeProblem)).toBeVisible();
  await drawer.getByLabel(business.meeting.time).fill('17:30');
  await button(drawer, save).click();
  await expect(drawer).toHaveCount(0);
  await expect(
    main(page)
      .getByText(/^لیزر، شنبه ۵ دی.*ساعت ۱۷:۳۰/)
      .first(),
  ).toBeVisible();
});

// ---- Reading and keyboard ------------------------------------------------------------------------

test('Persian and Latin stand in the right order', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto(hrefOf({ screen: 'orders', id: 'new' }));
  const nova = main(page).getByRole('link', { name: /Nova Style/ });
  const wants = nova.locator('span').filter({ hasText: 'HD-207' }).last();
  const line = ['هودی', 'HD-207', 'مشکی', 'L', '۱۲', 'عدد'];
  // `L` also stands in other words, so the text node of its own is looked for.
  expect(await seenOrder(wants, line)).toEqual(line);
  await page.goto(HOME);
  const debt = main(page).getByText(/سلام آقای طباطبایی/);
  const inside = ['فاکتور', 'INV-1405-0871', 'به مبلغ', '۴٬۸۵۰٬۰۰۰'];
  expect(await seenOrder(debt, inside)).toEqual(inside);
  // A code is one piece: it is never cut at the end of a line.
  await page.setViewportSize(PHONE);
  const boxes = await debt
    .locator('bdi')
    .filter({ hasText: 'INV-1405-0871' })
    .evaluate((code) => code.getClientRects().length);
  expect(boxes).toBe(1);
});

test('digits have their own width in sentences and one width in tables', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto(hrefOf({ screen: 'orders' }));
  await page.evaluate(() => document.fonts.ready);
  const widths = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((place) =>
        ['۱۱۱۱', '۸۸۸۸'].map((digits) => {
          const probe = place.appendChild(document.createElement('span'));
          probe.textContent = digits;
          const { width } = probe.getBoundingClientRect();
          probe.remove();
          return Math.round(width * 10);
        }),
      );
  const [one, eight] = await widths('#content h1');
  expect(one).toBeLessThan(eight!);
  const [oneInTable, eightInTable] = await widths('#content td');
  expect(oneInTable).toBe(eightInTable);
});

test('at 1440 px the board has room for names, and "late" is whole', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(hrefOf({ screen: 'pipeline' }));
  const cut = await main(page)
    .locator('*')
    .evaluateAll(
      (all) =>
        all.filter(
          (one) =>
            !one.closest('.sr-only') &&
            getComputedStyle(one).overflowX === 'hidden' &&
            one.scrollWidth > one.clientWidth + 1,
        ).length,
    );
  expect(cut).toBe(0);
  const late = main(page).getByText(ui.customer.late, { exact: true });
  await expect(late).toHaveCount(2);
  const heights = await late.evaluateAll((all) => all.map((one) => one.clientHeight));
  expect(Math.max(...heights)).toBeLessThan(32);
});

test('the main tasks work with the keyboard alone', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto(HOME);
  /** Tab until the wanted place has the focus, as a person does. */
  const tabTo = async (place: Locator) => {
    for (let step = 0; step < 60; step++) {
      await page.keyboard.press('Tab');
      if (await place.evaluate((one) => one === document.activeElement)) return;
    }
    throw new Error('Tab never reaches it');
  };
  await tabTo(button(page, words.add));
  await page.keyboard.press('Enter');
  await expect(page.getByLabel(business.people.fullName)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(button(page, words.add)).toBeFocused();
  await tabTo(button(page, shop.slips.debt.yes).first());
  await page.keyboard.press('Enter');
  await expect(button(page, ui.undo)).toBeVisible();

  await page.keyboard.press('Control+k');
  await page.getByRole('combobox').fill('سارا');
  await expect(page.getByRole('option').first()).toContainText(sara.name);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: sara.name })).toBeVisible();

  await page.goto(hrefOf({ screen: 'messages', id: 'maryam' }));
  await page.getByRole('textbox').focus();
  await page.keyboard.press('Control+Enter');
  await expect(page.getByRole('log').getByText(maryam.draft)).toBeVisible();
});

test('a message is sent after ten seconds, and then cannot be taken back', async ({ page }) => {
  await page.clock.install();
  await page.goto(HOME);
  await button(page, shop.slips.debt.yes).first().click();
  await expect(page.getByText(business.approvals.soon)).toBeVisible();
  await page.clock.runFor(UNDO_MS + 500);
  await expect(main(page).getByText(shop.slips.debt.done)).toBeVisible();
  await expect(button(main(page), ui.undo)).toHaveCount(0);
});

test('all links stay in the preview', async ({ page }) => {
  await page.goto(HOME);
  const hrefs = await page
    .locator('a[href]')
    .evaluateAll((all) => all.map((one) => one.getAttribute('href')!));
  expect(hrefs.filter((one) => !/^(\/preview|#)/.test(one)).map(pathOf)).toEqual([]);
});

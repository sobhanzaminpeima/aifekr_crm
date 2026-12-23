import { expect, test, type Locator, type Page } from '@playwright/test';
import { ui } from '../../src/messages/fa/ui';
import {
  admin,
  areas,
  business,
  compare,
  partner,
  start,
  store,
  till,
} from '../../src/messages/preview';
import { hrefOf, PLACE_NAMES, PLACES, type State } from '../../src/preview/areas/names';
import { samples } from '../../src/preview/samples';
import { choose, DESKTOP, expectAccessible, expectNoSideScroll, PHONE } from '../e2e/support';
import { outsideOf } from './support';

const button = (place: Page | Locator, name: string | RegExp) =>
  place.getByRole('button', { name, exact: true });
const main = (page: Page) => page.locator('#content');
const dialog = (page: Page) => page.getByRole('dialog');
const said = (page: Page, text: string | RegExp) => page.getByText(text).first();

// ---- Every page and state ------------------------------------------------------------------------

for (const theme of ['light', 'dark']) {
  test(`every page is accessible and quiet: ${theme}`, async ({ page, context, baseURL }) => {
    test.setTimeout(180_000);
    const complaints: string[] = [];
    page.on('console', (one) => one.type() === 'error' && complaints.push(one.text()));
    page.on('pageerror', (error) => complaints.push(String(error)));
    await choose(context, baseURL, { theme });
    for (const viewport of [PHONE, DESKTOP]) {
      await page.setViewportSize(viewport);
      for (const place of PLACE_NAMES) {
        const path = hrefOf(place);
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 }), path).toHaveCount(1);
        await test.step(`${path} ${viewport.width}`, () => expectAccessible(page));
      }
    }
    expect(complaints).toEqual([]);
  });
}

const sign: Partial<Record<State, string>> = {
  loading: ui.loading,
  error: areas.problem,
  forbidden: ui.noPermission.title,
};

test('every state of every page opens, says what it is and fits 360 px', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize(PHONE);
  for (const place of PLACE_NAMES) {
    for (const state of PLACES[place].states) {
      const path = hrefOf(place, state);
      await test.step(path, async () => {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
        const text = sign[state];
        if (text) await expect(main(page).getByText(text).first()).toBeAttached();
        await expectNoSideScroll(page);
        expect(await outsideOf(page)).toEqual([]);
        if (state !== 'normal') await expectAccessible(page);
      });
    }
  }
});

test('the first page leads to every area, and no link leads to nothing', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await page.goto('/preview');
  for (const place of PLACE_NAMES) {
    const link = page.getByRole('link', { name: areas.places[place], exact: true });
    await expect(link).toHaveAttribute('href', PLACES[place].path);
  }
  const links = new Set<string>();
  for (const place of PLACE_NAMES) {
    await page.goto(hrefOf(place));
    const found = await page
      .locator('a[href]')
      .evaluateAll((all) => all.map((one) => one.getAttribute('href')!));
    for (const one of found) {
      if (one.startsWith('/')) links.add(one);
      else await expect(page.locator(one), `${place} ${one}`).toBeAttached();
    }
  }
  expect(links.size).toBeGreaterThan(15);
  for (const link of links) expect((await request.get(link)).status(), link).toBe(200);
  expect((await request.get('/preview/shop/nothing')).status()).toBe(404);
});

test('the switch changes page and state, and a retry brings the page back', async ({ page }) => {
  await page.goto(hrefOf('admin'));
  await page.getByLabel(areas.tools.state).selectOption('error');
  await expect(said(page, areas.problem)).toBeVisible();
  await button(page, ui.retry).click();
  await expect(said(page, admin.home.alerts.sms.title)).toBeVisible();
  await page.getByLabel(areas.tools.place, { exact: true }).selectOption('cart');
  await expect(page.getByRole('heading', { level: 1, name: store.cart.title })).toBeVisible();
});

// ---- Super admin ---------------------------------------------------------------------------------

test('admin: a solved alert leaves the list, the next one gets the focus, and undo brings it back', async ({
  page,
}) => {
  await page.goto(hrefOf('admin'));
  const { sms, budget } = admin.home.alerts;
  await button(page, sms.act).press('Enter');
  await expect(page.getByRole('heading', { name: budget.title })).toBeFocused();
  await expect(said(page, admin.home.health.items.smsSpare)).toBeVisible();
  await button(page, ui.undo).click();
  await expect(said(page, sms.title)).toBeVisible();
  await button(page, budget.title).click();
  await page.getByRole('link', { name: budget.act }).click();
  await expect(page.getByRole('tab', { name: admin.models.tabs.limits })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

const models = admin.models;

test('models: for Iran, Anthropic cannot be chosen and says why', async ({ page }) => {
  await page.goto(hrefOf('models'));
  await button(page, `${models.route.change}: ${models.tasks.answer}`).click();
  for (const name of [models.model.names.strong, models.model.names.light]) {
    for (const option of await dialog(page).getByRole('radio', { name }).all()) {
      await expect(option).toBeDisabled();
    }
  }
  await expect(dialog(page).getByText(models.route.refusals.anthropic).first()).toBeVisible();
  await expect(dialog(page).getByText(models.route.refusals.region).first()).toBeVisible();
});

test('models: without a permitted provider AI is off for Iran only, and people take over', async ({
  page,
}) => {
  await page.goto(hrefOf('models'));
  const result = (region: 'iran' | 'abroad', model: string) =>
    models.check.goes.replace('{region}', models.regions[region]).replace('{model}', model);
  // One side in Iran, or a side that nobody knows, is enough.
  await expect(said(page, result('iran', models.model.names.large))).toBeVisible();
  await page.getByLabel(models.check.person).selectOption('unknown');
  await expect(said(page, result('iran', models.model.names.large))).toBeVisible();
  await page.getByLabel(models.check.person).selectOption('abroad');
  await expect(said(page, result('abroad', models.model.names.strong))).toBeVisible();

  await page.getByRole('tab', { name: models.tabs.providers }).click();
  await button(page, `${models.provider.stop}: ${models.provider.names.own}`).click();
  await button(page.getByRole('alertdialog'), models.provider.stop).click();
  const off = (region: string) => models.offTitle.replace('{region}', region);
  await expect(page.getByText(off(models.regions.iran))).toBeVisible();
  await expect(page.getByText(off(models.regions.abroad))).toHaveCount(0);
  await page.getByRole('tab', { name: models.tabs.routes }).click();
  await expect(main(page).getByText(models.route.off)).toHaveCount(4);
});

test('models: a new provider has no region, and no key is ever shown', async ({ page }) => {
  await page.goto(`${hrefOf('models')}?tab=providers`);
  await button(page, models.provider.add).click();
  await dialog(page).getByLabel(models.provider.name).fill('Claude Gate');
  await dialog(page).getByLabel(models.provider.address).fill('https://gate.example/v1');
  await button(dialog(page), models.provider.save).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(main(page).getByText(models.provider.nowhere)).toBeVisible();
  // Its name says what it is, so Iran stays closed also for a hidden address.
  await button(page, `${models.provider.permit}: Claude Gate`).click();
  await expect(
    dialog(page).getByRole('radio', { name: new RegExp(`^${models.regions.iran}`) }),
  ).toBeDisabled();
  await page.keyboard.press('Escape');
  await button(page, `${models.provider.replace}: ${models.provider.names.textyar}`).click();
  await expect(dialog(page).getByRole('textbox')).toHaveCount(0);
  await button(dialog(page), models.provider.replaceYes).click();
  await expect(main(page).getByText(models.provider.keyNew)).toBeVisible();
});

test('models: a changed route starts small and goes back; a low limit says that AI stops', async ({
  page,
}) => {
  await page.goto(hrefOf('models'));
  await button(page, `${models.route.change}: ${models.tasks.write}`).click();
  await dialog(page).getByRole('radio', { name: models.model.names.small }).first().check();
  await button(dialog(page), models.route.save).click();
  await expect(main(page).getByText(models.route.part)).toBeVisible();
  await button(page, models.route.back).click();
  await expect(main(page).getByText(models.route.part)).toHaveCount(0);

  await page.getByRole('tab', { name: models.tabs.limits }).click();
  await button(page, `${models.limit.change}: ${models.limit.names.clinic}`).click();
  await dialog(page).getByLabel(models.limit.field).fill('۵۰۰۰۰');
  await expect(dialog(page).getByText(models.limit.stops)).toBeVisible();
  await button(dialog(page), models.limit.save).click();
  await expect(main(page).getByText(models.limit.full)).toBeVisible();
});

// ---- Reseller ------------------------------------------------------------------------------------

test('partner: a new business, a renewal in the account, and nothing new while money is owed', async ({
  page,
}) => {
  const { home } = partner;
  await page.goto(hrefOf('partner'));
  await button(page, home.add).click();
  await button(dialog(page), home.form.save).click();
  await expect(dialog(page).getByText(home.form.phoneProblem)).toBeVisible();
  await dialog(page).getByLabel(home.form.name).fill('نان سحر');
  await dialog(page).getByLabel(home.form.phone).fill('۰۹۱۲۱۲۳۴۵۶۷');
  await dialog(page).getByRole('radio', { name: home.plans.basic }).check();
  await button(dialog(page), home.form.save).click();
  await expect(button(main(page), 'نان سحر')).toBeVisible();

  await button(page, home.names.saba).click();
  await expect(dialog(page).getByText(home.details.closed)).toBeVisible();
  await dialog(page)
    .getByRole('button', { name: home.renewNow.split('،')[0] })
    .click();
  // 8,715,000 + 70% of 990,000
  await expect(main(page).getByText('۹٬۴۰۸٬۰۰۰').first()).toBeVisible();

  await page.goto(hrefOf('partner', 'owing'));
  await expect(page.getByText(home.owing)).toBeVisible();
  await expect(button(page, home.add)).toHaveCount(0);
});

test('partner: the colour works at once, and an unfit colour is refused with its reason', async ({
  page,
}) => {
  const { brand } = partner;
  const { names, problems, label } = compare.brand;
  await page.goto(hrefOf('brand'));
  const accent = () =>
    page.evaluate(() => {
      const probe = document.body.appendChild(document.createElement('i'));
      probe.className = 'bg-action';
      const colour = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return colour;
    });
  const green = await accent();
  for (const [name, problem] of [
    ['yellow', 'too_light'],
    ['blue', 'like_waiting'],
    ['red', 'like_danger'],
    ['grey', 'grey'],
  ] as const) {
    await button(page, names[name]).click();
    await expect(page.getByText(problems[problem])).toBeVisible();
    await expect(button(page, brand.save)).toHaveCount(0);
    expect(await accent(), name).toBe(green);
  }
  await page.getByLabel(label).fill('سبز');
  await expect(page.getByText(problems.format)).toBeVisible();
  await button(page, names.purple).click();
  await expect.poll(accent).not.toBe(green);
  const purple = await accent();
  await button(page, brand.save).click();
  await page.getByRole('link', { name: partner.menu.home }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: partner.home.title })).toBeVisible();
  expect(await accent()).toBe(purple);
  expect(samples.purple).toBe('#8b5cf6');
});

// ---- Shop ----------------------------------------------------------------------------------------

test('shop: size is asked for, sold out cannot be chosen, and the cart counts', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await page.goto(hrefOf('product'));
  const size = (name: string) => page.getByRole('radio', { name });
  await expect(size('۴۴')).toBeDisabled();
  await button(page, store.product.add).click();
  await expect(page.getByText(store.product.sizeProblem)).toBeVisible();
  await expect(size('۳۶')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(size('۳۸')).toBeChecked();
  await button(page, store.product.add).click();
  await button(page, store.product.seeCart).click();
  await expect(page).toHaveURL(/\/preview\/shop\/cart$/);
  // 1,280,000 + 1,890,000, and from three million the delivery is free
  await expect(main(page).getByText('۳٬۱۷۰٬۰۰۰').first()).toBeVisible();
  await expect(main(page).getByText(store.cart.free, { exact: true })).toBeVisible();
  await button(page, /^برداشتن مانتو/).click();
  await expect(main(page).getByText('۹۰٬۰۰۰').first()).toBeVisible();
  await button(page, ui.undo).click();
  await expect(main(page).getByText(store.cart.free, { exact: true })).toBeVisible();
  await button(page, store.cart.next).click();
  await expect(page.getByText(store.cart.nextText)).toBeVisible();
});

// ---- Till ----------------------------------------------------------------------------------------

test('till: a whole sale with the keyboard only', async ({ page }) => {
  await page.goto(hrefOf('till'));
  const field = page.getByLabel(till.search);
  const basket = page.getByRole('complementary').getByRole('listitem');
  await expect(field).toBeFocused();
  // The label of a satin blouse, white, 40; as a reader types it, and in Persian digits.
  await page.keyboard.type('2230');
  await page.keyboard.press('Enter');
  await field.pressSequentially('۲۲۳۰');
  await page.keyboard.press('Enter');
  await expect(basket).toHaveCount(1);
  await expect(basket).toContainText('۲٬۵۶۰٬۰۰۰');
  await page.keyboard.press('+');
  await expect(basket).toContainText('۳٬۸۴۰٬۰۰۰');
  await page.keyboard.press('-');
  await expect(basket).toContainText('۲٬۵۶۰٬۰۰۰');

  // By name, with the sizes to choose from.
  await page.keyboard.type('هودی');
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeVisible();
  // The first size that is left has the focus, so Enter alone is enough.
  await expect(dialog(page).getByRole('listitem').getByRole('button').first()).toBeFocused();
  const piece = dialog(page).getByRole('button', { name: /XL/ }).first();
  await piece.focus();
  await page.keyboard.press('Enter');
  await expect(basket).toHaveCount(2);
  await expect(field).toBeFocused();
  await page.keyboard.type('zzz');
  await page.keyboard.press('Enter');
  await expect(page.getByText(till.none.replace('{text}', 'zzz'))).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(field).toHaveValue('');

  await page.keyboard.press('F9');
  await expect(button(dialog(page), new RegExp(`^${till.pay.card}`))).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(dialog(page).getByLabel(till.pay.received)).toBeFocused();
  await page.keyboard.type('1000000');
  await page.keyboard.press('Enter');
  await expect(dialog(page).getByText(/کم است/)).toBeVisible();
  await dialog(page).getByLabel(till.pay.received).fill('5000000');
  await page.keyboard.press('Enter');
  // 5,000,000 − (2,560,000 + 1,560,000)
  await expect(dialog(page).getByText('۸۸۰٬۰۰۰')).toBeVisible();
  await expect(button(dialog(page), till.pay.next)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(basket).toHaveCount(0);
  await expect(field).toBeFocused();
});

test('till: digits of a reader reach the field from anywhere, and the stock is a limit', async ({
  page,
}) => {
  await page.goto(hrefOf('till'));
  await button(page, new RegExp(business.products.names.satin)).focus();
  // Black, 40: three pieces.
  for (let time = 0; time < 4; time++) {
    await page.keyboard.type('2330');
    await page.keyboard.press('Enter');
  }
  await expect(page.getByText(/بیشتر از این موجود نیست/)).toBeVisible();
  await expect(page.getByRole('complementary').getByRole('listitem')).toContainText('۳٬۸۴۰٬۰۰۰');
});

test('till: without a connection it sells for cash, and sends when the connection is back', async ({
  page,
  context,
}) => {
  await page.goto(hrefOf('till'));
  await expect(page.getByLabel(till.search)).toBeFocused();
  await context.setOffline(true);
  await expect(page.getByText(till.offline.text)).toBeVisible();
  await page.keyboard.type('2230');
  await page.keyboard.press('Enter');
  await page.keyboard.press('F9');
  await expect(button(dialog(page), new RegExp(till.pay.card))).toBeDisabled();
  await expect(button(dialog(page), new RegExp(`^${till.pay.cash}`))).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog(page).getByLabel(till.pay.received)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog(page).getByText(till.pay.doneOffline)).toBeVisible();
  await button(dialog(page), till.pay.next).click();
  await context.setOffline(false);
  await expect(page.getByText(till.sent.replace('{count}', '۱'))).toBeVisible();
});

test('till: by touch on a phone, with every target large enough', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto(hrefOf('till'));
  await button(page, new RegExp(business.products.names.jeans)).click();
  const sizes = dialog(page).getByRole('listitem').getByRole('button');
  for (const one of await sizes.all()) {
    const box = (await one.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  await expectAccessible(page, '[role="dialog"]');
  await sizes.first().click();
  await expect(dialog(page)).toHaveCount(0);
  const pay = page.getByRole('button', { name: ui.frame.pay });
  expect((await pay.boundingBox())!.height).toBeGreaterThanOrEqual(64);
  await pay.click();
  await button(dialog(page), new RegExp(till.pay.card)).click();
  await button(dialog(page), till.pay.paid).click();
  await expect(dialog(page).getByText(till.pay.done)).toBeVisible();
  await expectAccessible(page, '[role="dialog"]');
});

// ---- Sign-in and setup ---------------------------------------------------------------------------

test('sign-in: phone, code, business; nothing typed leaves the browser', async ({ page }) => {
  const { signin } = start;
  const sent: string[] = [];
  page.on('request', (one) => {
    if (one.method() !== 'GET' || /1234567|13579/.test(one.url())) sent.push(one.url());
  });
  await page.goto(hrefOf('signin'));
  await page.getByLabel(signin.phone).fill('۱۲۳');
  await page.keyboard.press('Enter');
  await expect(page.getByText(signin.phoneProblem)).toBeVisible();
  await page.getByLabel(signin.phone).fill('۰۹۱۲۱۲۳۴۵۶۷');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: signin.codeTitle })).toBeFocused();
  const code = page.getByLabel(signin.code);
  await expect(code).toHaveAttribute('autocomplete', 'one-time-code');
  await code.fill('۱۳۵');
  await page.keyboard.press('Enter');
  await expect(page.getByText(signin.codeProblem)).toBeVisible();
  await code.fill('۱۳۵۷۹');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: signin.chooseTitle })).toBeFocused();
  const kept = await page.evaluate(() =>
    JSON.stringify([localStorage, sessionStorage, document.cookie]),
  );
  expect(kept).not.toMatch(/1234567|13579|۱۳۵۷۹/);
  expect(sent).toEqual([]);

  await page.goto(hrefOf('signin', 'blocked'));
  await button(page, signin.passkey).click();
  await expect(page.getByText(signin.passkeyText)).toBeVisible();
});

test('setup: four questions with a way back, then the first suggestion', async ({ page }) => {
  const { setup } = start;
  await page.goto(hrefOf('setup'));
  await button(page, setup.next).click();
  await expect(page.getByText(setup.name.problem)).toBeVisible();
  await page.getByLabel(setup.name.label).fill('نان سحر');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: setup.industry.title })).toBeFocused();
  await button(page, setup.back).click();
  await expect(page.getByLabel(setup.name.label)).toHaveValue('نان سحر');
  await button(page, setup.next).click();
  const industry = setup.industry.options[8];
  await page.getByLabel(setup.industry.label).selectOption(industry);
  await button(page, setup.next).click();
  await page.getByRole('radio', { name: setup.region.iran, exact: false }).first().check();
  await button(page, setup.next).click();
  await page.getByLabel(setup.channels.options.telegram).check();
  await button(page, setup.channels.save).click();
  await expect(
    page.getByRole('heading', { level: 1, name: setup.ready.title.replace('{name}', 'نان سحر') }),
  ).toBeFocused();
  await expect(said(page, setup.ready.why.replace('{industry}', industry))).toBeVisible();
  await button(page, setup.ready.yes).click();
  await expect(said(page, setup.ready.done)).toBeVisible();
  await page.getByRole('button', { name: setup.ready.connectAct }).click();
  await expect(dialog(page).getByText(setup.ready.connectSteps[0])).toBeVisible();
  await expectAccessible(page, '[role="dialog"]');
});

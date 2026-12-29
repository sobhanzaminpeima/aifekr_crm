import { expect, test, type Page } from '@playwright/test';
import { admin, partner, start, till } from '../../src/messages/preview';
import { hrefOf, PLACE_NAMES, PLACES, type Place, type State } from '../../src/preview/areas/names';
import { choose } from '../e2e/support';

/* Pictures for people, in test-results/look/areas: every page, and the states that look different. */
const FOLDER = 'test-results/look/areas';
const SIZES = { 360: 740, 1440: 900 } as const;

async function shot(page: Page, place: Place, state: State, end: string) {
  await page.goto(hrefOf(place, state));
  await expect(page.locator('#content')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: `${FOLDER}/${place}${state === 'normal' ? '' : `-${state}`}-${end}.png`,
    fullPage: place !== 'till',
  });
}

for (const [width, height] of Object.entries(SIZES)) {
  test(`pictures of the areas at ${width} px`, async ({ page, context, baseURL }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: Number(width), height });
    await choose(context, baseURL, { theme: 'light' });
    for (const place of PLACE_NAMES) {
      for (const state of PLACES[place].states) await shot(page, place, state, `${width}-light`);
    }
    await choose(context, baseURL, { theme: 'dark' });
    for (const place of PLACE_NAMES) await shot(page, place, 'normal', `${width}-dark`);
  });
}

/** What opens after a click: the parts of the models page, the drawers and the later steps. */
for (const [width, height] of Object.entries(SIZES)) {
  test(`pictures of what opens at ${width} px`, async ({ page, context, baseURL }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: Number(width), height });
    await choose(context, baseURL, { theme: 'light' });
    const press = (name: string | RegExp) => page.getByRole('button', { name }).first().click();
    const keep = async (name: string, fullPage = false) => {
      // A new transition cancels the old Animation.finished promise. Check the current
      // animations on each frame so the replacement also finishes before the picture.
      await page.waitForFunction(() =>
        document.getAnimations().every((animation) => animation.playState === 'finished'),
      );
      await page.screenshot({ path: `${FOLDER}/open-${name}-${width}-light.png`, fullPage });
    };
    for (const tab of ['providers', 'models', 'limits']) {
      await page.goto(`${hrefOf('models')}?tab=${tab}`);
      await expect(page.getByRole('tabpanel')).toBeVisible();
      await keep(`models-${tab}`, true);
    }
    await page.goto(hrefOf('models'));
    await press(`${admin.models.route.change}: ${admin.models.tasks.answer}`);
    await keep('models-route');
    await page.goto(hrefOf('partner'));
    await press(partner.home.names.saba);
    await keep('partner-business');
    await page.goto(hrefOf('till'));
    await page.getByLabel(till.search).fill('آوا');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await keep('till-sizes');
    await page.getByRole('dialog').getByRole('listitem').getByRole('button').first().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.keyboard.press('F9');
    await expect(page.getByRole('dialog')).toBeVisible();
    await keep('till-pay');
    await press(new RegExp(`^${till.pay.cash}`));
    await page.getByLabel(till.pay.received).fill('۲۰۰۰۰۰۰');
    await keep('till-cash');
    await page.goto(hrefOf('setup', 'resume'));
    await page.getByRole('radio').first().check();
    await press(start.setup.next);
    await page.getByLabel(start.setup.channels.options.telegram).check();
    await press(start.setup.channels.save);
    await expect(page.getByText(start.setup.ready.goNote)).toBeVisible();
    await keep('setup-ready', true);
  });
}

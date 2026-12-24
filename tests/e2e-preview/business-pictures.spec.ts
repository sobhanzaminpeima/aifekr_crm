import { expect, test, type Page } from '@playwright/test';
import { hrefOf, PAGES, STATES, type Address } from '../../src/preview/business/names';
import { choose } from '../e2e/support';

/* Pictures for people, in test-results/look/business: every page of the prototype. */
const FOLDER = 'test-results/look/business';
const SIZES = { 360: 740, 1440: 900 } as const;
const nameOf = ({ trade, screen, id, person, state }: Address) =>
  [trade, screen, id, person, state].filter(Boolean).join('-');

async function shot(page: Page, address: Address, end: string) {
  await page.goto(hrefOf(address));
  await expect(page.locator('#content')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const fullPage = address.screen !== 'messages';
  await page.screenshot({ path: `${FOLDER}/${nameOf(address)}-${end}.png`, fullPage });
}

for (const [width, height] of Object.entries(SIZES)) {
  test(`pictures of the business area at ${width} px`, async ({ page, context, baseURL }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: Number(width), height });
    await choose(context, baseURL, { theme: 'light' });
    for (const address of PAGES) await shot(page, address, `${width}-light`);
    for (const state of STATES.slice(1)) {
      if (state !== 'forbidden') await shot(page, { screen: 'home', state }, `${width}-light`);
    }
    for (const screen of ['messages', 'customers', 'pipeline', 'approvals'] as const) {
      await shot(page, { screen, state: 'busy' }, `${width}-light`);
    }
    await shot(page, { screen: 'approvals', state: 'forbidden' }, `${width}-light`);
    await choose(context, baseURL, { theme: 'dark' });
    for (const address of PAGES.filter(({ trade }) => !trade)) {
      await shot(page, address, `${width}-dark`);
    }
  });
}

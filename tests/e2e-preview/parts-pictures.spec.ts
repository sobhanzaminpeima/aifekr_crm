import { expect, test, type Page } from '@playwright/test';
import { ui } from '../../src/messages/fa/ui';
import { FRAMES, GROUPS, groupHref } from '../../src/preview/groups/names';
import { choose } from '../e2e/support';

/* Pictures for people, in test-results/look/parts: the whole page of each group and frame. */
const FOLDER = 'test-results/look/parts';
const SIZES = { 360: 740, 1440: 900 } as const;

async function shot(page: Page, name: string, fullPage: boolean) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${FOLDER}/${name}.png`, fullPage });
}

for (const [width, height] of Object.entries(SIZES)) {
  test(`pictures of the parts at ${width} px`, async ({ page, context, baseURL }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: Number(width), height });
    for (const theme of ['light', 'dark']) {
      await choose(context, baseURL, { theme });
      const end = `${width}-${theme}`;
      for (const group of GROUPS) {
        await page.goto(groupHref(group));
        await expect(page.locator('#content')).toBeVisible();
        await shot(page, `${group}-${end}`, true);
      }
      await page.keyboard.press('Escape');
      await page.goto(groupHref('command'));
      await page.getByRole('button', { name: ui.command.label }).click();
      await page.getByRole('combobox').fill('م');
      await expect(page.getByRole('option').nth(1)).toBeVisible();
      await shot(page, `command-open-${end}`, false);
      for (const frame of FRAMES) {
        await page.goto(`/preview/frames/${frame}`);
        await shot(page, `frame-${frame}-${end}`, false);
      }
    }
    await choose(context, baseURL, { theme: 'light' });
    for (const group of GROUPS) {
      await page.goto(groupHref(group, 'long'));
      await shot(page, `${group}-${width}-long`, true);
    }
  });
}

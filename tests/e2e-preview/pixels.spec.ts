import { expect, test } from '@playwright/test';
import { MAIN, open, SIZES } from './screens';
import { followBrowser, showTheme } from './support';

/*
 * The main screens against the pictures in docs/screens. Only on Windows, see
 * playwright.preview.config.ts. After a wanted change of the look:
 *   node tools/e2e.mjs --config playwright.preview.config.ts --project=pixels --update-snapshots
 * and look at every changed picture before it is committed.
 */
test.use({ contextOptions: { reducedMotion: 'reduce' } });

for (const [name, path] of Object.entries(MAIN)) {
  test(`${name} looks as in docs/screens`, async ({ page }) => {
    await followBrowser(page);
    await page.setViewportSize(SIZES[360]);
    await open(page, path);
    // The switch of the preview is not a part of the product. The page allows no added style sheet.
    await page.locator('[data-preview-tools]').evaluate((bar) => {
      (bar as HTMLElement).style.display = 'none';
    });
    for (const [size, viewport] of Object.entries(SIZES)) {
      await page.setViewportSize(viewport);
      for (const colorScheme of ['light', 'dark'] as const) {
        await showTheme(page, colorScheme);
        // Soft: one run shows everything that has changed.
        await expect.soft(page).toHaveScreenshot(`${name}-${size}-${colorScheme}.png`, {
          maxDiffPixels: 60,
        });
      }
    }
  });
}

import { expect, test } from '@playwright/test';
import { MAIN, open, SIZES } from './screens';

/*
 * What stands on the main screens and in which order: headings, buttons, links, fields and texts, as
 * assistive technology gets them. It does not depend on how a system draws a font, so it runs
 * everywhere, also on GitHub. pixels.spec.ts looks at the same screens as pictures, only on Windows.
 *
 * It is compared as plain text and not by toMatchAriaSnapshot, which leaves out some texts when it
 * writes a file and would not notice when they change.
 */
for (const [name, path] of Object.entries(MAIN)) {
  test(`${name} has the same structure`, async ({ page }) => {
    for (const size of [360, 1440] as const) {
      await page.setViewportSize(SIZES[size]);
      await open(page, path);
      // The page may still be taking over from the server, for example to set the focus.
      await expect(async () => {
        expect(await page.locator('body').ariaSnapshot()).toMatchSnapshot(`${name}-${size}.txt`);
      }).toPass({ timeout: 5000 });
    }
  });
}

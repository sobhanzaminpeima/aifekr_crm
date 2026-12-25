import { AxeBuilder } from '@axe-core/playwright';
import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test';

export const PHONE = { width: 360, height: 740 };
export const DESKTOP = { width: 1280, height: 800 };

/** The choices of a person, as the switches of the page save them. */
export async function choose(
  context: BrowserContext,
  baseURL: string | undefined,
  choices: { theme?: string; locale?: string; pseudo?: 'on' },
) {
  const cookies = Object.entries(choices).map(([name, value]) => ({
    name: `__Host-crm-${name}`,
    value,
    url: baseURL!.replace('http:', 'https:'),
    secure: true,
  }));
  await context.addCookies(cookies);
}

/**
 * Automatic checks for WCAG 2.2 A and AA, and the good practice rules of axe. While a menu or a list
 * is open, Base UI hides the page behind it and puts focus guards around it, which axe reports. Then
 * give the `popup`, and only its own content is checked.
 */
export async function expectAccessible(page: Page, popup?: string) {
  // Base UI mounts an invisible popup one frame before its entrance animation starts.
  // getAnimations() alone can return an empty list in that frame.
  if (popup) {
    const panel = page.locator(popup);
    await expect(panel).toBeVisible();
    await expect(panel).not.toHaveAttribute('data-starting-style');
    await expect(panel).toHaveCSS('opacity', '1');
  }
  // axe must not measure colours in the middle of a transition.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
  // Otherwise axe opens an empty page for every check, only for frames of other hosts, and takes
  // twice as long. We have no frames; if that changes, this has to change too.
  expect(page.frames()).toHaveLength(1);
  const axe = new AxeBuilder({ page }).setLegacyMode();
  // A popup stands outside the landmarks of the page by its nature.
  if (popup) axe.include(popup).disableRules('region');
  const { violations } = await axe.analyze();
  const found = violations.map(({ id, nodes }) => ({ id, where: nodes.map((n) => n.html) }));
  expect(found).toEqual([]);
}

/**
 * React has taken over the page from the server. Before that, it would put its own text back
 * and remove what a test has added. A quiet network does not prove it on a busy computer.
 */
export const alive = (place: Locator) =>
  expect
    .poll(() => place.evaluate((one) => Object.keys(one).some((key) => key.startsWith('__react'))))
    .toBe(true);

export async function expectNoSideScroll(page: Page) {
  const extra = await page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    return scrollWidth - clientWidth;
  });
  expect(extra).toBe(0);
}

import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { business } from '../../src/messages/preview';
import { choose, DESKTOP, expectAccessible, expectNoSideScroll, PHONE } from '../e2e/support';

/** Everything that a box cuts off or that stands beside the window. */
export const outsideOf = (page: Page) =>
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

/** Lets the page follow the browser, so that `showTheme` can change the theme without a new load. */
export const followBrowser = (page: Page) =>
  choose(page.context(), test.info().project.use.baseURL, { theme: 'system' });

/** Changes the theme and proves it by the colour behind the page, not by the setting alone. */
export async function showTheme(page: Page, colorScheme: 'light' | 'dark') {
  await page.emulateMedia({ colorScheme });
  const isDark = () =>
    page.evaluate(() => {
      const pen = document.createElement('canvas').getContext('2d')!;
      pen.fillStyle = getComputedStyle(document.body).backgroundColor;
      pen.fillRect(0, 0, 1, 1);
      const [red, green, blue] = pen.getImageData(0, 0, 1, 1).data;
      return red! + green! + blue! < 384;
    });
  await expect.poll(isDark, `the page is ${colorScheme}`).toBe(colorScheme === 'dark');
}

/** One title, and no serious problem for assistive technology on a phone and a desktop, light and dark. */
export async function expectAccessibleEverywhere(page: Page) {
  for (const viewport of [PHONE, DESKTOP]) {
    await page.setViewportSize(viewport);
    for (const colorScheme of ['light', 'dark'] as const) {
      await showTheme(page, colorScheme);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await test.step(`${colorScheme} ${viewport.width}`, () => expectAccessible(page));
    }
  }
}

/** Buttons and links whose own words do not fit into them. */
const tooFull = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('button, a, h1, h2, h3, label')]
      .filter((one) => !one.querySelector('.sr-only, .truncate'))
      // One pixel wide: only for screen readers.
      .filter((one) => one.clientWidth > 1 && one.scrollWidth > one.clientWidth + 1)
      .map((one) => one.outerHTML.slice(0, 160)),
  );

/**
 * The text size that a person sets in the browser, from now on. The answer changes it again; when
 * its session with the browser ends, the size goes back, so it must stay open.
 */
export async function textSize(page: Page) {
  const client = await page.context().newCDPSession(page);
  return async (percent: number) => {
    const standard = Math.round((16 * percent) / 100);
    await client.send('Page.setFontSizes', { fontSizes: { standard, fixed: standard - 3 } });
    const now = () => page.evaluate(() => getComputedStyle(document.documentElement).fontSize);
    await expect.poll(now).toBe(`${standard}px`);
  };
}

/** Each address is asked once by each worker, however many pages lead to it. */
const known = new Set<string>();

async function expectLinksLead(page: Page, request: APIRequestContext) {
  const links = await page
    .locator('a[href]')
    .evaluateAll((all) => all.map((one) => one.getAttribute('href')!));
  expect(links.length).toBeGreaterThan(0);
  for (const link of new Set(links)) {
    if (!link.startsWith('/')) {
      await expect(page.locator(link), link).toBeAttached();
      continue;
    }
    if (known.has(link)) continue;
    const answer = await request.get(link);
    expect(answer.status(), link).toBe(200);
    expect(await answer.text(), link).not.toContain(business.missing.title);
    known.add(link);
  }
}

/**
 * Everything that is true for every page, after loading it once: one title, no serious problem for
 * assistive technology in both themes, nothing beside the window, no dead link, no complaint in the
 * console, nothing asked from another host, and the text at 200%.
 */
export async function expectWholePage(page: Page, request: APIRequestContext, path: string) {
  // Loading once and measuring eight times takes longer than one short test may.
  test.setTimeout(60_000);
  const complaints: string[] = [];
  page.on('console', (one) => one.type() === 'error' && complaints.push(one.text()));
  page.on('pageerror', (error) => complaints.push(String(error)));
  // Outside addresses are blocked in some countries, so a page must be complete without them.
  const own = new URL(test.info().project.use.baseURL!).origin;
  await page.route(
    (url) => /^https?:$/.test(url.protocol) && url.origin !== own,
    (route) => {
      complaints.push(`asked from outside: ${route.request().url()}`);
      return route.abort();
    },
  );
  await followBrowser(page);
  await page.setViewportSize(PHONE);
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expectAccessibleEverywhere(page);
  for (const viewport of [PHONE, DESKTOP]) {
    await page.setViewportSize(viewport);
    await expectNoSideScroll(page);
    expect(await outsideOf(page), `${viewport.width}`).toEqual([]);
    await expectLinksLead(page, request);
  }
  const setTextSize = await textSize(page);
  await setTextSize(200);
  for (const width of [360, 1440]) {
    await test.step(`text 200% at ${width}`, async () => {
      await page.setViewportSize({ width, height: 800 });
      await expectNoSideScroll(page);
      expect(await outsideOf(page), `text 200% at ${width}: beside the window`).toEqual([]);
      expect(await tooFull(page), `text 200% at ${width}: too full`).toEqual([]);
    });
  }
  expect(complaints).toEqual([]);
}

/** The different addresses to which these pages lead, as the server writes them. */
export async function linksOf(request: APIRequestContext, paths: string[]) {
  const links = new Set<string>();
  for (const path of paths) {
    const html = await (await request.get(path)).text();
    for (const [, href] of html.matchAll(/<a\b[^>]*?\shref="(\/[^"]*)"/g)) links.add(href!);
  }
  return links;
}

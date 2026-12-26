import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { messagesOf } from '../../src/messages';
import { choose, DESKTOP, expectAccessible, expectNoSideScroll, PHONE } from './support';

const { fa, en } = messagesOf;

test('home is Persian, right-to-left, asks no outside host and uses our own font', async ({
  page,
  baseURL,
}) => {
  const hosts = new Set<string>();
  const problems: string[] = [];
  page.on('request', (request) => hosts.add(new URL(request.url()).host));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  page.on('pageerror', (error) => problems.push(String(error)));
  await page.setViewportSize(PHONE);

  await page.goto('/', { waitUntil: 'networkidle' });

  await expect(page).toHaveTitle(fa.app.name);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(fa.home.heading);
  await expect(page.locator('html')).toHaveAttribute('lang', 'fa');
  await expect(page.locator('main')).toHaveCSS('direction', 'rtl');
  const fonts = await page.evaluate(() =>
    [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family),
  );
  expect(fonts.length).toBeGreaterThan(0);
  const size = await page.evaluate(() => {
    const files = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const sum = (end: RegExp) =>
      files
        .filter((f) => end.test(new URL(f.name).pathname))
        .reduce((n, f) => n + f.encodedBodySize, 0);
    return { js: sum(/\.js$/), css: sum(/\.css$/), fonts: sum(/\.woff2$/) };
  });
  console.log('first load in bytes, compressed:', JSON.stringify(size));
  expect(size.js).toBeLessThan(260_000);
  expect([...hosts]).toEqual([new URL(baseURL!).host]);
  expect(problems).toEqual([]);
});

for (const [name, viewport] of Object.entries({ PHONE, DESKTOP })) {
  test(`the shell fits and every link of it works: ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/showcase');
    await expectNoSideScroll(page);
    await expect(page.getByRole('navigation', { name: fa.ui.nav.main })).toHaveCount(1);
    await expect(
      page.getByRole('navigation').getByRole('link', { name: fa.ui.nav.today }),
    ).toHaveAttribute('aria-current', 'page');
    const links = await page
      .getByRole('link')
      .evaluateAll((all) => all.map((link) => (link as HTMLAnchorElement).href));
    for (const link of new Set(links)) expect((await page.request.get(link)).status()).toBe(200);
  });
}

test('the skip link is the first stop and leads to the content', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: fa.ui.nav.skip })).toBeFocused();
  await expect(page.getByRole('link', { name: fa.ui.nav.skip })).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
});

test('the theme works at once and is in the first HTML after a reload', async ({ page }) => {
  await page.goto('/');
  const html = page.locator('html');
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await expect(html).toHaveAttribute('data-theme', 'light');
  const light = await background();

  await page.getByRole('radio', { name: fa.ui.theme.dark }).check({ force: true });
  await expect(html).toHaveAttribute('data-theme', 'dark');
  const dark = await background();
  expect(dark).not.toBe(light);

  // No flash: the server already writes the theme, before any script runs.
  const response = await page.reload();
  expect(await response!.text()).toMatch(/<html[^>]*data-theme="dark"/);
  expect(await background()).toBe(dark);
  await expect(page.getByRole('radio', { name: fa.ui.theme.dark })).toBeChecked();

  // "Same as device" follows the device without a reload.
  await page.getByRole('radio', { name: fa.ui.theme.system }).check({ force: true });
  await page.emulateMedia({ colorScheme: 'light' });
  expect(await background()).toBe(light);
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await background()).toBe(dark);
});

test('light stays the default on a device that prefers dark', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(248, 249, 251)');
});

test('the language can be changed on a phone and turns the page around', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto('/showcase');
  await page.getByRole('button', { name: fa.ui.nav.more }).click();
  await page.getByRole('dialog').getByText(fa.ui.language.en).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(en.showcase.title);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(en.home.heading);
  await page.getByText(en.ui.language.fa).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(fa.home.heading);
});

test('the side menu collapses and stays collapsed', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto('/showcase');
  await page.getByRole('button', { name: fa.ui.nav.collapse }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: fa.ui.nav.expand })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(
    page.getByRole('navigation').getByRole('link', { name: fa.ui.nav.today }),
  ).toBeVisible();
});

test('a visitor tries the sample, finds the prices and can sign up', async ({ page }) => {
  for (const viewport of [PHONE, DESKTOP]) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    const links = await page
      .getByRole('link')
      .evaluateAll((all) => all.map((link) => (link as HTMLAnchorElement).href));
    expect(links.length).toBeGreaterThan(5);
    for (const link of new Set(links)) expect((await page.request.get(link)).status()).toBe(200);

    await page.getByRole('button', { name: fa.site.sample.yes, exact: true }).click();
    await expect(page.getByText(fa.site.sample.done)).toBeVisible();
    await expectAccessible(page);

    await page.getByRole('link', { name: fa.site.nav.pricing }).first().click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(fa.site.pricing.title);
    await expect(page.locator('main').getByText('تومان').first()).toBeVisible();
    await expectNoSideScroll(page);
    await expectAccessible(page);
    await page.getByRole('link', { name: fa.site.pricing.international }).click();
    const elsewhere = page.getByRole('link', { name: fa.site.pricing.international });
    await expect(elsewhere).toHaveAttribute('aria-current', 'page');
    // No price of one region stands in the list of the other.
    await expect(page.locator('main').getByText(/[۰-۹] تومان/)).toHaveCount(0);
    await page.goto('/');
    await page.getByRole('link', { name: fa.site.start }).first().click();
    await expect(page).toHaveURL('/signin');
  }
});

test('an unknown address gives a Persian page with status 404', async ({
  page,
  context,
  baseURL,
}) => {
  const response = await page.goto('/no-such-page');
  expect(response!.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(fa.notFound.title);
  await page.getByRole('link', { name: fa.ui.backToToday }).click();
  await expect(page).toHaveURL('/');
  await choose(context, baseURL, { locale: 'en' });
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(en.notFound.title);
});

test('the number plans of phones are not in the files of the browser', () => {
  const files = readdirSync('.next/static', { recursive: true, encoding: 'utf8' }).filter((file) =>
    file.endsWith('.js'),
  );
  expect(files.length).toBeGreaterThan(3);
  for (const file of files) {
    expect(readFileSync(`.next/static/${file}`, 'utf8'), file).not.toContain(
      'country_calling_codes',
    );
  }
});

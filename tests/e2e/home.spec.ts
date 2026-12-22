import { expect, test } from '@playwright/test';
import messages from '../../src/messages/fa.json' with { type: 'json' };

test.use({ viewport: { width: 360, height: 740 } });

test('home page is right-to-left, fits 360 px and asks no outside host', async ({
  page,
  baseURL,
}) => {
  const hosts = new Set<string>();
  page.on('request', (request) => hosts.add(new URL(request.url()).host));

  await page.goto('/', { waitUntil: 'networkidle' });

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(messages.home.heading);
  await expect(page.getByText(messages.home.text)).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fa');
  await expect(page.locator('main')).toHaveCSS('direction', 'rtl');
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  expect([...hosts]).toEqual([new URL(baseURL!).host]);
});

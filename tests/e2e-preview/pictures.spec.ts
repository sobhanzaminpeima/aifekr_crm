import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { compare } from '../../src/messages/preview';
import { DIRECTIONS } from '../../src/preview/view';
import { choose } from '../e2e/support';

/*
 * Pictures for people, in test-results/look/directions. Everything is what a person sees without
 * scrolling. The same conversation and the same risky slip are open in every direction.
 */
const FOLDER = 'test-results/look/directions';
const SCREENS = {
  home: 'home',
  messages: 'messages?talk=maryam',
  approval: 'approval?slip=coupon',
} as const;
const SIZES = { 360: 740, 1440: 900 } as const;

// The overview is made of the pictures before it, so this file runs in its order.
test.describe.configure({ mode: 'default' });

for (const direction of DIRECTIONS) {
  test(`pictures of direction ${direction}`, async ({ page, context, baseURL }) => {
    const letter = direction.toUpperCase();
    const shot = (name: string) => page.screenshot({ path: `${FOLDER}/${letter}-${name}.png` });
    for (const theme of ['light', 'dark']) {
      await choose(context, baseURL, { theme });
      for (const [width, height] of Object.entries(SIZES)) {
        await page.setViewportSize({ width: Number(width), height });
        for (const [screen, address] of Object.entries(SCREENS)) {
          await page.goto(`/preview/${direction}/${address}`);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
          await page.evaluate(() => document.fonts.ready);
          await shot(`${screen}-${width}-${theme}`);
        }
      }
    }
    await choose(context, baseURL, { theme: 'light' });
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(`/preview/${direction}/messages`);
    await shot('messages-list-360-light');
  });
}

test('one overview of each direction', async ({ page }) => {
  await page.setViewportSize({ width: 1800, height: 1180 });
  const picture = (name: string, width: number) => {
    const data = readFileSync(`${FOLDER}/${name}.png`).toString('base64');
    return `<img src="data:image/png;base64,${data}" width="${width}">`;
  };
  for (const letter of DIRECTIONS.map((direction) => direction.toUpperCase())) {
    const row = (size: number, width: number) =>
      `<p>${Object.keys(SCREENS)
        .map((screen) => picture(`${letter}-${screen}-${size}-light`, width))
        .join('')}</p>`;
    await page.setContent(
      `<style>body{margin:24px;background:#777}p{display:flex;gap:24px;justify-content:center;margin:0 0 24px}</style>` +
        `<body dir="rtl">${row(360, 360)}${row(1440, 568)}`,
    );
    await page.screenshot({ path: `${FOLDER}/${letter}-overview.png` });
  }
});

test('pictures of the page that compares them', async ({ page, context, baseURL }) => {
  await choose(context, baseURL, { theme: 'light' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/preview');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(compare.title);
  await page.screenshot({ path: `${FOLDER}/compare-1440.png` });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.screenshot({ path: `${FOLDER}/compare-360.png` });
});

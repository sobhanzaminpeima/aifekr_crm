import { expect, test, type Page } from '@playwright/test';
import { ui } from '../../src/messages/fa/ui';
import { business, shop, store, till } from '../../src/messages/preview';
import { PHONE } from '../e2e/support';
import { MAIN } from './screens';

/*
 * The limits of docs/DESIGN.md, "Standards for 2026", on a mid-range phone with slow mobile
 * internet. The numbers for the line are those of Lighthouse for a phone: 1.6 Mbit/s and 150 ms.
 * Lighthouse makes the processor four times slower. That would be a different phone on every
 * computer, so the same sum is timed first: the phone is one that needs `PHONE_SUM` ms for it.
 */
const LINE = { latency: 150, downloadThroughput: 204_800, uploadThroughput: 96_000 };
const PHONE_SUM = 165;
const LIMIT = { largest: 2500, answer: 200, shift: 0.1 } as const;

test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

type Seen = { largest: number; shift: number; answer: number };
const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: Seen }).seen);

/** How many times slower this computer has to be. */
let slower = 1;
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  const times = await page.evaluate(() =>
    Array.from({ length: 15 }, () => {
      const start = performance.now();
      let sum = 0;
      for (let step = 0; step < 3e6; step++) sum = (sum + Math.sqrt(step) * 7) % 1000;
      return performance.now() - start + (sum < 0 ? 1 : 0);
    }),
  );
  await page.close();
  const own = times.sort((a, b) => a - b)[7]!;
  slower = Math.max(1, PHONE_SUM / own);
  console.log(`    the sum takes ${own.toFixed(1)} ms, so ${slower.toFixed(1)} times slower`);
});

async function slowPhone(page: Page) {
  const client = await page.context().newCDPSession(page);
  await client.send('Network.enable');
  await client.send('Network.setCacheDisabled', { cacheDisabled: true });
  await client.send('Network.emulateNetworkConditions', { offline: false, ...LINE });
  await client.send('Emulation.setCPUThrottlingRate', { rate: slower });
  await page.addInitScript(() => {
    const now = { largest: 0, shift: 0, answer: 0 };
    Object.assign(window, { seen: now });
    const watch = (type: string, use: (entry: PerformanceEntry) => void, more = {}) =>
      new PerformanceObserver((list) => list.getEntries().forEach(use)).observe({
        type,
        buffered: true,
        ...more,
      });
    watch('largest-contentful-paint', (entry) => (now.largest = entry.startTime));
    watch('layout-shift', (entry) => {
      const { value, hadRecentInput } = entry as unknown as {
        value: number;
        hadRecentInput: boolean;
      };
      if (!hadRecentInput) now.shift += value;
    });
    watch(
      'event',
      (entry) => {
        if ((entry as unknown as { interactionId: number }).interactionId) {
          now.answer = Math.max(now.answer, entry.duration);
        }
      },
      { durationThreshold: 16 },
    );
  });
}

const report = (name: string, { largest, shift, answer }: Seen) =>
  console.log(
    `    ${name}: largest content ${Math.round(largest)} ms, shift ${shift.toFixed(3)}` +
      (answer ? `, answer ${Math.round(answer)} ms` : ''),
  );

for (const [name, path] of Object.entries(MAIN)) {
  test(`${name} is there in time and does not jump`, async ({ page }) => {
    await slowPhone(page);
    await page.goto(path, { waitUntil: 'networkidle' });
    const now = await seen(page);
    report(name, now);
    expect(now.largest).toBeGreaterThan(0);
    expect(now.largest).toBeLessThanOrEqual(LIMIT.largest);
    expect(now.shift).toBeLessThan(LIMIT.shift);
  });
}

/** One touch of each main task, and what shows that it has worked. */
const touches: Record<string, (page: Page) => Promise<void>> = {
  home: async (page) => {
    await page.getByRole('button', { name: shop.slips.debt.yes, exact: true }).first().tap();
    await expect(page.getByRole('button', { name: ui.undo, exact: true })).toBeVisible();
  },
  messages: async (page) => {
    await page.getByRole('button', { name: ui.talk.send, exact: true }).tap();
    await expect(page.getByRole('log').getByText(shop.talks.maryam.draft)).toBeVisible();
  },
  products: async (page) => {
    await page.getByRole('button', { name: business.products.add, exact: true }).tap();
    await expect(page.getByLabel(business.products.form.name)).toBeVisible();
  },
  shop: async (page) => {
    await page.getByText('۴۰', { exact: true }).tap();
    await page.getByRole('button', { name: store.product.add, exact: true }).tap();
    await expect(page.getByRole('button', { name: store.product.seeCart })).toBeVisible();
  },
  till: async (page) => {
    await page.getByRole('button', { name: till.groups.knits, exact: true }).tap();
    await page.getByRole('button', { name: new RegExp(till.goods.vest) }).tap();
    await expect(page.getByRole('dialog')).toBeVisible();
  },
};

/**
 * The best of three fresh pages, so that another program on this computer does not decide: measured on
 * a busy one, the same work of 8 ms took up to 369. What is slow in the page itself is slow every time.
 */
const TRIES = 3;
for (const [name, touch] of Object.entries(touches)) {
  test(`${name} answers a touch in time`, async ({ context }) => {
    test.setTimeout(60_000);
    const answers: number[] = [];
    for (let i = 0; i < TRIES; i++) {
      const page = await context.newPage();
      await slowPhone(page);
      await page.goto(MAIN[name]!, { waitUntil: 'networkidle' });
      await touch(page);
      // The browser reports an answer after it has painted it.
      await expect.poll(async () => (await seen(page)).answer).toBeGreaterThan(0);
      const now = await seen(page);
      report(name, now);
      answers.push(now.answer);
      await page.close();
    }
    // What moves after the touch is printed only: the next slip takes the place of the last one.
    expect(Math.min(...answers), answers.join(', ')).toBeLessThanOrEqual(LIMIT.answer);
  });
}

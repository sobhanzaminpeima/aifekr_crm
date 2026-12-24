import { expect, type Page } from '@playwright/test';
import { hrefOf as areaHref } from '../../src/preview/areas/names';
import { hrefOf } from '../../src/preview/business/names';

/** The main screens: their pictures are in docs/screens, their structure in structure.spec.ts. */
export const MAIN: Readonly<Record<string, string>> = {
  home: hrefOf({ screen: 'home' }),
  'first-day': hrefOf({ screen: 'home', state: 'empty' }),
  messages: hrefOf({ screen: 'messages', id: 'maryam' }),
  approval: hrefOf({ screen: 'approvals', id: 'coupon' }),
  customer: hrefOf({ screen: 'customers', id: 'maryam' }),
  customers: hrefOf({ screen: 'customers', state: 'busy' }),
  order: hrefOf({ screen: 'orders', id: 'new', person: 'sara' }),
  products: hrefOf({ screen: 'products' }),
  report: hrefOf({ screen: 'report' }),
  channels: hrefOf({ screen: 'channels', state: 'empty' }),
  shop: areaHref('product'),
  till: areaHref('till'),
  admin: areaHref('admin'),
  partner: areaHref('partner'),
};
export const SIZES = {
  360: { width: 360, height: 740 },
  768: { width: 768, height: 1024 },
  1440: { width: 1440, height: 900 },
} as const;

/** The data and the clock of the prototypes are fixed, so only the font has to be waited for. */
export async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

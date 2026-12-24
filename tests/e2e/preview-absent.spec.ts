import { expect, test } from '@playwright/test';
import { PLACE_NAMES, PLACES } from '../../src/preview/areas/names';
import { hrefOf, PAGES } from '../../src/preview/business/names';
import { FRAMES, GROUPS } from '../../src/preview/groups/names';
import { TRACES, tracesIn } from './preview-traces';

/*
 * The prototypes with invented data are not in the build for customers: no address, code, text, data
 * or style. tests/e2e-preview/present.spec.ts proves with the same search that it would find them.
 */
test('nothing of the prototypes is in the production build', () => {
  expect(TRACES.length).toBeGreaterThan(150);
  for (const folder of ['.next', 'dist']) {
    const { files, found } = tracesIn(folder);
    expect(files, folder).toBeGreaterThan(folder === 'dist' ? 1 : 100);
    expect(Object.fromEntries(found), folder).toEqual({});
  }
});

test('the addresses of the prototypes do not exist, also with CRM_SHOWCASE=on', async ({
  request,
}) => {
  const paths = [
    '/preview',
    '/preview/a/home',
    '/preview/c/approval?slip=coupon',
    '/preview/parts',
    '/preview/business',
    ...PAGES.map(hrefOf),
    ...PLACE_NAMES.map((place) => PLACES[place].path),
    '/preview/shop/jeans',
    ...GROUPS.map((group) => `/preview/parts/${group}`),
    ...FRAMES.map((frame) => `/preview/frames/${frame}`),
  ];
  for (const path of paths) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
});

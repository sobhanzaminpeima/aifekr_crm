import { expect, test } from '@playwright/test';
import { TRACES, tracesIn } from '../e2e/preview-traces';

test('the search that guards the production build finds every trace in this build', () => {
  const { found } = tracesIn('.next-preview/server');
  const client = tracesIn('.next-preview/static').found;
  const missing = TRACES.filter((trace) => !found.has(trace) && !client.has(trace));
  expect(missing).toEqual([]);
});

import { expect, test } from '@playwright/test';

test('the ready address shows only names and states', async ({ request }) => {
  const response = await request.get('/api/health/ready');
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toBe('no-store');
  expect(await response.json()).toEqual({
    status: 'ok',
    services: { database: 'ok', redis: 'ok', storage: 'ok' },
  });
});

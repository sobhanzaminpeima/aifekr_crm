import { defineConfig, devices } from '@playwright/test';
import main from './playwright.config';

/**
 * The prototypes of /preview. They need their own build (tools/preview.mjs), because the build for
 * customers does not have them. This runs after the other tests, so only one server is in memory.
 */
const port = 3130;
const address = `http://127.0.0.1:${port}`;
const chrome = devices['Desktop Chrome'];

/** Two that must not share the computer or exist only on some systems, see below. */
const SPEED = /speed\.spec\.ts/;
const PIXELS = /pixels\.spec\.ts/;
/**
 * Windows and Linux draw the same font differently, and the pictures in docs/screens come from
 * Windows. On another system this part does not exist: it is not skipped and does not count as
 * passed. There structure.spec.ts watches the same screens without looking at pixels.
 */
const hasPixels = process.platform === 'win32';
if (!hasPixels && process.env.TEST_WORKER_INDEX === undefined) {
  console.log('NOT RUN HERE: comparison with the pictures in docs/screens (only on Windows).');
}

export default defineConfig({
  ...main,
  testDir: 'tests/e2e-preview',
  // The pages keep nothing on the server, so tests at the same time cannot disturb each other.
  fullyParallel: true,
  workers: 3,
  use: { ...main.use, baseURL: address },
  projects: [
    {
      name: 'chromium',
      use: chrome,
      testIgnore: [SPEED, PIXELS],
      // The same files for every system, because the structure does not depend on it.
      snapshotPathTemplate: 'tests/e2e-preview/structure/{arg}{ext}',
    },
    ...(hasPixels
      ? [
          {
            name: 'pixels',
            use: chrome,
            testMatch: PIXELS,
            snapshotPathTemplate: 'docs/screens/{arg}{ext}',
          },
        ]
      : []),
    // Alone at the end: what another test does at the same time would be measured too.
    {
      name: 'speed',
      use: chrome,
      testMatch: SPEED,
      fullyParallel: false,
      dependencies: ['chromium', ...(hasPixels ? ['pixels'] : [])],
    },
  ],
  webServer: {
    command: `node tools/preview.mjs start -p ${port}`,
    url: `${address}/api/health/live`,
    env: { CRM_APP_URL: address },
    reuseExistingServer: false,
    timeout: 60_000,
  },
});

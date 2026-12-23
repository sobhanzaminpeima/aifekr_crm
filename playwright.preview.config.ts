import { defineConfig } from '@playwright/test';
import main from './playwright.config';

/**
 * The prototypes of /preview. They need their own build (tools/preview.mjs), because the build for
 * customers does not have them. This runs after the other tests, so only one server is in memory.
 */
const port = 3130;
const address = `http://127.0.0.1:${port}`;

export default defineConfig({
  ...main,
  testDir: 'tests/e2e-preview',
  use: { ...main.use, baseURL: address },
  webServer: {
    command: `node tools/preview.mjs start -p ${port}`,
    url: `${address}/api/health/live`,
    env: { CRM_APP_URL: address },
    reuseExistingServer: false,
    timeout: 60_000,
  },
});

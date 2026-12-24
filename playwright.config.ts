import { defineConfig, devices } from '@playwright/test';

// Not the port of `npm run dev`, so a running dev server is never tested by mistake.
const port = 3110;

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  forbidOnly: true,
  // On GitHub the names of failed tests also appear as notes that need no sign-in to read.
  reporter: process.env.GITHUB_ACTIONS ? [['list'], ['github']] : 'list',
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npm run start -- -p ${port}`,
    url: `http://127.0.0.1:${port}/api/health/live`,
    env: { CRM_SHOWCASE: 'on', CRM_APP_URL: `http://127.0.0.1:${port}` },
    reuseExistingServer: false,
    timeout: 60_000,
  },
});

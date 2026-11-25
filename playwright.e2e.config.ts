// Full browser checks for the editor (`npm run test:e2e`): the production
// build served by `vite preview`, driven like a user. Unlike the nightly
// journeys (tests/journeys) these assert exact source output, layout
// persistence, routing and exports, so run them before merging editor changes.
//
// Browser: MERMAN_CHROME / CHROME_PATH, else a system Chrome if one is found,
// else Playwright's own Chromium (`npx playwright install chromium`, or the
// mcr.microsoft.com/playwright image).
import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

const PORT = Number(process.env.MERMAN_E2E_PORT ?? 4174);
const chrome = process.env.MERMAN_CHROME ?? process.env.CHROME_PATH ?? [
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find(p => existsSync(p));

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results/e2e',
  fullyParallel: true,
  workers: process.env.CI ? 2 : undefined,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'e2e-report' }]] : 'list',
  expect: { timeout: 10_000 },
  webServer: {
    command: `npm run build && npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'en-US',
    timezoneId: 'UTC',
    acceptDownloads: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: chrome ? { executablePath: chrome, args: ['--no-sandbox'] } : {},
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 950 } } }],
});

// Nightly "AI user" journeys: what an author does in the editor. Run by
// .github/workflows/journeys.yml through the shared nitsuah/.github journeys
// harness, which files/dedups/closes `bot:journey` issues from the JSON report
// (contract: journeys/STANDARD.md). The canvas is asserted by behaviour, not
// pixels, so there are no Linux-only baselines to maintain.
import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: 'tests/journeys',
  outputDir: 'test-results/journeys',
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFilePath}/{testName}/{arg}{ext}',
  updateSnapshots: process.env.CI ? 'none' : 'missing',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0, // pass-on-retry = flaky, not an issue
  timeout: 60_000,
  reporter: [['list'], ['json', { outputFile: 'journeys-report/report.json' }]],
  expect: { timeout: 10_000 },
  webServer: {
    command: `npm run build && npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'en-US',
    timezoneId: 'UTC',
    reducedMotion: 'reduce',
    acceptDownloads: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } }],
});

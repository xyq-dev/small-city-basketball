import { defineConfig } from '@playwright/test';

// Separate API-mode UI harness: every API response is synthetic and intercepted by the test.
process.env.SCB_POSTER_STUDIO_E2E = '1';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'poster-studio.spec.ts',
  // Preserve the native compatibility screenshots from the preceding CI suite.
  outputDir: './test-results/poster-studio',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 1,
  reporter: 'list',
  timeout: 60_000,
  use: {
    baseURL: 'http://127.0.0.1:4186',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: process.env.PLAYWRIGHT_EXECUTABLE_PATH
      ? {
          executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
          args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
        }
      : undefined,
  },
  projects: [
    {
      name: 'poster-desktop',
      use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'poster-mobile',
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command:
      'npm run dev --workspace @small-city-basketball/admin -- --host 127.0.0.1 --port 4186 --strictPort',
    url: 'http://127.0.0.1:4186',
    env: { VITE_DATA_MODE: 'api' },
    reuseExistingServer: false,
    timeout: 30_000,
  },
});

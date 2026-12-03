import { defineConfig } from '@playwright/test';
process.env.SCB_FIRST_PASSWORD_E2E = '1';
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'first-password-change.spec.ts',
  outputDir: './test-results/first-password',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 1,
  reporter: 'list',
  timeout: 45_000,
  use: {
    baseURL: 'http://127.0.0.1:4191',
    trace: 'off',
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
      name: 'first-password-desktop',
      use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'first-password-mobile',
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
      'npm run dev --workspace @small-city-basketball/admin -- --host 127.0.0.1 --port 4191 --strictPort',
    url: 'http://127.0.0.1:4191',
    env: { VITE_DATA_MODE: 'api' },
    reuseExistingServer: false,
    timeout: 30_000,
  },
});

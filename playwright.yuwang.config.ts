import { defineConfig } from '@playwright/test';
process.env.SCB_YUWANG_E2E = '1';
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'yuwang.spec.ts',
  outputDir: './test-results/yuwang',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 1,
  reporter: 'list',
  timeout: 45_000,
  use: {
    baseURL: 'http://127.0.0.1:4187',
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
      name: 'yuwang-desktop',
      use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'yuwang-mobile',
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
    ...[320, 430].map((width) => ({
      name: `yuwang-mobile-${width}`,
      use: {
        browserName: 'chromium' as const,
        viewport: { width, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    })),
  ],
  webServer: {
    command:
      'npm run dev --workspace @small-city-basketball/admin -- --host 127.0.0.1 --port 4187 --strictPort',
    url: 'http://127.0.0.1:4187',
    env: { VITE_DATA_MODE: 'api' },
    reuseExistingServer: false,
    timeout: 30_000,
  },
});

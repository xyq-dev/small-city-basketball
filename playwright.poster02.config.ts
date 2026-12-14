import { defineConfig } from '@playwright/test';

// The browser exercises the real UI. Every API response remains synthetic.
process.env.SCB_POSTER02_E2E = '1';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'poster02.spec.ts',
  outputDir: './test-results/poster02',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 1,
  reporter: 'list',
  timeout: 60_000,
  use: {
    baseURL: 'http://127.0.0.1:4208',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: process.env.PLAYWRIGHT_EXECUTABLE_PATH
      ? {
          executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
          args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
        }
      : undefined,
  },
  projects: [1440, 390, 320, 430, 1024].map((width) => ({
    name: `poster02-${width}`,
    use: {
      browserName: 'chromium' as const,
      viewport: { width, height: width >= 860 ? 900 : 844 },
      ...(width < 860 ? { isMobile: true, hasTouch: true } : {}),
    },
  })),
  webServer: {
    command:
      'npm run dev --workspace @small-city-basketball/admin -- --host 127.0.0.1 --port 4208 --strictPort',
    url: 'http://127.0.0.1:4208',
    env: { VITE_DATA_MODE: 'api' },
    reuseExistingServer: false,
    timeout: 30_000,
  },
});

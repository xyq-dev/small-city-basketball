import { defineConfig } from '@playwright/test';

process.env.SCB_UIR01_ADMIN_E2E = '1';
process.env.SCB_UIR01_ADMIN_TOOLS_E2E = '1';
process.env.SCB_UIR01_SHELL_E2E = '1';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: ['uir01-shell.spec.ts', 'uir01-admin-tools.spec.ts', 'uir01-flows.spec.ts'],
  outputDir: './test-results/uir01-complete',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 1,
  reporter: 'list',
  timeout: 45_000,
  use: {
    baseURL: 'http://127.0.0.1:4295',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: process.env.PLAYWRIGHT_EXECUTABLE_PATH
      ? {
          executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
          args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
        }
      : undefined,
  },
  projects: [1440, 390, 320, 430].map((width) => ({
    name: `uir01-complete-${width}`,
    use: {
      browserName: 'chromium' as const,
      viewport: { width, height: width === 1440 ? 900 : 844 },
      isMobile: width < 860,
      hasTouch: width < 860,
    },
  })),
  webServer: {
    command:
      'npm run dev --workspace @small-city-basketball/admin -- --host 127.0.0.1 --port 4295 --strictPort',
    url: 'http://127.0.0.1:4295',
    env: { VITE_DATA_MODE: 'api' },
    reuseExistingServer: false,
    timeout: 30_000,
  },
});

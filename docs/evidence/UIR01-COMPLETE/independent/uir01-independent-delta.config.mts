import { defineConfig } from '/workspace/scratch/62df5b551299/scb-uir01/node_modules/@playwright/test/index.mjs';
process.env.SCB_UIR01_ADMIN_E2E = '1';
process.env.SCB_UIR01_ADMIN_TOOLS_E2E = '1';
process.env.SCB_UIR01_SHELL_E2E = '1';
export default defineConfig({
  testDir: '/workspace/scratch/62df5b551299/scb-uir01',
  testMatch: [
    '**/tests/e2e/uir01-admin-tools.spec.ts',
    '**/tests/e2e/uir01-flows.spec.ts',
    '**/docs/evidence/UIR01-COMPLETE/independent/acceptance.spec.ts',
  ],
  outputDir: '/workspace/scratch/62df5b551299/uir01-independent-delta',
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: 'list',
  timeout: 45000,
  use: {
    baseURL: 'http://127.0.0.1:4297',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath: '/tmp/chromium',
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
    },
  },
  projects: [1440, 390, 320, 430].map((width) => ({
    name: `independent-${width}`,
    use: {
      browserName: 'chromium',
      viewport: { width, height: width === 1440 ? 900 : 844 },
      isMobile: width < 860,
      hasTouch: width < 860,
    },
  })),
  webServer: {
    command:
      'npm run dev --workspace @small-city-basketball/admin -- --host 127.0.0.1 --port 4297 --strictPort',
    cwd: '/workspace/scratch/62df5b551299/scb-uir01',
    url: 'http://127.0.0.1:4297',
    env: { VITE_DATA_MODE: 'api' },
    reuseExistingServer: false,
    timeout: 30000,
  },
});

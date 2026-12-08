import { defineConfig, devices } from '@playwright/test';

const phone = { width: 390, height: 844 };

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  use: { baseURL: 'http://127.0.0.1:4491/nava/', serviceWorkers: 'block' },
  webServer: { command: 'npm run build && npm run preview -- --host 127.0.0.1', port: 4491, reuseExistingServer: true, timeout: 120_000 },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: phone } },
    { name: 'mobile-webkit', use: { ...devices['iPhone 14'], viewport: phone } },
  ],
});

import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/recipe-book',
  timeout: 90000,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:4178',
    browserName: 'chromium',
    channel: process.env.BOOK_TEST_CHROME || 'chrome',
    viewport: { width: 1100, height: 1000 },
  },
  webServer: { command: 'node scripts/serve-book-tests.mjs', url: 'http://127.0.0.1:4178/recipe-book/runtime.js', reuseExistingServer: !process.env.CI },
});

import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './ui/tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  outputDir: 'reports/ui/artifacts',
  reporter: [
    ['list'],
    ['html', { outputFolder: 'reports/ui/html', open: 'never' }],
    ['junit', { outputFile: 'reports/ui/junit.xml' }],
    ['json', { outputFile: 'reports/ui/results.json' }],
  ],
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    // PW_CHANNEL=chrome runs the tests on a locally installed Google Chrome instead of the bundled Chromium.
    { name: 'chromium', use: { ...devices['Desktop Chrome'], channel: process.env.PW_CHANNEL } },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel: process.env.PW_CHANNEL } },
  ],
});

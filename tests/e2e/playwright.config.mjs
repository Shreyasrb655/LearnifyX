// Browser suite. Chromium for everything; WebKit (iPhone) for the student journey and for two devices at once (a phone
// that comes back), as the nearest thing to iPhone Safari.
import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.mjs$/,
  outputDir: path.join(root, 'test-results/e2e-output'),
  timeout: 120000,
  expect: { timeout: 15000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: 0,
  reporter: [['list'], ['junit', { outputFile: path.join(root, 'test-results/junit/e2e.xml') }], ['html', { outputFolder: path.join(root, 'test-results/e2e'), open: 'never' }]],
  use: { baseURL: process.env.TEST_WEB_URL, trace: 'off', screenshot: 'only-on-failure', locale: 'en-IN', timezoneId: 'Asia/Kolkata' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit-iphone', use: { ...devices['iPhone 13'] }, testMatch: /journey\.spec\.mjs$/ },
    { name: 'webkit-two-devices', use: { ...devices['iPhone 13'] }, testMatch: /((stale|one)-page|release-(recovery|login|auth))\.spec\.mjs$/, grep: /@phone/ },
  ],
});

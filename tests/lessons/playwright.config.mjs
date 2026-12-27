// "node tests/run.mjs lessons": every lesson played to the end against the Vite dev server (see all-lessons.spec.mjs).
// Chromium only, kept apart from the browser suite so that "all" and GitHub never run it.
import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.mjs$/,
  outputDir: path.join(root, 'test-results/lessons-output'),
  timeout: 300000,
  expect: { timeout: 15000 },
  fullyParallel: true,
  workers: Number(process.env.LESSON_WORKERS ?? 3),
  retries: 0,
  reporter: [['list'], ['junit', { outputFile: path.join(root, 'test-results/junit/lessons.xml') }]],
  use: { trace: 'off', screenshot: 'only-on-failure', locale: 'en-IN', timezoneId: 'Asia/Kolkata' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});

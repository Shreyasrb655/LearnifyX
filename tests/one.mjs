// Runs test files against the services of "npm run test:serve": node tests/one.mjs tests/api/auth.test.mjs [node --test options]
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { RUN_DIR } from './lib/env.mjs';

const vars = JSON.parse(fs.readFileSync(path.join(RUN_DIR, 'serve.json'), 'utf8'));
delete vars.NODE_V8_COVERAGE;
for (let up = 0, i = 0; up < 3 && i < 100; i += 1) { // the API may be restarting after an edit
  await new Promise((r) => setTimeout(r, 300));
  up = await fetch(`${vars.TEST_API_URL}/api/health/live`).then(() => up + 1, () => 0);
}
const pw = process.argv.slice(2).some((a) => a.endsWith('.spec.mjs'));
if (pw) {
  const { ROOT } = await import('./lib/env.mjs');
  spawn(process.execPath, [path.join(ROOT, 'node_modules/@playwright/test/cli.js'), 'test', '-c', path.join(ROOT, 'tests/e2e/playwright.config.mjs'), ...process.argv.slice(2).map((a) => (a.endsWith('.spec.mjs') ? path.basename(a) : a))], { cwd: ROOT, env: { ...process.env, ...vars }, stdio: 'inherit' }).once('close', (c) => process.exit(c ?? 1));
} else {
const args = process.argv.slice(2).map((a) => (a.startsWith('--') ? a : path.resolve(a)));
spawn(process.execPath, ['--test', '--test-concurrency=1', '--test-timeout=120000', '--test-force-exit', ...args.filter((a) => a.startsWith('--')), ...args.filter((a) => !a.startsWith('--'))], { cwd: RUN_DIR, env: { ...process.env, ...vars }, stdio: 'inherit' }).once('close', (c) => process.exit(c ?? 1));
}

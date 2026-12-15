// npm run test:live -- <API URL> <web URL>
// Runs the three checks against a deployed site, one after another: smoke_live (API), smoke_live_ui
// (the browser on the web app) and check_device_reset_live (device lock and the teacher's reset).
// They create short-lived test accounts and clean them up; see each script's header.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';

const ROOT = path.resolve(import.meta.dirname, '..');
const [api, web, ...rest] = process.argv.slice(2);
if (!api || !web || !/^https?:\/\//.test(api) || !/^https?:\/\//.test(web)) {
  console.log('Usage: npm run test:live -- <API URL> <web URL>\n  e.g. npm run test:live -- https://learnifyx-api.onrender.com https://learnifyx.onrender.com');
  process.exit(2);
}
// All three need a teacher login to clean up; asked once here (hidden), passed to them in the
// environment only, never printed or stored. SMOKE_ADMIN_EMAIL / SMOKE_ADMIN_PASSWORD skip the question.
function ask(question, hidden) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
    if (hidden) rl._writeToOutput = (t) => { if (t.includes(question)) process.stdout.write(t); };
    rl.question(question, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(a.trim()); });
  });
}
const env = { ...process.env };
if (!env.SMOKE_ADMIN_EMAIL) env.SMOKE_ADMIN_EMAIL = await ask('Teacher/admin email (for cleanup): ', false);
if (!env.SMOKE_ADMIN_PASSWORD) env.SMOKE_ADMIN_PASSWORD = await ask('Password (hidden): ', true);

const steps = [
  ['API smoke test', 'smoke_live.mjs', [api, ...rest.filter((a) => a === '--keep')]],
  ['Browser smoke test', 'smoke_live_ui.mjs', [web, api]],
  ['Device lock and reset', 'check_device_reset_live.mjs', [api]],
];
const results = [];
for (const [name, file, args] of steps) {
  console.log(`\n\x1b[1m${name}\x1b[0m (backend/scripts/${file})`);
  const t = Date.now();
  const r = spawnSync(process.execPath, [path.join('scripts', file), ...args], { cwd: path.join(ROOT, 'backend'), stdio: 'inherit', env });
  results.push({ name, ok: r.status === 0, s: Math.round((Date.now() - t) / 1000) });
}
console.log('\nSummary');
for (const r of results) console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.name} (${r.s} s)`);
process.exit(results.every((r) => r.ok) ? 0 : 1);

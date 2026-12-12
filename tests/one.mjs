// Runs test files against the services of "npm run test:serve": node tests/one.mjs tests/api/auth.test.mjs [node --test options]
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { RUN_DIR } from './lib/env.mjs';

const vars = JSON.parse(fs.readFileSync(path.join(RUN_DIR, 'serve.json'), 'utf8'));
delete vars.NODE_V8_COVERAGE;
const args = process.argv.slice(2).map((a) => (a.startsWith('--') ? a : path.resolve(a)));
spawn(process.execPath, ['--test', '--test-concurrency=1', ...args.filter((a) => a.startsWith('--')), ...args.filter((a) => !a.startsWith('--'))], { cwd: RUN_DIR, env: { ...process.env, ...vars }, stdio: 'inherit' }).once('close', (c) => process.exit(c ?? 1));

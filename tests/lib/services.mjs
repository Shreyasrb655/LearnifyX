// Starts and stops the processes under test: API, ML service, built frontend.
import fs from 'node:fs';
import crypto from 'node:crypto';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { BACKEND, FRONTEND, ML, ROOT, RUN_DIR, apiEnv, baseEnv, mlEnv, pythonExe } from './env.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const MOCKS = pathToFileURL(path.join(ROOT, 'tests/lib/mock-external.mjs')).href;

const offeredPort = () => new Promise((res, rej) => {
  const s = net.createServer(); s.once('error', rej);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
});
const given = new Set(); // nobody listens yet when the next one is picked, and the system may offer the same port again
export async function freePort(offer = offeredPort) {
  for (;;) { const port = await offer(); if (!given.has(port)) { given.add(port); return port; } }
}

async function until(url, child, name, ms = 60000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (child.exitCode !== null) throw new Error(`${name} stopped while starting (exit ${child.exitCode}); see ${child.logFile}`);
    try { const r = await fetch(url, { signal: AbortSignal.timeout(2000) }); if (r.ok) return; } catch { /* not up yet */ }
    await wait(150);
  }
  throw new Error(`${name} did not answer at ${url}; see ${child.logFile}`);
}

function launch(name, cmd, args, { cwd, env, ipc = false }) {
  fs.mkdirSync(RUN_DIR, { recursive: true });
  const logFile = path.join(RUN_DIR, `${name}.log`);
  const out = fs.openSync(logFile, 'a');
  const child = spawn(cmd, args, { cwd, env, stdio: ['ignore', out, out, ...(ipc ? ['ipc'] : [])], windowsHide: true });
  fs.closeSync(out);
  child.logFile = logFile;
  // A crash with no output of its own (for example a native fault) still leaves a line in the log.
  child.once('exit', (code, signal) => { if (!child.stopping) fs.appendFileSync(logFile, `\n[test runner] ${name} exited by itself: code ${code} signal ${signal} at ${new Date().toISOString()}\n`); });
  return child;
}

export async function stop(child) {
  if (!child || child.exitCode !== null) return;
  child.stopping = true;
  const gone = new Promise((r) => child.once('exit', r));
  if (child.connected) child.send('stop'); else child.kill();
  const t = setTimeout(() => child.kill('SIGKILL'), 8000);
  await gone; clearTimeout(t);
}

/** env: extra variables for this server (e.g. { AUTH_RATE_LIMIT: 'on' }). Returns { url, child }. */
export async function startApi({ db, port, mlUrl, webUrl, smtpPort, env = {}, name = 'api', coverage = null }) {
  const full = apiEnv(db, { port, mlUrl, webUrl, smtpPort, extra: { ...(coverage && process.env.TEST_COVERAGE !== 'off' ? { NODE_V8_COVERAGE: coverage } : {}), ...env } });
  const child = launch(name, process.execPath, ['--import', MOCKS, path.join(BACKEND, 'server.js')], { cwd: RUN_DIR, env: full, ipc: true });
  const url = `http://127.0.0.1:${port}`;
  await until(`${url}/api/health/live`, child, name);
  return { url, child };
}

export async function startMl({ db, port, env = {}, name = 'ml' }) {
  const child = launch(name, pythonExe(), [path.join(ROOT, 'tests/ml/serve.py'), String(port)], { cwd: ML, env: mlEnv(db, { extra: env }) });
  const url = `http://127.0.0.1:${port}`;
  await until(`${url}/health/live`, child, name, 90000);
  return { url, child };
}

const viteBin = () => path.join(FRONTEND, 'node_modules/vite/bin/vite.js');
export const WEB_DIST = path.join(RUN_DIR, 'web');

/** The production build of the web app; reused from tests/.cache when nothing it is built from changed. */
export async function buildWeb() {
  const hash = webSourceHash();
  const cached = path.join(ROOT, 'tests', '.cache', `web-${hash}`);
  if (fs.existsSync(path.join(cached, 'index.html'))) {
    fs.rmSync(WEB_DIST, { recursive: true, force: true });
    fs.cpSync(cached, WEB_DIST, { recursive: true });
    fs.writeFileSync(path.join(RUN_DIR, 'web-build.log'), `reused ${cached}\n`);
    return;
  }
  await viteBuild();
  fs.rmSync(path.join(ROOT, 'tests', '.cache'), { recursive: true, force: true }); // keep one build only
  fs.cpSync(WEB_DIST, cached, { recursive: true });
}

function webSourceHash() {
  const h = crypto.createHash('sha256');
  h.update(`story:${process.env.VITE_STORY_LESSONS ?? ''}:${process.env.VITE_NEW_DESIGN ?? ''}`); // the switch is part of the build
  const add = (p) => {
    const st = fs.statSync(p);
    if (st.isDirectory()) { for (const n of fs.readdirSync(p).sort()) if (n !== 'node_modules') add(path.join(p, n)); return; }
    h.update(path.relative(FRONTEND, p)); h.update(fs.readFileSync(p));
  };
  for (const p of ['src', 'public', 'index.html', 'package-lock.json', ...fs.readdirSync(FRONTEND).filter((f) => /^(vite|postcss|tailwind)\.config\./.test(f))]) {
    if (fs.existsSync(path.join(FRONTEND, p))) add(path.join(FRONTEND, p));
  }
  return h.digest('hex').slice(0, 16);
}

async function viteBuild() {
  const child = launch('web-build', process.execPath, [viteBin(), 'build', '--outDir', WEB_DIST, '--emptyOutDir'], {
    cwd: FRONTEND, env: { ...baseEnv(), RENDER_GIT_COMMIT: 'testcommit0000000000000000000000000000000' } });
  const code = await new Promise((r) => child.once('exit', r));
  if (code) throw new Error(`Frontend build failed; see ${child.logFile}`);
}

export async function startWeb({ port, apiUrl }) {
  const child = launch('web', process.execPath, [viteBin(), 'preview', '--outDir', WEB_DIST, '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: FRONTEND, env: { ...baseEnv(), VITE_PROXY_TARGET: apiUrl } });
  const url = `http://127.0.0.1:${port}`;
  await until(`${url}/`, child, 'web');
  return { url, child };
}

/** The Vite dev server (for "lessons": the lesson's dev hook exists in dev builds only). */
export async function startDev({ port, apiUrl }) {
  const child = launch('web-dev', process.execPath, [viteBin(), '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: FRONTEND, env: { ...baseEnv(), VITE_PROXY_TARGET: apiUrl } });
  const url = `http://127.0.0.1:${port}`;
  await until(`${url}/`, child, 'web-dev', 120000);
  return { url, child };
}

/** The addresses of the servers the runner started, as seen by a test process. */
export const services = () => ({
  api: process.env.TEST_API_URL, ml: process.env.TEST_ML_URL, web: process.env.TEST_WEB_URL, smtpPort: Number(process.env.TEST_SMTP_PORT),
});

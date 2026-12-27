// The one command behind npm run test:*. Builds learnifyx_test from nothing, starts the services,
// runs the suites, prints a summary and writes test-results/ (JUnit per suite, index.html, coverage).
//   node tests/run.mjs <all|unit|db|api|live|content|ml|e2e|network|lessons> [--db=local|tidb] [--only=<text in file name>] [--grep=<test name>]
//   lessons (not in all, not on GitHub): every lesson played to the end on the dev server; [--width=390] [--topics=40,41]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { BACKEND, DB_NAME, FRONTEND, ML, RESULTS, ROOT, RUN_DIR, TIDB_IMAGE, TIDB_SQL_MODE, baseEnv, dbTarget, mlEnv, pythonExe } from './lib/env.mjs';
import { connect, migrateFromEmpty } from './lib/db.mjs';
import { buildWeb, freePort, startApi, startDev, startMl, startWeb, stop } from './lib/services.mjs';
import { startSmtp } from './lib/smtp.mjs';
import { EXPECTED, missingTests } from './lib/expected-tests.mjs';
import { seed } from './fixtures/seed.mjs';

const args = process.argv.slice(2);
const option = (n) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const wanted = args.find((a) => !a.startsWith('--')) ?? 'all';
const target = option('db') ?? process.env.TEST_DB_TARGET ?? 'local';
const only = option('only'); const grep = option('grep');
const started = Date.now();

const SUITES = [
  { name: 'unit', what: 'Business rules without a server', needs: [] },
  { name: 'db', what: 'Migrations and SQL', needs: [] },
  { name: 'api', what: 'Every API route, auth, rules, security', needs: ['ml', 'api'] },
  { name: 'live', what: 'Class tests and live monitor over sockets', needs: ['ml', 'api'] },
  { name: 'content', what: 'Lessons, tasks, evaluation items, videos', needs: ['ml', 'api'] },
  { name: 'ml', what: 'ML service (pytest)', needs: ['ml'] },
  { name: 'e2e', what: 'Browser journeys and pages (Playwright)', needs: ['ml', 'api', 'web'] },
  { name: 'network', what: 'Real YouTube oEmbed (optional)', needs: [], optional: true },
  { name: 'lessons', what: 'Every lesson played to the end (dev server; not in all)', needs: ['ml', 'api', 'dev'], optional: true },
  { name: 'gates', what: 'Coverage gates over the whole run', needs: [], allOnly: true },
];
const unknown = args.slice(1).concat(args[0]?.startsWith('--') ? args[0] : []).filter((a) => !/^--(db|only|grep|width|topics)=|^--(web|dev)$/.test(a));
const picked = wanted === 'all' ? SUITES.filter((s) => !s.optional) : SUITES.filter((s) => s.name === wanted);
if (unknown.length || (!picked.length && wanted !== 'serve') || !['local', 'tidb'].includes(target)) {
  console.error(`Usage: node tests/run.mjs <${['all', ...SUITES.map((s) => s.name)].join('|')}> [--db=local|tidb]`);
  process.exit(2);
}

const say = (t) => console.log(`\n\x1b[1m${t}\x1b[0m`);
const run = (cmd, argv, { log, ...opts } = {}) => new Promise((res) => {
  const fd = log ? fs.openSync(log, 'w') : null;
  const p = spawn(cmd, argv, { stdio: fd === null ? 'inherit' : ['ignore', fd, fd], windowsHide: true, ...opts });
  if (fd !== null) fs.closeSync(fd);
  p.once('error', (e) => { console.error(e.message); res(1); }); p.once('close', (code) => res(code ?? 1));
});

/** --db=tidb uses the server named by TEST_TIDB_HOST (the CI service container), else starts one with Docker. */
async function tidb() {
  if (process.env.TEST_TIDB_HOST) return null;
  if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status !== 0) {
    console.error(`--db=tidb needs Docker (image ${TIDB_IMAGE}) or TEST_TIDB_HOST. Docker is not available here, so this target runs in GitHub Actions (.github/workflows/tests.yml).`);
    process.exit(2);
  }
  const port = await freePort();
  const name = `learnifyx-test-tidb-${port}`;
  const r = spawnSync('docker', ['run', '-d', '--rm', '--name', name, '-p', `127.0.0.1:${port}:4000`, TIDB_IMAGE], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`docker run failed: ${r.stderr}`);
  process.env.TEST_TIDB_HOST = '127.0.0.1'; process.env.TEST_TIDB_PORT = String(port);
  return name;
}

async function waitForDb(db) {
  for (let i = 0; ; i++) {
    try { const c = await connect({ target: db, create: true }); await c.end(); return; } catch (e) {
      if (i >= 60) throw new Error(`No database at ${db.host}:${db.port}: ${e.message}`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

const junitFile = (name) => path.join(RESULTS, 'junit', `${name}.xml`);
// Node's reporter escapes an attribute twice (& first), so undo that in order.
const plain = (s) => s.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&apos;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
function counts(name, code) {
  const r = { total: 0, failed: 0, skipped: 0, failures: [] };
  const ran = [];
  if (fs.existsSync(junitFile(name))) {
    const xml = fs.readFileSync(junitFile(name), 'utf8');
    for (const m of xml.matchAll(/<testcase\b((?:"[^"]*"|[^">])*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)) { // a name may hold ">"
      r.total += 1;
      if (/<(failure|error)\b/.test(m[2] ?? '')) { r.failed += 1; r.failures.push(/\bname="([^"]*)"/.exec(m[1])?.[1] ?? '?'); } else if (/<skipped\b/.test(m[2] ?? '')) r.skipped += 1;
      if (!/<skipped\b/.test(m[2] ?? '')) ran.push(plain(/\bname="([^"]*)"/.exec(m[1])?.[1] ?? ''));
    }
  }
  if (code !== 0 && r.failed === 0) { r.failed = 1; r.total += 1; r.failures.push('The suite did not finish (see the output above)'); }
  if (r.total === 0) { r.failed = 1; r.failures.push('No tests ran'); }
  // A file that never loaded leaves no failure behind, so compare with what a full suite must run.
  if (EXPECTED[name] && !only && !grep) for (const p of missingTests(EXPECTED[name], ran)) { r.failed += 1; r.total += 1; r.failures.push(p); }
  r.passed = r.total - r.failed - r.skipped;
  return r;
}

const testFiles = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.test.mjs') && (!only || f.includes(only))).sort().map((f) => path.join(dir, f)) : []);

async function runSuite(s, env, log) {
  if (s.name === 'ml') {
    return run(pythonExe(), ['-m', 'pytest', path.join(ROOT, 'tests/ml'), '-q', '-p', 'no:cacheprovider', `--junitxml=${junitFile('ml')}`, ...(grep ? ['-k', grep] : [])], { cwd: ML, env: { ...mlEnv(env.db), ...env.vars, PYTHONPATH: ML }, log });
  }
  if (s.name === 'lessons') {
    const extra = { ...(option('width') ? { WIDTH: option('width') } : {}), ...(option('topics') ? { TOPICS: option('topics') } : {}) };
    return run(process.execPath, [path.join(ROOT, 'node_modules/@playwright/test/cli.js'), 'test', '-c', path.join(ROOT, 'tests/lessons/playwright.config.mjs'), '--trace', 'off', ...(grep ? ['-g', grep] : [])], { cwd: ROOT, env: { ...process.env, ...env.vars, ...extra }, log });
  }
  if (s.name === 'e2e') {
    return run(process.execPath, [path.join(ROOT, 'node_modules/@playwright/test/cli.js'), 'test', '-c', path.join(ROOT, 'tests/e2e/playwright.config.mjs'), '--trace', 'off', ...(only ? [only] : []), ...(grep ? ['-g', grep] : [])], { cwd: ROOT, env: { ...process.env, ...env.vars }, log });
  }
  return run(process.execPath, ['--import', pathToFileURL(path.join(ROOT, 'tests/lib/whole-output.mjs')).href, '--test', '--test-concurrency=1', '--test-timeout=120000', '--test-force-exit', '--test-reporter=spec', '--test-reporter-destination=stdout', '--test-reporter=junit', `--test-reporter-destination=${junitFile(s.name)}`,
    ...(grep ? [`--test-name-pattern=${grep}`] : []), ...testFiles(path.join(ROOT, 'tests', s.name))], { cwd: RUN_DIR, env: { ...process.env, ...env.vars }, log });
}

/** "serve": keeps everything running for tests/one.mjs; restarts the API when backend/src changes. */
async function serve(vars) {
  fs.writeFileSync(path.join(RUN_DIR, 'serve.json'), JSON.stringify(vars));
  let timer = null; let queue = Promise.resolve();
  const content = (dir) => fs.readdirSync(dir, { recursive: true }).filter((f) => /\.(js|jsx|css|mjs)$/.test(f) && !f.endsWith('.test.mjs')).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('');
  let last = content(path.join(BACKEND, 'src')); // a sync client also touches files without changing them
  const api = children.findIndex((c) => c.logFile?.endsWith('api.log'));
  fs.watch(path.join(BACKEND, 'src'), { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => { queue = queue.then(async () => {
      const now = content(path.join(BACKEND, 'src'));
      if (now === last) return;
      last = now;
      await stop(children[api]);
      const u = (k) => new URL(vars[k]).port;
      children[api] = (await startApi({ db, port: Number(u('TEST_API_URL')), mlUrl: vars.TEST_ML_URL, webUrl: vars.TEST_WEB_URL, smtpPort: Number(vars.TEST_SMTP_PORT) })).child;
      console.log('  API restarted');
    }).catch((e) => console.error(e.message)); }, 300);
  });
  // With --web: a change in frontend/src rebuilds the app and restarts the preview server.
  const web = children.findIndex((c) => c.logFile?.endsWith('web.log'));
  if (web >= 0) {
    let wtimer = null; let wlast = content(path.join(FRONTEND, 'src'));
    fs.watch(path.join(FRONTEND, 'src'), { recursive: true }, () => {
      clearTimeout(wtimer);
      wtimer = setTimeout(() => { queue = queue.then(async () => {
        const now = content(path.join(FRONTEND, 'src'));
        if (now === wlast) return;
        wlast = now;
        console.log('  rebuilding the web app');
        await buildWeb();
        await stop(children[web]);
        children[web] = (await startWeb({ port: Number(new URL(vars.TEST_WEB_URL).port), apiUrl: vars.TEST_API_URL })).child;
        fs.writeFileSync(path.join(RUN_DIR, 'web-built.txt'), String(Date.now()));
        console.log('  web restarted');
      }).catch((e) => console.error(e.message)); }, 500);
    });
  }
  console.log('Ready. Run one file with: node tests/one.mjs <file>. Ctrl+C stops everything.');
  await new Promise(() => {});
}

// ---------- run ----------
let container = null; let db; const children = []; let smtp = null; const results = []; let fatal = null;
const cleanup = async () => { for (const c of children.splice(0).reverse()) await stop(c); smtp?.close(); smtp = null; if (container) spawnSync('docker', ['rm', '-f', container], { stdio: 'ignore' }); container = null; };
process.on('SIGINT', () => { cleanup().finally(() => process.exit(130)); });

try {
  fs.rmSync(RESULTS, { recursive: true, force: true, maxRetries: 5 });
  fs.mkdirSync(path.join(RESULTS, 'junit'), { recursive: true }); fs.mkdirSync(RUN_DIR, { recursive: true });
  const needs = new Set(wanted === 'serve' ? ['ml', 'api', ...(args.includes('--web') ? ['web'] : []), ...(args.includes('--dev') ? ['dev'] : [])] : picked.flatMap((s) => s.needs));
  const coverage = path.join(RUN_DIR, 'v8');
  const vars = { TEST_DB_TARGET: target, NODE_V8_COVERAGE: coverage, TEST_RUN_ALL: wanted === 'all' && !only && !grep ? '1' : '', FORCE_COLOR: process.env.FORCE_COLOR ?? (process.stdout.isTTY ? '1' : '0') };
  if (needs.size || picked.some((s) => s.name === 'db')) {
    if (target === 'tidb') container = await tidb();
    db = dbTarget(target);
    await waitForDb(db);
  }
  // Speed: the suites that need no server (unit, db) run while the database is built and the services
  // start; their output is printed when their turn comes.
  const early = new Map();
  if (needs.size) for (const s of picked.filter((x) => x.needs.length === 0 && !x.allOnly && !x.optional)) {
    const log = path.join(RUN_DIR, `suite-${s.name}.log`); const t = Date.now();
    early.set(s.name, runSuite(s, { db, vars: { ...vars } }, log).then((code) => ({ code, log, seconds: Math.round((Date.now() - t) / 1000) })));
  }
  if (needs.size) {
    say(`Building ${DB_NAME} on ${target}`);
    await migrateFromEmpty({ target: db });
    await seed(db, { log: (l) => console.log(`  ${l}`) });
    // Not a setting this suite needs to change on the server itself: every connection sets its own sql_mode.
    console.log(`  sql_mode: ${target === 'local' ? TIDB_SQL_MODE : "TiDB's own"}`);
    const [mlPort, apiPort, webPort, smtpPort] = [await freePort(), await freePort(), await freePort(), await freePort()];
    const webUrl = `http://127.0.0.1:${webPort}`; const mlUrl = `http://127.0.0.1:${mlPort}`; const apiUrl = `http://127.0.0.1:${apiPort}`;
    say('Starting the services');
    const building = needs.has('web') ? buildWeb() : null; building?.catch(() => {});
    if (needs.has('ml')) children.push((await startMl({ db, port: mlPort })).child);
    if (needs.has('api')) {
      smtp = await startSmtp(smtpPort);
      children.push((await startApi({ db, port: apiPort, mlUrl, webUrl, smtpPort, coverage })).child);
    }
    if (needs.has('web')) { await building; children.push((await startWeb({ port: webPort, apiUrl })).child); }
    if (needs.has('dev')) { const dev = await startDev({ port: await freePort(), apiUrl }); children.push(dev.child); vars.TEST_DEV_URL = dev.url; }
    Object.assign(vars, { TEST_ML_URL: mlUrl, TEST_API_URL: apiUrl, TEST_WEB_URL: webUrl, TEST_SMTP_PORT: String(smtpPort) });
    console.log(`  API ${apiUrl}  ML ${mlUrl}${needs.has('web') ? `  web ${webUrl}` : ''}${vars.TEST_DEV_URL ? `  dev ${vars.TEST_DEV_URL}` : ''}`);
  }
  if (wanted === 'serve') await serve(vars);
  for (const s of picked) {
    if (s.allOnly) {
      await cleanupServicesForCoverage();
      say('Backend coverage');
      await run(process.execPath, [path.join(ROOT, 'node_modules/c8/bin/c8.js'), 'report', '--temp-directory', coverage, '--reports-dir', path.join(RESULTS, 'coverage'), '--src', BACKEND, '--all', '--include', 'backend/src/**/*.js', '--exclude', 'backend/scripts/**', '--reporter', 'json-summary', '--reporter', 'json', '--reporter', 'html'], { cwd: ROOT, env: { ...baseEnv() } });
    }
    say(`${s.name}: ${s.what}`);
    if (early.has(s.name)) {
      const e = await early.get(s.name);
      process.stdout.write(fs.readFileSync(e.log, 'utf8'));
      results.push({ ...s, ...counts(s.name, e.code), seconds: e.seconds });
      continue;
    }
    const t = Date.now();
    const code = await runSuite(s, { db, vars });
    results.push({ ...s, ...counts(s.name, code), seconds: Math.round((Date.now() - t) / 1000) });
  }
} catch (e) { fatal = e; console.error(e); }

async function cleanupServicesForCoverage() { for (const c of children.splice(0).reverse()) await stop(c); } // a clean exit writes the API's coverage
await cleanup();

// ---------- report ----------
const bad = Boolean(fatal) || results.some((r) => r.failed);
let cov = null;
try {
  const j = JSON.parse(fs.readFileSync(path.join(RESULTS, 'coverage/coverage-summary.json'), 'utf8'));
  const sum = (test) => Object.entries(j).filter(([f]) => f !== 'total' && test(f.replaceAll('\\', '/'))).reduce((a, [, v]) => [a[0] + v.lines.covered, a[1] + v.lines.total], [0, 0]);
  const pct = ([c, t]) => Math.round((1000 * c) / t) / 10;
  cov = { all: pct(sum(() => true)), services: pct(sum((f) => f.includes('/src/services/'))) };
} catch { /* no coverage in this run */ }
// The load test's measured p95 per step (tests/live/load.test.mjs), when it ran in this run.
let load = null;
try {
  const f = path.join(RUN_DIR, 'load.json');
  if (fs.statSync(f).mtimeMs >= started) load = JSON.parse(fs.readFileSync(f, 'utf8'));
} catch { /* the load test did not run */ }
const loadLine = load ? `Load (${load.students} students at once) p95: ${Object.entries(load.p95_ms).map(([k, v]) => `${k} ${v} ms`).join(', ')}; limit ${load.limit_ms} ms${load.ci ? ' (CI)' : ''}` : null;
const seconds = Math.round((Date.now() - started) / 1000);
const pad = (s, n) => String(s).padEnd(n);
say(`Summary (${target}, ${seconds} s)`);
console.log(`  ${pad('Suite', 10)}${pad('Result', 9)}${pad('Passed', 10)}${pad('Failed', 8)}${pad('Skipped', 9)}Time`);
for (const r of results) console.log(`  ${pad(r.name, 10)}${pad(r.failed ? 'FAILED' : 'ok', 9)}${pad(`${r.passed}/${r.total}`, 10)}${pad(r.failed, 8)}${pad(r.skipped, 9)}${r.seconds} s`);
for (const r of results.filter((x) => x.failed)) for (const f of r.failures.slice(0, 40)) console.log(`  \x1b[31mx\x1b[0m ${r.name}: ${f}`);
if (cov) console.log(`  Backend line coverage: services ${cov.services}%, all ${cov.all}%`);
if (loadLine) console.log(`  ${loadLine}`);
if (fatal) console.log(`  Stopped early: ${fatal.message}`);
console.log(`  Report: test-results/index.html`);

const esc = (s) => String(s).replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+);)/g, '&amp;').replace(/</g, '&lt;');
fs.writeFileSync(path.join(RESULTS, 'summary.json'), JSON.stringify({ target, seconds, ok: !bad, coverage: cov, load, suites: results.map(({ needs: _n, ...r }) => r) }, null, 2));
fs.writeFileSync(path.join(RESULTS, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>LearnifyX tests</title>
<style>body{font:16px/1.5 system-ui;margin:2rem auto;max-width:60rem;padding:0 1rem}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:.4rem .6rem;border-bottom:1px solid #ccc}.bad{color:#b00020;font-weight:600}.ok{color:#0a6b2d;font-weight:600}</style>
<h1>LearnifyX tests: <span class="${bad ? 'bad' : 'ok'}">${bad ? 'failed' : 'all passed'}</span></h1>
<p>Database: ${target}. ${new Date(started).toISOString()}, ${seconds} s.${cov ? ` Backend line coverage: services ${cov.services}%, all ${cov.all}%.` : ''}${loadLine ? ` ${esc(loadLine)}.` : ''}</p>
<table><tr><th>Suite<th>What<th>Passed<th>Failed<th>Skipped<th>Time<th>Details</tr>${results.map((r) => `<tr><td>${r.name}<td>${r.what}<td class="${r.failed ? 'bad' : 'ok'}">${r.passed}/${r.total}<td>${r.failed}<td>${r.skipped}<td>${r.seconds} s<td><a href="junit/${r.name}.xml">JUnit</a>${r.name === 'e2e' ? ' <a href="e2e/index.html">Playwright</a>' : ''}</tr>`).join('')}</table>
${results.filter((r) => r.failed).map((r) => `<h2>${r.name}: failed</h2><ul>${r.failures.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>`).join('')}
${fatal ? `<p class="bad">Stopped early: ${esc(fatal.message)}</p>` : ''}${cov ? '<p><a href="coverage/index.html">Coverage by file</a></p>' : ''}</html>`);
process.exit(bad ? 1 : 0);

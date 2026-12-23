// Live UI check: the automated version of SMOKE_TEST.md's manual steps 1-10, in real browsers (Playwright,
// chromium). Run it against the deployed site after smoke_live.mjs; deploy.ps1 does.
//
//   node scripts/smoke_live_ui.mjs <web URL> <API URL> [--out <dir>]
//
// It asks for a teacher/admin email and password (hidden, never printed or stored), or reads them from
// SMOKE_ADMIN_EMAIL / SMOKE_ADMIN_PASSWORD (deploy.ps1 passes them in the process environment only).
// It registers one throwaway student (smoke_ui_<timestamp>, ISE semester 4, where the evaluation
// lives) on an emulated Pixel 7, and drives the teacher on a desktop browser:
//   evaluation -> gate opens; class test (Agents + Search, 4 tasks) starting in 2 minutes, 8 minute
//   window; monitor; messages; tab switch; +5 min; device lock + reset; submit; results.
// The class test is scheduled for ISE semester 4, so that class sees it (and its notifications) for
// about ten minutes; cleanup deletes the test with its notifications and the throwaway student.
// Cleanup runs even if a check fails. Screenshots go to --out (default deploy_logs/ui_<timestamp>).
// Takes about 12 minutes (the class test window has to close before results open).
// Exit code 0 = every check passed.
// The Device lock setting (GET /api/admin/device-lock) is read first: when it is OFF, the device-lock
// checks print "SKIP  device lock is off (admin setting): <check>" and everything else still runs (the
// desktop then simply signs in for the results step). A skipped check is not a failure.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';
import { contrasts } from './page_contrast.mjs';
import { TASKS } from '../src/tasks/bank.js';
import { computeKey } from '../src/tasks/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const positional = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--out');
const [webArg, apiArg] = positional;
if (!/^https?:\/\//.test(webArg ?? '') || !/^https?:\/\//.test(apiArg ?? '')) {
  console.log('Usage: node scripts/smoke_live_ui.mjs <web URL> <API URL> [--out <dir>]');
  process.exit(2);
}
const WEB = webArg.replace(/\/+$/, '');
const API = apiArg.replace(/\/+$/, '').replace(/(\/api)?$/, '/api');
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '_').slice(0, 15);
const OUT = args.includes('--out') ? path.resolve(args[args.indexOf('--out') + 1]) : path.join(ROOT, 'deploy_logs', `ui_${stamp}`);
fs.mkdirSync(OUT, { recursive: true });

const WINDOW_MIN = 8;
const REFUSED = 'This account is registered to another device. Ask your teacher to reset it.';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const clock = () => `${String(Math.floor((Date.now() - t0) / 60000)).padStart(2, '0')}:${String(Math.floor((Date.now() - t0) / 1000) % 60).padStart(2, '0')}`;
const info = (m) => console.log(`${clock()}       ${m}`);
let failed = 0;
let skipped = 0;
const skip = (name) => { skipped += 1; console.log(`${clock()} SKIP  device lock is off (admin setting): ${name}`); };
const check = (ok, name, note = '') => {
  if (!ok) failed += 1;
  console.log(`${clock()} ${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
  return ok;
};
const tid = (id) => `[data-testid="${id}"]`;
let shots = 0;
async function shot(page, name) {
  shots += 1;
  const file = path.join(OUT, `${String(shots).padStart(2, '0')}_${name}.png`);
  await page.screenshot({ path: file, fullPage: false }).catch(() => {});
}
async function until(fn, ms = 15000, every = 400) {
  const end = Date.now() + ms;
  let v;
  while (Date.now() < end) {
    v = await fn().catch(() => null);
    if (v) return v;
    await sleep(every);
  }
  return v;
}

async function call(method, p, { token, body, headers = {} } = {}) {
  try {
    const r = await fetch(API + p, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(90000),
    });
    let json = null;
    try { json = await r.json(); } catch { /* not JSON */ }
    return { status: r.status, json, data: json?.data };
  } catch (e) {
    return { status: null, json: null, data: null, error: e.message };
  }
}

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
    if (hidden) rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); };
    rl.question(question, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(a.trim()); });
  });
}

// ---------- answer keys: computed from the served task with the same solvers the server uses ----------
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
async function keyFor(q) {
  const { task: kind, ...spec } = q.presentation ?? {};
  if (kind === 'sql_query') {
    const entry = TASKS.find((t) => t.kind === 'sql_query' && norm(t.prompt) === norm(q.prompt));
    if (!entry) return null;
    return computeKey(kind, spec, entry);
  }
  return computeKey(kind, spec);
}

/** Solves a served task on screen by tapping and typing, like a student who knows the answer. */
async function solve(page, q) {
  const kind = q.presentation?.task;
  const key = await keyFor(q);
  if (!key) return false;
  await page.waitForSelector(`[data-task="${kind}"]`, { timeout: 20000 });
  if (kind === 'agent_run') for (const a of key.actions) await page.click(`[data-action="${a}"]`);
  if (kind === 'search_order') {
    for (const id of key.expand) await page.click(`[data-node="${id}"]`);
    for (const id of key.path) await page.click(`[data-node="${id}"]`);
  }
  if (kind === 'sql_query') {
    await page.fill(tid('sql-input'), key.sql);
    await page.click(tid('sql-run'));
    await page.waitForSelector(`${tid('sql-output')} table`, { timeout: 20000 });
  }
  if (kind === 'normalise') {
    for (const [i, cols] of key.tables.entries()) {
      await page.click(tid('norm-new-table'));
      for (const c of cols) await page.locator(tid('norm-table')).nth(i).locator(`[data-add="${c}"]`).click();
    }
  }
  await sleep(200);
  return true;
}

async function openAs(ctx, token, p, deviceId = null) {
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message.slice(0, 200)));
  await page.goto(`${WEB}/login`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(([t, d]) => { if (t) localStorage.setItem('token', t); if (d) localStorage.setItem('lx_device_id', d); }, [token, deviceId]);
  if (p) await page.goto(WEB + p, { waitUntil: 'networkidle' });
  return page;
}

// ---------- run ----------
console.log(`LearnifyX live UI check: web ${WEB}, API ${API}`);
console.log(`Screenshots: ${OUT}\n`);
const adminEmail = process.env.SMOKE_ADMIN_EMAIL || await ask('Teacher/admin email: ');
const adminPassword = process.env.SMOKE_ADMIN_PASSWORD || await ask('Password (hidden): ', { hidden: true });
const lg = await call('POST', '/auth/login', { body: { email: adminEmail, password: adminPassword } });
if (!check(lg.status === 200 && lg.data?.user?.role === 'ADMIN', 'teacher signs in (API)', lg.status === 200 ? `role ${lg.data?.user?.role}` : `${lg.status} ${lg.json?.message ?? lg.error ?? ''}`)) {
  console.log('\n1 check(s) FAILED');
  process.exit(1);
}
const admin = { token: lg.data.token };
const setting = await call('GET', '/admin/device-lock', { token: admin.token });
const lockKnown = setting.status === 200 && typeof setting.data?.enabled === 'boolean';
check(lockKnown, 'read the Device lock setting (admin)', lockKnown ? (setting.data.enabled ? 'ON' : 'OFF') : `${setting.status} ${setting.json?.message ?? setting.error ?? ''}; running every check as if it is ON`);
const lockOn = !lockKnown || setting.data.enabled;

const ts = Date.now();
const S = {
  email: `smoke_ui_${ts}@smoke.learnifyx.test`,
  password: `Sm0ke!${String(ts).slice(-6)}u`,
  first: 'Smoke',
  last: `UI ${ts}`,
  device: randomBytes(24).toString('hex'),
};
S.name = `${S.first} ${S.last}`;
const PIXEL = devices['Pixel 7'];
let browser; let ct = null; let attemptId = null;

try {
  // The student signs up "on the phone": same user agent and device id as the Pixel context.
  const reg = await call('POST', '/auth/register', {
    headers: { 'User-Agent': PIXEL.userAgent },
    body: { first_name: S.first, last_name: S.last, email: S.email, password: S.password, confirmPassword: S.password, age: 20, usn: `SMUI${String(ts).slice(-8)}`, branch: 'ISE', semester: 4, device_id: S.device },
  });
  S.id = reg.data?.user?.id; S.token = reg.data?.token;
  if (!check(reg.status === 201 && S.token, `register throwaway student ${S.email}`, `${reg.status} ${reg.status === 201 ? `id ${S.id}` : reg.json?.message ?? reg.error ?? ''}`)) throw new Error('stop');
  if (reg.data.device_id && reg.data.device_id !== S.device) S.device = reg.data.device_id;

  browser = await chromium.launch();
  const teacherCtx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  const phoneCtx = await browser.newContext({ ...PIXEL });
  const t = await openAs(teacherCtx, admin.token, '/admin/class-tests');
  t.on('dialog', (d) => d.accept());
  const s = await openAs(phoneCtx, S.token, '/dashboard', S.device);

  // 1. Evaluation -> gate opens
  await s.waitForSelector(tid('start-test'), { timeout: 30000 });
  check(s.url().includes('/assessments/evaluation'), 'new student is sent to the evaluation', new URL(s.url()).pathname);
  const started = s.waitForResponse((r) => r.url().includes('/assessments/evaluation/start') && r.request().method() === 'POST', { timeout: 60000 });
  await s.click(tid('start-test'));
  const evalQs = (await (await started).json()).data.questions;
  await s.waitForSelector(tid('eval-runner'), { timeout: 30000 });
  let solvedEval = 0;
  for (const [i, q] of evalQs.entries()) {
    if (q.qtype !== 'task') continue;
    await s.click(`[data-q-dot="${i}"]`);
    await sleep(250);
    if (await solve(s, q)) solvedEval += 1;
    if (solvedEval === 1) await shot(s, 'evaluation_task_phone');
  }
  info(`evaluation: solved ${solvedEval} of ${evalQs.length} items (${evalQs.filter((q) => q.qtype === 'task').length} are tasks)`);
  await s.click(`[data-q-dot="${evalQs.length - 1}"]`);
  const submitted = s.waitForResponse((r) => /\/assessments\/\d+\/submit/.test(r.url()) && r.request().method() === 'POST', { timeout: 60000 });
  await s.click(tid('submit-test'));
  await sleep(500);
  if (await s.$(tid('submit-anyway'))) await s.click(tid('submit-anyway'));
  const evalRes = (await (await submitted).json()).data ?? {};
  const pct = Number(evalRes.overall_pct ?? evalRes.score_pct ?? 0);
  await s.waitForSelector(`${tid('eval-to-dashboard')}, ${tid('gate-profile')}`, { timeout: 60000 }).catch(() => {});
  await shot(s, 'evaluation_result_phone');
  await s.goto(`${WEB}/dashboard`, { waitUntil: 'networkidle' });
  await sleep(1500);
  check(pct >= 60 && new URL(s.url()).pathname === '/dashboard', 'student completes the evaluation (>= 60%) -> gate opens', `${pct}%, now on ${new URL(s.url()).pathname}`);
  await shot(s, 'dashboard_after_evaluation_phone');

  // 2. Teacher creates the class test in the UI: Agents + Search, 4 tasks, starts in 2 minutes, 8 minutes
  const opts = (await call('GET', '/admin/class-tests/options', { token: admin.token })).data;
  const ai = opts?.subjects?.find((x) => x.topics.some((tp) => /agent/i.test(tp.name)) && x.topics.some((tp) => /search/i.test(tp.name)));
  if (!check(Boolean(ai), 'class test options list a subject with Agents + Search', ai ? `${ai.name}: ${ai.topics.map((x) => x.name).join(', ')}` : 'not found')) throw new Error('stop');
  const title = `Smoke UI check ${ts}`;
  await t.click(tid('new-class-test'));
  await t.fill('[data-field="title"]', title);
  await t.selectOption('[data-field="subject"]', String(ai.id));
  await t.waitForSelector(tid('topic-picker'));
  for (const b of await t.locator(`${tid('topic-picker')} button`).all()) {
    if (/agent|search/i.test(await b.innerText())) await b.click();
  }
  await t.fill('[data-field="task-count"]', '4');
  await t.fill('[data-field="duration"]', String(WINDOW_MIN));
  await t.fill('[data-field="max-warnings"]', '2');
  await t.click('[data-start-in="2"]');
  await t.selectOption('[data-field="audience"]', 'ISE|4');
  await shot(t, 'teacher_new_class_test');
  const created = t.waitForResponse((r) => /\/admin\/class-tests$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST', { timeout: 30000 });
  await t.click('[data-action="save"]');
  const cres = await created;
  const cbody = await cres.json().catch(() => ({}));
  ct = cbody.data ?? null;
  if (!check(cres.status() === 201 && ct?.id, 'teacher creates the class test (Agents + Search, 4 tasks, 8 min)', `${cres.status()} ${ct?.id ? `id ${ct.id}, starts ${ct.starts_at}` : cbody.message ?? ''}`)) throw new Error('stop');
  const startsAt = new Date(ct.starts_at).getTime();
  const endsAt = startsAt + WINDOW_MIN * 60000;

  // 3. The student sees it open on time
  await s.goto(`${WEB}/class-tests/${ct.id}`, { waitUntil: 'networkidle' });
  await shot(s, 'class_test_waiting_phone');
  info(`waiting for the start (${Math.max(0, Math.round((startsAt - Date.now()) / 1000))} s)`);
  const openedAt = await until(async () => ((await s.$(`${tid('class-test-join')}:not([disabled])`)) ? Date.now() : null), startsAt - Date.now() + 90000, 500);
  check(Boolean(openedAt) && openedAt >= startsAt - 5000 && openedAt <= startsAt + 45000, 'student sees the class test open on time',
    openedAt ? `${Math.round((openedAt - startsAt) / 1000)} s after the start time, no reload` : 'Join never appeared');
  const joined = s.waitForResponse((r) => r.url().includes(`/class-tests/${ct.id}/join`) && r.request().method() === 'POST', { timeout: 30000 });
  await s.click(tid('class-test-join'));
  const jbody = (await (await joined).json()).data;
  const ctQs = jbody.questions ?? [];
  attemptId = jbody.attempt_id ?? jbody.attempt?.id ?? null;
  check(ctQs.length === 4 && ctQs.every((q) => ['agent_run', 'search_order'].includes(q.presentation?.task)), 'class test serves 4 Agents/Search tasks', ctQs.map((q) => q.presentation?.task).join(', '));
  await solve(s, ctQs[0]);
  await s.getByRole('button', { name: 'Next', exact: true }).click();
  await shot(s, 'class_test_task_phone');

  // 4. Monitor: Online, device line, task number, answered count
  await t.goto(`${WEB}/admin/live-tests`, { waitUntil: 'networkidle' });
  await t.selectOption(tid('test-filter'), `ct:${ct.id}`).catch(() => {});
  const card = () => t.evaluate((n) => {
    const c = [...document.querySelectorAll('[data-testid="live-card"]')].find((x) => x.textContent.includes(n));
    if (!c) return null;
    const g = (id) => c.querySelector(`[data-testid="${id}"]`)?.textContent.trim() ?? null;
    return { attempt: c.dataset.attempt, status: c.dataset.status, alerts: c.dataset.alerts, device: g('live-device'), connection: g('live-connection'), question: g('live-question'), answered: g('live-answered'), warnings: c.querySelector('[data-testid="card-warnings"]')?.dataset.count ?? '0', events: g('live-events'), messages: [...c.querySelectorAll('[data-testid="message-status"]')].map((e) => e.textContent.trim()) };
  }, S.name);
  const c1 = await until(async () => { const c = await card(); return c && /online/i.test(c.connection) && c.question?.startsWith('2 of') && c.answered?.startsWith('1 ') ? c : null; }, 30000);
  const c1b = c1 ?? await card();
  check(Boolean(c1) && /android/i.test(c1.device ?? ''), 'monitor shows the student Online with device, task number and answered count',
    c1b ? `${c1b.connection} · ${c1b.device} · task ${c1b.question} · answered ${c1b.answered}` : 'no card');
  attemptId = attemptId ?? c1b?.attempt;
  await shot(t, 'monitor_card');
  const cardSel = `${tid('live-card')}[data-attempt="${c1b?.attempt}"]`;

  // 5. Messages (to the student, to all) arrive as plain text
  const send = async (scope, text) => { const box = t.locator(`${scope} input`).first(); await box.fill(text); await box.press('Enter'); };
  const plain = async (text) => {
    const m = await s.waitForSelector(tid('teacher-message'), { timeout: 20000 });
    await sleep(300);
    const r = await m.evaluate((e) => ({ text: e.innerText, tags: e.querySelectorAll('b, i, script').length }));
    await shot(s, `message_${shots}_phone`);
    await s.click(tid('message-ok')).catch(() => {});
    return r.text.includes(text) && r.tags === 0 ? r : { ...r, bad: true };
  };
  const m1 = '<b>Smoke</b> check: only you & nobody else';
  await send(`${cardSel} ${tid('message-one')}`, m1);
  const r1 = await plain(m1).catch((e) => ({ bad: true, text: e.message }));
  check(!r1.bad, 'message to the student is shown as plain text', r1.bad ? r1.text?.slice(0, 120) : 'tags shown literally');
  const m2 = '<i>Everyone</i>: smoke check message to all';
  await send(`.admin-card:has-text("Message everyone in") ${tid('message-all')}`, m2);
  const r2 = await plain(m2).catch((e) => ({ bad: true, text: e.message }));
  check(!r2.bad, 'message to all is shown to the student as plain text', r2.bad ? r2.text?.slice(0, 120) : 'tags shown literally');

  // 6. Tab switch (hidden for 3 s) -> warning 1 of 2, teacher event + alert
  await s.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await sleep(3000);
  await s.evaluate(() => { delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
  const warn = await s.waitForSelector(tid('tab-warning'), { timeout: 15000 }).then((e) => e.evaluate((x) => ({ count: x.dataset.count, max: x.dataset.max }))).catch(() => null);
  await shot(s, 'tab_warning_phone');
  check(warn?.count === '1' && warn?.max === '2', 'tab switch > 2 s -> student warning 1 of 2', warn ? `warning ${warn.count} of ${warn.max}` : 'no warning');
  await s.click(tid('tab-warning-ok')).catch(() => {});
  const c2 = await until(async () => { const c = await card(); return c?.warnings === '1' ? c : null; }, 20000);
  const notes = (await call('GET', '/notifications', { token: admin.token })).data;
  const alert = (notes?.items ?? []).find((n) => n.type === 'tab_switch' && n.title.includes(S.name));
  check(Boolean(c2) && /tab|left|switch/i.test(c2.events ?? '') && Boolean(alert), 'teacher sees the tab-switch event and gets an alert',
    `card warnings ${c2?.warnings ?? '?'}, event ${/tab|left|switch/i.test(c2?.events ?? '') ? 'yes' : 'no'}, alert ${alert ? `"${alert.title}"` : 'none'}`);
  await shot(t, 'monitor_tab_switch');

  // 7. +5 min -> the student's timer jumps without a reload
  const secs = (txt) => (txt ?? '').split(':').map(Number).reduce((a, b) => a * 60 + b, 0);
  let navs = 0;
  s.on('framenavigated', (f) => { if (f === s.mainFrame()) navs += 1; });
  const before = secs(await s.textContent(tid('test-timer')));
  await t.click(`${cardSel} ${tid('add-time-5')}`);
  const after = await until(async () => { const v = secs(await s.textContent(tid('test-timer'))); return v >= before + 240 ? v : null; }, 20000, 500);
  check(Boolean(after) && navs === 0, '+5 min -> the student timer jumps without a reload', `${before} s -> ${after ?? secs(await s.textContent(tid('test-timer')))} s, ${navs} reload(s)`);
  await shot(s, 'timer_after_add_time_phone');

  // 8. The student finishes and submits once
  let submits = 0;
  s.on('request', (r) => { if (r.method() === 'POST' && /\/submit$/.test(new URL(r.url()).pathname)) submits += 1; });
  for (let i = 1; i < ctQs.length; i++) {
    await solve(s, ctQs[i]);
    if (i < ctQs.length - 1) await s.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await s.getByRole('button', { name: 'Submit test', exact: true }).click();
  const done = await s.waitForSelector(`${tid('result-pending')}, ${tid('result-ready')}`, { timeout: 30000 }).then(() => true).catch(() => false);
  await sleep(1500);
  check(done && submits === 1, 'student submits once', `${submits} submit request(s)`);
  await shot(s, 'submitted_phone');

  // 9. Device lock: a desktop login is refused; the teacher resets the device; then it can log in
  const deskCtx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  const d = await deskCtx.newPage();
  const signIn = async () => {
    await d.goto(`${WEB}/login`, { waitUntil: 'networkidle' });
    await d.fill('input[type="email"]', S.email);
    await d.fill('input[type="password"]', S.password);
    const res = d.waitForResponse((r) => r.url().includes('/auth/login') && r.request().method() === 'POST', { timeout: 60000 });
    await d.click('button[type="submit"]');
    const r = await res;
    await sleep(1500);
    return r.status();
  };
  if (!lockOn) {
    skip('device lock: a second device (desktop) is refused with the message');
    skip('teacher resets the device -> the desktop can log in');
    const inStatus = await signIn();
    const inPath = new URL(d.url()).pathname;
    check(inStatus === 200 && !inPath.startsWith('/login'), 'the desktop signs in (needed for the results step)', `HTTP ${inStatus}, now on ${inPath}`);
  } else {
    const refusedStatus = await signIn();
    const refusedShown = (await d.innerText('body')).includes(REFUSED);
    await shot(d, 'device_refused_desktop');
    check(refusedStatus === 403 && refusedShown, 'device lock: a second device (desktop) is refused with the message', `HTTP ${refusedStatus}, message ${refusedShown ? 'shown' : 'missing'}`);
    await t.goto(`${WEB}/admin/students`, { waitUntil: 'networkidle' });
    const resetBtn = `${tid('reset-device')}[data-student="${S.id}"]`;
    const listed = await t.waitForSelector(resetBtn, { timeout: 30000 }).then(() => true).catch(() => false);
    if (!listed) {
      const shown = (await t.innerText('main').catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 120);
      await shot(t, 'teacher_students_page');
      check(false, "teacher's Students page lists the student (for Reset device)", shown || 'row not found');
      throw new Error('stop');
    }
    await t.click(resetBtn);
    await t.waitForFunction((id) => document.querySelector(`[data-testid="student-device"][data-student="${id}"]`)?.textContent.includes('None yet'), S.id, { timeout: 20000 }).catch(() => {});
    await shot(t, 'teacher_reset_device');
    const inStatus = await signIn();
    const inPath = new URL(d.url()).pathname;
    check(inStatus === 200 && !inPath.startsWith('/login'), 'teacher resets the device -> the desktop can log in', `HTTP ${inStatus}, now on ${inPath}`);
  }

  // 10. Results: open when the window closes; the student's numbers match the teacher's
  const wait = endsAt + 5000 - Date.now();
  if (wait > 0) info(`waiting ${Math.round(wait / 1000)} s for the class test window to close`);
  while (Date.now() < endsAt + 5000) await sleep(Math.min(30000, endsAt + 5000 - Date.now()));
  await d.goto(`${WEB}/class-tests/${ct.id}`, { waitUntil: 'networkidle' });
  const ready = await d.waitForSelector(tid('result-ready'), { timeout: 60000 }).then(() => true).catch(() => false);
  const score = ready ? await d.textContent(tid('result-score')) : null;
  const answered = ready ? await d.textContent(tid('result-answered')) : null;
  await shot(d, 'student_result_desktop');
  const mm = (answered ?? '').match(/Answered (\d+) of (\d+)(?: · (\d+) fully right)?/);
  const sCorrect = mm ? Number(mm[3] ?? 0) : null; const sTotal = mm ? Number(mm[2]) : null;
  check(ready && mm && sTotal === 4, 'student result shows x/y correct', `${score?.trim()} · ${answered?.trim()} -> ${sCorrect}/${sTotal} correct`);
  const results = (await call('GET', `/admin/class-tests/${ct.id}/results`, { token: admin.token })).data;
  const row = results?.rows?.find((x) => x.student.id === S.id);
  await t.goto(`${WEB}/admin/class-tests/${ct.id}`, { waitUntil: 'networkidle' });
  await sleep(1500);
  const page = await t.innerText('body');
  await shot(t, 'teacher_results');
  // Phase 1C A8: these results were once near-white on white. Nothing under 3:1 may come back.
  const faint = (await contrasts(t)).filter((x) => x.ratio < 3).map((x) => `${x.ratio}:1 "${x.text}"`);
  check(!faint.length, "every text of the teacher's results can be read", faint.slice(0, 5).join(', '));
  check(row && row.correct === sCorrect && Math.round(row.score_pct) === Number(String(score).replace(/[^\d]/g, '')) && page.includes(S.name),
    "teacher's results match the student's", row ? `teacher: ${row.correct}/${row.total_questions ?? sTotal} correct, ${row.score_pct}%; student: ${sCorrect}/${sTotal}, ${score?.trim()}` : 'student not in the results');

  const errs = [t, s, d].flatMap((p) => p.errors ?? []);
  check(errs.length === 0, 'no JavaScript errors on any page', errs.slice(0, 2).join(' | '));
} catch (e) {
  if (e.message !== 'stop') check(false, 'unexpected error', e.message.split('\n')[0].slice(0, 300));
  if (browser) for (const c of browser.contexts()) for (const p of c.pages()) await shot(p, 'at_error');
} finally {
  // Cleanup, even after a failure: end a running attempt, delete the student (its attempts go with it), then the test.
  if (browser) await browser.close().catch(() => {});
  if (attemptId) await call('POST', `/admin/live-tests/${attemptId}/end`, { token: admin.token });
  if (S.id) {
    const del = await call('DELETE', `/admin/students/${S.id}`, { token: admin.token });
    const gone = await call('GET', `/admin/students/${S.id}`, { token: admin.token });
    check(del.status === 200 && gone.status === 404, 'cleanup: throwaway student deleted and gone', `delete ${del.status}, then GET ${gone.status}`);
  }
  if (ct?.id) {
    let del = await call('DELETE', `/admin/class-tests/${ct.id}`, { token: admin.token });
    if (del.status === 409 || del.status === 404) {
      // no delete route (older API) or still blocked: cancel it at least
      const cancel = await call('POST', `/admin/class-tests/${ct.id}/cancel`, { token: admin.token });
      info(`class test delete returned ${del.status} (${del.json?.message}); cancel returned ${cancel.status}`);
    }
    const gone = await call('GET', `/admin/class-tests/${ct.id}`, { token: admin.token });
    check(del.status === 200 && gone.status === 404, 'cleanup: class test deleted and gone', `delete ${del.status}, then GET ${gone.status}`);
  }
  await call('POST', '/auth/logout', { token: admin.token });
  console.log(`\nScreenshots: ${OUT}`);
  console.log(`\n${failed ? `${failed} check(s) FAILED` : skipped ? `ALL PASSED (${skipped} skipped: device lock is off)` : 'ALL PASSED'}`);
  process.exitCode = failed ? 1 : 0;
}

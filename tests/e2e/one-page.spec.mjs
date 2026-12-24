// PHASE1C_ONE_PAGE.md in real browsers: a running test is used on one page at a time. A page that was left open pauses, "Continue
// here" moves the test back, and nothing an older page shows, sends or hands in takes the place of newer work.
// 1C-03, 1C-04 and 1C-05 are the review's cases with its numbers. @phone: runs in WebKit too.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { ok } from '../lib/client.mjs';
import { admin, allRight, answersFor, closeDb, db, fromJson, student } from '../lib/users.mjs';
import { answer } from './steps.mjs';
import { looksRight, signInAs } from './lib.mjs';
import { ask, classTest, closeSockets, connect } from '../lib/live.mjs';
test.afterAll(async () => { closeSockets(); await closeDb(); }); test.setTimeout(200000);

const row = async (id, i) => { const [[r]] = await db().query('SELECT response, self_report FROM test_live_answers WHERE attempt_id = ? AND question_index = ?', [id, i]); return r ? (r.self_report ?? (fromJson(r.response) === null ? 'blank' : JSON.stringify(fromJson(r.response)))) : 'no row'; };
/** Waits until the server holds this: how long an answer takes on a busy machine is not the question here. */
const holds = (id, i) => expect.poll(() => row(id, i), { timeout: 20000 });
const sqlRow = (sql) => JSON.stringify({ task: 'sql_query', sql });
const result = async (id) => { const [[a]] = await db().query('SELECT status, correct_count, score_pct, addressed_count, tab_switches, (SELECT COUNT(*) FROM assessment_answers x WHERE x.attempt_id = a.id AND x.response IS NOT NULL) n, (SELECT COUNT(*) FROM assessment_answers x WHERE x.attempt_id = a.id AND x.self_report IS NOT NULL) unsure FROM assessment_attempts a WHERE id = ?', [id]); return { ...a, score_pct: Number(a.score_pct) }; };
const over = (id) => expect.poll(async () => (await result(id)).status, { timeout: 90000 }).not.toBe('in_progress');
/** The time is up for the server and in this browser. */
const timeIsUp = async (d, id) => { await db().query('UPDATE assessment_attempts SET started_at = TIMESTAMPADD(SECOND, -time_limit_seconds - 2, NOW()) WHERE id = ?', [id]); await d.page.clock.setSystemTime(Date.now() + 31 * 60 * 1000); };
const START = { evaluation: ['/assessments/evaluation', 'start-test'], topic: ['/assessments/topic/42', 'start-test'] };
/** A browser of its own (or a tab in one), its live connection in our hands: `dead` lets nothing through, `quiet` no notification (a class test of another test file goes to every student). */
const device = async (browser, u, { ctx = null, width = 1366, quiet = false } = {}) => {
  ctx ??= await browser.newContext({ viewport: { width, height: 900 } }); const page = await ctx.newPage(); const d = { page, ctx, dead: false, n: 0 };
  await page.routeWebSocket(/\/socket\.io\//, (ws) => { const s = ws.connectToServer(); ws.onMessage((m) => { if (!d.dead) s.send(m); }); s.onMessage((m) => { if (!d.dead && !(quiet && String(m).includes('"notification:new"'))) ws.send(m); }); d.last = ws; d.n += 1; });
  await signInAs(page, u);
  d.running = page.getByTestId('test-header'); d.moved = page.getByTestId('test-moved');
  d.open = async ([url, button]) => { await page.goto(url); await page.getByTestId(button).click(); await expect(d.running).toBeVisible({ timeout: 20000 }); await page.waitForTimeout(1200); return d; };
  d.go = (i) => page.locator(`[data-q-dot="${i}"]`).or(page.getByRole('button', { name: new RegExp(`^Question ${i + 1}(,|$)`) })).first().click();
  d.sql = async (t) => { await page.getByTestId('sql-input').fill(t); await page.waitForTimeout(1300); }; d.shows = () => page.getByTestId('sql-input').inputValue();
  d.unsure = async () => { await page.getByTestId('unsure-toggle').click(); await page.waitForTimeout(1300); };
  d.answer = async () => { await answer(page); await page.waitForTimeout(1300); }; d.state = (i) => page.locator(`[data-q-dot="${i}"]`).getAttribute('data-state');
  d.back = async () => { const k = d.n; d.dead = false; await d.last.close(); await expect.poll(() => d.n).toBeGreaterThan(k); }; // connected again
  d.here = async () => { await page.getByTestId('continue-here').click(); await expect(d.running).toBeVisible(); await page.waitForTimeout(1200); };
  return d;
};
const attemptOf = async (u) => (await db().query('SELECT id FROM assessment_attempts WHERE user_id = ? ORDER BY id DESC LIMIT 1', [u.id]))[0][0].id;
/** Answers over the live connection as the page in use, without clicking through the tasks. */
const say = async (u, id, list) => { const s = await connect(u.token); const [[{ active_page: page }]] = await db().query('SELECT active_page FROM assessment_attempts WHERE id = ?', [id]);
  for (const [i, a] of list) expect((await ask(s, 'test:answer', { attemptId: id, page: page ?? undefined, questionId: a.question_id, index: i, response: a.response, ...(a.self ? { selfReport: a.self } : {}) })).ok).toBe(true); s.close(); };
const evaluation = async () => { const u = await student({ cleared: false }); const at = await ok('POST', '/assessments/evaluation/start', { token: u.token }); const right = await allRight(at.questions); return { u, id: at.attempt_id, right, at, sql: at.questions.findIndex((q) => q.presentation?.task === 'sql_query'), robot: at.questions.findIndex((q) => q.presentation?.task === 'agent_run') }; };

for (const what of ['a real answer', '"I do not know"']) test(`1C-03: ${what} taken back on the other device stays taken back when the time runs out on the page that still shows it: 6 of 11, 54.55%`, async ({ browser }) => {
  const x = await evaluation(); const all = x.right.map((a, i) => [i, a]); const seven = [all[x.sql], ...all.filter(([i]) => i !== x.sql).slice(0, 6)];
  if (what !== 'a real answer') seven[0] = [x.sql, { question_id: x.right[x.sql].question_id, response: null, self: 'unsure' }];
  await say(x.u, x.id, seven); const A = await (await device(browser, x.u)).open(START.evaluation); const B = await (await device(browser, x.u)).open(START.evaluation);
  await expect(A.moved).toBeVisible(); await B.go(x.sql); if (what === 'a real answer') await B.sql(''); else await B.unsure();
  await holds(x.id, x.sql).toBe('blank'); await B.ctx.close(); // the other device is switched off
  await timeIsUp(A, x.id); await expect(A.moved).toContainText('Your saved answers are being handed in'); await over(x.id);
  const r = await result(x.id); expect([r.status, r.n, r.score_pct, r.unsure, r.addressed_count]).toEqual(['abandoned', 6, 54.55, 0, null]);
  await expect(A.page.getByTestId('eval-not-accepted')).toBeVisible(); await A.ctx.close();
});

test('1C-04: emptied without a connection, answered on the other device, opened again: the newer answer stays, 7 of 11, 63.64%', async ({ browser }) => {
  const x = await evaluation(); const t = await admin(); const A = await (await device(browser, x.u)).open(START.evaluation); await A.go(x.sql); await A.sql('SELECT name FROM students'); await holds(x.id, x.sql).toContain('SELECT name');
  A.dead = true; await A.sql(''); await A.page.goto('about:blank'); A.dead = false; // closed before it was connected again
  const B = await (await device(browser, x.u)).open(START.evaluation); await B.go(x.sql); await B.sql(x.right[x.sql].response.sql); await holds(x.id, x.sql).toBe(sqlRow(x.right[x.sql].response.sql)); const now = await row(x.id, x.sql); await say(x.u, x.id, x.right.map((a, i) => [i, a]).filter(([i]) => i !== x.sql).slice(0, 6));
  for (let k = 0; k < 2; k += 1) { await A.open(START.evaluation); await A.go(x.sql); expect(await A.shows()).toBe(x.right[x.sql].response.sql); await A.page.waitForTimeout(1500); expect(await row(x.id, x.sql)).toBe(now); }
  await ok('POST', `/admin/live-tests/${x.id}/end`, { token: t.token }); const r = await result(x.id); expect([r.status, r.correct_count, r.score_pct]).toEqual(['completed', 7, 63.64]); await A.ctx.close(); await B.ctx.close();
});

const keys = async (id) => { const [[{ served }]] = await db().query('SELECT served_question_ids served FROM assessment_attempts WHERE id = ?', [id]); const ids = fromJson(served).map(Number); return (await answersFor(ids.map((question_id) => ({ question_id })))).map((a) => a.response.sql); };
for (const [kind, end] of [['class test', 'connected again'], ['class test', 'opened again'], ['topic test', 'connected again'], ['topic test', 'time is up']]) test(`1C-05, ${kind}, ${end}: an answer emptied without a connection does not remove the newer one of the other device: all right, 100%`, async ({ browser }) => {
  const u = await student(); const t = await admin(); const ct = kind === 'class test' ? await classTest(t, { topic_ids: [42], task_count: 3 }) : null; const where = ct ? [`/class-tests/${ct.id}`, 'class-test-join'] : START.topic;
  const A = await (await device(browser, u)).open(where); const id = await attemptOf(u); const right = await keys(id);
  await A.sql('SELECT name FROM employees'); await holds(id, 0).toContain('SELECT name FROM employees'); A.dead = true; await A.sql('');
  const B = await (await device(browser, u)).open(where); for (const [i, sql] of right.entries()) { await B.go(i); await B.sql(sql); await holds(id, i).toBe(sqlRow(sql)); }
  const saved = await Promise.all(right.map((_, i) => row(id, i)));
  if (end === 'opened again') { A.dead = false; await A.open(where); await A.go(0); expect(await A.shows()).toBe(right[0]); await A.page.waitForTimeout(1500); }
  else if (end === 'connected again') { await A.back(); await expect(A.moved).toBeVisible(); }
  else { await B.ctx.close(); await timeIsUp(A, id); await over(id); }
  if (end !== 'time is up') { expect(await Promise.all(right.map((_, i) => row(id, i)))).toEqual(saved); await ok('POST', `/admin/live-tests/${id}/end`, { token: t.token }); await B.ctx.close(); }
  const r = await result(id); expect([r.correct_count, r.score_pct]).toEqual([right.length, 100]); await A.ctx.close();
});

test('A, B, A, B: the test moves with "Continue here", and each page shows what was done on the other; new answers given without a connection are not lost', { tag: '@phone' }, async ({ browser }) => {
  const x = await evaluation(); const A = await (await device(browser, x.u)).open(START.evaluation); await A.go(x.sql); await A.sql('SELECT name FROM students'); await holds(x.id, x.sql).toContain('SELECT name');
  const B = await device(browser, x.u); A.dead = true; await A.go(x.robot); await A.answer(); await A.go(x.sql); await A.sql('SELECT usn FROM students'); // A has no connection and goes on
  await B.open(START.evaluation); await B.go(x.sql); expect(await B.shows()).toBe('SELECT name FROM students'); await B.sql('SELECT cgpa FROM students'); await holds(x.id, x.sql).toContain('cgpa');
  await expect(A.running).toBeVisible(); await A.back(); await expect(A.moved).toBeVisible(); expect(await row(x.id, x.sql)).toContain('cgpa'); expect(await row(x.id, x.robot)).toBe('no row');
  await A.here(); await expect(B.moved).toBeVisible(); await A.go(x.sql); expect(await A.shows()).toBe('SELECT cgpa FROM students'); expect(await A.state(x.robot)).toBe('counted'); // nobody else had answered that one
  await holds(x.id, x.robot).toContain('Forward'); await A.go(x.sql); await A.sql(''); await holds(x.id, x.sql).toBe('blank');
  await B.here(); await expect(A.moved).toBeVisible(); await B.go(x.sql); expect(await B.shows()).toBe(''); expect(await B.state(x.robot)).toBe('counted'); expect(await row(x.id, x.sql)).toBe('blank'); await A.ctx.close(); await B.ctx.close();
});

test('two tabs of one browser: the older tab pauses at once, also without a live connection, and does not write over the draft', async ({ browser }) => {
  const x = await evaluation(); const A = await (await device(browser, x.u)).open(START.evaluation); await A.go(x.sql); A.dead = true; await A.sql('SELECT name FROM students');
  const B = await (await device(browser, x.u, { ctx: A.ctx })).open(START.evaluation); await expect(A.moved).toBeVisible();
  await B.go(x.sql); expect(await B.shows()).toBe('SELECT name FROM students'); await holds(x.id, x.sql).toContain('SELECT name'); await B.sql('SELECT usn FROM students'); await holds(x.id, x.sql).toContain('usn'); // what A never sent is not lost
  await A.back(); await A.here(); await expect(B.moved).toBeVisible(); await A.go(x.sql); expect(await A.shows()).toBe('SELECT usn FROM students'); await A.ctx.close();
});

test('handed in on the other device: the paused page shows the result by itself; without a connection "Continue here" does, and never starts a new test', async ({ browser }) => {
  for (const connected of [true, false]) {
    const x = await evaluation(); const A = await (await device(browser, x.u)).open(START.evaluation); const B = await (await device(browser, x.u)).open(START.evaluation); await expect(A.moved).toBeVisible(); if (!connected) A.dead = true;
    await say(x.u, x.id, x.right.slice(0, 7).map((a, i) => [i, a])); await B.page.reload(); await B.page.getByTestId('start-test').click(); await expect(B.page.locator('[data-state="counted"]')).toHaveCount(7);
    await B.page.getByTestId('finish-now').click(); await B.page.getByTestId('submit-anyway').click(); await expect(B.page.locator('main')).toContainText('63.6%');
    if (!connected) { await A.page.waitForTimeout(1000); await expect(A.moved).toBeVisible(); await A.page.getByTestId('continue-here').click(); }
    await expect(A.page.locator('main')).toContainText('63.6%'); await expect(A.page.getByTestId('result-notice')).toHaveText('This test was already submitted.');
    expect((await db().query('SELECT COUNT(*) n FROM assessment_attempts WHERE user_id = ?', [x.u.id]))[0][0].n).toBe(1); await A.ctx.close(); await B.ctx.close();
  }
});

test('the reply to "Start" is lost after another page wrote nothing: pressing it again keeps what was changed without a connection; paused and handed in elsewhere: "Resume" shows the result', async ({ browser }) => {
  const x = await evaluation(); const A = await (await device(browser, x.u)).open(START.evaluation); await A.go(x.sql); await A.sql('SELECT name FROM students'); await holds(x.id, x.sql).toContain('SELECT name'); A.dead = true; await A.sql('SELECT usn FROM students'); A.dead = false;
  let lose = 2; await A.page.route('**/api/assessments/evaluation/start', async (r) => { if (lose) { lose -= 1; await r.fetch(); await r.abort(); } else await r.continue(); });
  await A.page.reload(); for (let k = 0; k < 2; k += 1) { await A.page.getByTestId('start-test').click(); await expect(A.page.getByRole('alert')).toBeVisible(); }
  await A.page.getByTestId('start-test').click(); await expect(A.running).toBeVisible(); await A.go(x.sql); expect(await A.shows()).toBe('SELECT usn FROM students'); await holds(x.id, x.sql).toContain('usn');
  await A.page.getByTestId('pause-test').click(); const at = await ok('POST', '/assessments/evaluation/start', { token: x.u.token }); await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: x.u.token, body: { answers: x.right.slice(0, 7) } });
  await A.page.getByTestId('resume-test').click(); await expect(A.page.locator('main')).toContainText('63.6%'); expect((await db().query('SELECT COUNT(*) n FROM assessment_attempts WHERE user_id = ?', [x.u.id]))[0][0].n).toBe(1); await A.ctx.close();
});

test('a paused page sends no answers when the time runs out, only the wish to hand in what is saved', async ({ browser }) => {
  const x = await evaluation(); const A = await (await device(browser, x.u)).open(START.evaluation); await A.go(x.sql); await A.sql('SELECT name FROM students'); await holds(x.id, x.sql).toContain('SELECT name');
  const B = await (await device(browser, x.u)).open(START.evaluation); await expect(A.moved).toBeVisible(); await B.ctx.close();
  const bodies = []; A.page.on('request', (r) => { if (/\/submit$/.test(r.url())) bodies.push(r.postDataJSON()); });
  await timeIsUp(A, x.id); await over(x.id); expect(bodies.map((b) => [b.answers, b.saved_only])).toEqual([[[], true]]); await A.ctx.close();
});

test('class test: leaving a paused page is not leaving the test; on the page in use it still is', async ({ browser }) => {
  const u = await student(); const ct = await classTest(await admin(), { topic_ids: [42], task_count: 3 }); const where = [`/class-tests/${ct.id}`, 'class-test-join']; const A = await (await device(browser, u)).open(where); const B = await (await device(browser, u)).open(where); await expect(A.moved).toBeVisible(); const id = await attemptOf(u);
  const leave = async (d) => { const hide = (v) => d.page.evaluate((h) => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v); await hide(true); await d.page.waitForTimeout(2600); await hide(false); await d.page.waitForTimeout(800); };
  await leave(A); await expect(A.page.getByTestId('tab-warning')).toHaveCount(0); expect((await result(id)).tab_switches).toBe(0);
  await leave(B); await expect(B.page.getByTestId('tab-warning')).toBeVisible(); expect((await result(id)).tab_switches).toBe(1);
  await leave(A); expect((await result(id)).tab_switches).toBe(1); await A.ctx.close(); await B.ctx.close();
});

for (const width of [360, 1366]) test(`the paused page at ${width} px: readable, reachable, nothing cut off; no connection is said, and tried again`, { tag: width === 360 ? '@phone' : [] }, async ({ browser }) => {
  const x = await evaluation(); const A = await (await device(browser, x.u, { width, quiet: true })).open(START.evaluation); const other = await ok('POST', '/assessments/evaluation/start', { token: x.u.token, body: { page: 'otherdevice1' } }); expect(other.resumed).toBe(true);
  await expect(A.moved).toBeVisible(); await expect(A.moved).toContainText('This test is open somewhere else'); await expect(A.moved).toContainText(/The timer keeps running: \d+:\d\d left/);
  await expect(A.moved).toContainText('Everything that was saved is kept. If you answered something here without a connection, it is not saved yet: press Continue here.'); expect((await looksRight(A.page, { touch: width < 768 })).filter((x) => !/Open menu/.test(x))).toEqual([]); // the menu button is the app's own
  const axe = await new AxeBuilder({ page: A.page }).include('[data-testid="test-moved"]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze(); expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  await A.page.route('**/api/assessments/evaluation/start', (r) => r.abort(), { times: 1 }); await A.page.getByTestId('continue-here').click(); await expect(A.moved.getByRole('alert')).toContainText('Check your connection'); await A.here(); await expect(A.moved).toHaveCount(0); await A.ctx.close();
});

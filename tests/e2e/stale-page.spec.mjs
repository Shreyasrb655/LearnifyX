// PHASE1C_STALE_PAGE_FIX.md: a page left open on one device never takes the place of what the student did on another one since,
// whether it gets its connection back, is loaded again, or its timer hands the test in. Evaluation and class tests.
// @phone: runs in WebKit too, one test for each way an old page comes back.
import { test, expect } from '@playwright/test';
import { ok } from '../lib/client.mjs';
import { admin, allRight, answersFor, closeDb, db, fromJson, student } from '../lib/users.mjs';
import { answer } from './steps.mjs';
import { signInAs } from './lib.mjs';
import { ask, classTest, closeSockets, connect } from '../lib/live.mjs';
test.afterAll(async () => { closeSockets(); await closeDb(); }); test.setTimeout(200000);
const row = async (id, i) => { const [[r]] = await db().query('SELECT response, self_report FROM test_live_answers WHERE attempt_id = ? AND question_index = ?', [id, i]); return r ? (r.self_report ?? (fromJson(r.response) === null ? 'blank' : JSON.stringify(fromJson(r.response)))) : 'no row'; };
/** What the page asked the server and has no answer to yet. rest(ms): the page has had time to send, and all of it was answered: no fixed time is long enough on a busy computer. */
const watchMessages = (d, page) => { d.asked = new Set(); d.out = (m) => { const id = /^42(\d+)/.exec(m)?.[1]; if (id) d.asked.add(id); }; d.in = (m) => { const id = /^43(\d+)/.exec(m)?.[1]; if (id) d.asked.delete(id); };
  d.rest = async (ms) => { await page.waitForTimeout(ms); await expect.poll(() => d.asked.size, { timeout: 20000 }).toBe(0); }; };
const open = async (browser, u) => { const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } }); const page = await ctx.newPage();
  // dead: nothing gets through. deaf: the server hears the page, the page hears nothing. held: confirmations kept back, for `release`.
  const d = { page, ctx, dead: false, deaf: false, held: null, last: null, n: 0, acks: 0 };
  await page.routeWebSocket(/\/socket\.io\//, (ws) => { const s = ws.connectToServer(); watchMessages(d, page); ws.onMessage((m) => { if (!d.dead) { d.out(m); s.send(m); } });
    s.onMessage((m) => { d.in(m); if (d.dead || d.deaf) return; if (d.held && /^43\d/.test(m)) d.held.push(m); else { ws.send(m); if (/^43\d/.test(m)) d.acks += 1; } }); d.last = ws; d.n += 1; });
  d.release = () => { const all = d.held; d.held = null; all.forEach((m) => d.last.send(m)); };
  await signInAs(page, u); await page.goto('/assessments/evaluation'); await page.getByTestId('start-test').click(); await expect(page.getByTestId('eval-runner')).toBeVisible();
  d.go = (i) => page.locator(`[data-q-dot="${i}"]`).click(); d.unsure = async () => { await page.getByTestId('unsure-toggle').click(); await d.rest(1300); };
  d.answer = async (o) => { await answer(page, o); await d.rest(1500); }; d.back = async () => { const k = d.n; d.dead = false; d.deaf = false; await d.last.close(); await expect.poll(() => d.n).toBeGreaterThan(k); await d.rest(3000); };
  d.state = (i) => page.locator(`[data-q-dot="${i}"]`).getAttribute('data-state'); return d; };
const idOf = async (u) => (await db().query("SELECT id FROM assessment_attempts WHERE user_id = ? AND status = 'in_progress'", [u.id]))[0][0].id;
const cases = {
  'GPT: unsure taken back, saved, then a newer answer': async (A) => { await A.unsure(); await A.unsure(); },
  'old unfinished answer, then a newer real one': async (A) => { await A.answer({ fragment: true }); },
  'old real answer, then a newer real one': async (A) => { await A.answer(); },
  'old real answer, then a newer "I do not know"': async (A) => { await A.answer(); },
};
for (const [name, first] of Object.entries(cases)) test(`stale: ${name}`, { tag: /^GPT/.test(name) ? '@phone' : [] }, async ({ browser }) => {
  const u = await student({ cleared: false }); const A = await open(browser, u); const id = await idOf(u); const t = await admin();
  let q = 0; for (; q < 11; q += 1) { await A.go(q); if ((await A.page.getByTestId('eval-runner').getAttribute('data-topic')) === '45') break; } // robot steps
  await first(A); const was = await row(id, q); A.dead = true;
  const B = await open(browser, u); await B.go(q); if (/I do not know/.test(name)) await B.unsure(); else await B.answer({ right: false, other: true }).catch(async () => B.answer());
  if (/old real answer, then a newer real/.test(name)) { const [[r]] = await db().query('SELECT question_id, response FROM test_live_answers WHERE attempt_id = ? AND question_index = ?', [id, q]); const v = fromJson(r.response); if (JSON.stringify(v) === was) { const btn = B.page.getByRole('button', { name: /Suck|Clean|Move|Forward|Right|Turn/i }).first(); await btn.click(); await B.rest(1500); } }
  const now = await row(id, q); expect(now).not.toBe(was);
  await A.back(); const after = await row(id, q);
  await ok('POST', `/admin/live-tests/${id}/end`, { token: t.token }); await A.ctx.close(); await B.ctx.close(); expect(after).toBe(now);
});
test('stale: the timer hands in from the old page', { tag: '@phone' }, async ({ browser }) => {
  const u = await student({ cleared: false }); const at = await ok('POST', '/assessments/evaluation/start', { token: u.token });
  const A = await open(browser, u); const B = await open(browser, u); // A stays open and online, B does the work
  for (const i of [0, 1]) { await B.go(i); await B.answer(); }
  // Five more in B's name over a connection of its own: clicking through them took three minutes in WebKit on GitHub.
  const [[{ page }]] = await db().query('SELECT active_page page FROM assessment_attempts WHERE id = ?', [at.attempt_id]); const line = await connect(u.token); const right = await allRight(at.questions);
  for (let i = 2; i < 7; i += 1) expect((await ask(line, 'test:answer', { attemptId: at.attempt_id, page, questionId: right[i].question_id, index: i, response: right[i].response })).ok).toBe(true);
  line.close();
  const saved = (await db().query("SELECT COUNT(*) n FROM test_live_answers WHERE attempt_id = ? AND response <> 'null'", [at.attempt_id]))[0][0].n; await B.ctx.close(); // the phone is put away
  expect(Number(saved)).toBe(7); await db().query('UPDATE assessment_attempts SET started_at = TIMESTAMPADD(SECOND, -time_limit_seconds - 2, NOW()) WHERE id = ?', [at.attempt_id]); await timeIsUp(A); // only now: seven answers take longer than any fixed time in a slow browser
  await expect.poll(async () => (await db().query('SELECT status FROM assessment_attempts WHERE id = ?', [at.attempt_id]))[0][0].status, { timeout: 90000 }).not.toBe('in_progress');
  const [[r]] = await db().query('SELECT status, ended_reason, score_pct, (SELECT COUNT(*) FROM assessment_answers x WHERE x.attempt_id = a.id AND x.response IS NOT NULL) n FROM assessment_attempts a WHERE id = ?', [at.attempt_id]);
  await A.ctx.close(); expect(Number(r.n)).toBe(Number(saved));
});

test('stale: the old page is loaded again', { tag: '@phone' }, async ({ browser }) => {
  const u = await student({ cleared: false }); const A = await open(browser, u); const id = await idOf(u);
  await A.go(5); await A.answer({ fragment: true }); await A.go(6); await A.unsure(); await A.unsure(); await A.go(7); await A.unsure(); await A.go(0); await A.rest(800); A.dead = true;
  const B = await open(browser, u); for (const i of [5, 6, 7]) { await B.go(i); await B.answer(); } const now = [await row(id, 5), await row(id, 6), await row(id, 7)];
  A.dead = false; await A.page.reload(); await A.page.getByTestId('start-test').click(); await expect(A.page.getByTestId('eval-runner')).toBeVisible(); await A.rest(3000);
  const after = [await row(id, 5), await row(id, 6), await row(id, 7)]; const shown = [await A.state(5), await A.state(6), await A.state(7)];
  expect(after).toEqual(now); expect(shown).toEqual(['counted', 'counted', 'counted']); await A.ctx.close(); await B.ctx.close();
});
test('stale: an answer that was cleared here, the page loaded twice, and answered on the other device in between', async ({ browser }) => {
  const u = await student({ cleared: false }); const A = await open(browser, u); const id = await idOf(u);
  const again = async () => { await A.page.reload(); await A.page.getByTestId('start-test').click(); await expect(A.page.getByTestId('eval-runner')).toBeVisible(); await A.rest(2500); };
  await A.go(5); await A.answer(); await A.page.getByRole('button', { name: /Reset|Clear/i }).first().click(); await A.rest(1500); expect(await row(id, 5)).toBe('blank');
  await again(); const B = await open(browser, u); await B.go(5); await B.answer(); const now = await row(id, 5); expect(now).toContain('Forward');
  await again(); expect(await row(id, 5)).toBe(now); expect(await A.state(5)).toBe('counted'); await A.ctx.close(); await B.ctx.close();
});
test('stale: one device alone may still clear, change and take back', async ({ browser }) => {
  const u = await student({ cleared: false }); const A = await open(browser, u); const id = await idOf(u);
  await A.go(5); await A.answer(); expect(await row(id, 5)).toContain('Forward');
  await A.page.getByRole('button', { name: /Reset|Clear/i }).first().click(); await A.rest(1500); expect(await row(id, 5)).toBe('blank');
  await A.answer(); expect(await row(id, 5)).toContain('Forward'); A.dead = true; await A.page.getByRole('button', { name: /Reset|Clear/i }).first().click(); await A.rest(1200); expect(await row(id, 5)).toContain('Forward');
  await A.back(); expect(await row(id, 5)).toBe('blank'); await A.back(); await A.back(); expect(await row(id, 5)).toBe('blank'); await A.ctx.close();
});
for (const how of ['timer', 'comes back']) test(`stale: class test, ${how}`, { tag: how === 'comes back' ? '@phone' : [] }, async ({ browser }) => {
  const t = await admin(); const u = await student(); const ct = await classTest(t, { subject_id: 411, topic_ids: [45], task_count: 3 });
  const page = async () => { const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } }); const p = await ctx.newPage(); const d = { p, ctx, dead: false, n: 0 };
    await p.routeWebSocket(/\/socket\.io\//, (ws) => { const s = ws.connectToServer(); watchMessages(d, p); ws.onMessage((m) => { if (!d.dead) { d.out(m); s.send(m); } }); s.onMessage((m) => { d.in(m); if (!d.dead) ws.send(m); }); d.last = ws; d.n += 1; });
    await signInAs(p, u); await p.goto(`/class-tests/${ct.id}`); await p.getByTestId('class-test-join').click(); await expect(p.getByTestId('test-header')).toBeVisible({ timeout: 20000 }); return d; };
  const A = await page(); const [[at]] = await db().query('SELECT id, time_limit_seconds l FROM assessment_attempts WHERE user_id = ? AND class_test_id = ?', [u.id, ct.id]);
  const work = async (d) => { const f = d.p.getByRole('button', { name: /^Forward/ }).first(); await f.click(); await f.click(); await d.rest(1500); };
  if (how === 'comes back') { await work(A); await A.p.getByRole('button', { name: /Reset|Clear/i }).first().click(); await A.rest(1500); A.dead = true; }
  else { await db().query('UPDATE assessment_attempts SET started_at = TIMESTAMPADD(SECOND, 45 - time_limit_seconds, NOW()) WHERE id = ?', [at.id]); await A.p.reload(); await A.p.getByTestId('class-test-join').click(); await expect(A.p.getByTestId('test-header')).toBeVisible(); }
  const B = await page(); await work(B); const now = await row(at.id, 0); expect(now).toContain('Forward');
  if (how === 'comes back') { const k = A.n; A.dead = false; await A.last.close(); await expect.poll(() => A.n).toBeGreaterThan(k); await A.rest(3000); const after = await row(at.id, 0); expect(after).toBe(now); }
  else { await B.ctx.close(); await expect.poll(async () => (await db().query('SELECT status FROM assessment_attempts WHERE id = ?', [at.id]))[0][0].status, { timeout: 90000 }).toBe('completed'); const [[r]] = await db().query('SELECT COUNT(*) n FROM assessment_answers WHERE attempt_id = ? AND response IS NOT NULL', [at.id]); expect(Number(r.n)).toBe(1); }
  await A.ctx.close(); if (how === 'comes back') await B.ctx.close();
});

// ---------- added to the patch ----------
/** Robot steps (and Reset) pressed within the 700 ms the page waits before it sends an answer, however slow the test browser's own clicks are. */
const atOnce = (d, ...presses) => d.page.evaluate(async (list) => {
  for (const what of list) {
    (what === 'reset' ? [...document.querySelectorAll('button')].find((b) => /Reset|Clear/i.test(b.textContent)) : document.querySelector('[data-action]:enabled')).click();
    await new Promise((r) => setTimeout(r, 60));
  }
}, presses);
test('stale: one device: a change the server saved but never confirmed, taken back without a connection, is taken back on the server too', { tag: '@phone' }, async ({ browser }) => {
  const u = await student({ cleared: false }); const A = await open(browser, u); const id = await idOf(u);
  await A.go(5); await A.answer(); const X = await row(id, 5); expect(X).toContain('Forward');
  A.deaf = true; await A.unsure(); await expect.poll(() => row(id, 5)).toBe('unsure'); // saved, but the page does not hear it
  A.dead = true; await A.unsure(); expect(await A.state(5)).toBe('counted'); // back to X on the page; this one is lost
  await A.back(); expect(await row(id, 5)).toBe(X); expect(await A.state(5)).toBe('counted'); await A.ctx.close();
});
test('stale: an answer entered and emptied at once on a new test is nothing: after a reload the other device\'s answer stays', async ({ browser }) => {
  const u = await student({ cleared: false }); const A = await open(browser, u); const id = await idOf(u);
  // Only once the page has joined: it then sends what is on the screen, and a step saved between the two presses is emptied, not nothing.
  await A.go(5); await expect.poll(() => A.acks).toBeGreaterThan(0); await A.rest(500); await atOnce(A, 'step', 'reset'); await A.rest(1300);
  expect(await row(id, 5)).toBe('no row');
  const B = await open(browser, u); await B.go(5); await B.answer(); const now = await row(id, 5); expect(now).toContain('Forward');
  await A.page.reload(); await A.page.getByTestId('start-test').click(); await expect(A.page.getByTestId('eval-runner')).toBeVisible(); await A.rest(2500);
  expect(await row(id, 5)).toBe(now); expect(await A.state(5)).toBe('counted'); await A.ctx.close(); await B.ctx.close();
});
test('stale: a confirmation that arrives late, for an older message, does not count', async ({ browser }) => {
  const u = await student({ cleared: false }); const A = await open(browser, u); const id = await idOf(u);
  // Only once the page has joined: the confirmation of that is not one of an answer.
  await A.go(5); await expect.poll(async () => (await db().query("SELECT COUNT(*) n FROM test_events WHERE attempt_id = ? AND type = 'connected'", [id]))[0][0].n).toBeGreaterThan(0); await A.rest(500);
  A.held = []; await atOnce(A, 'step', 'step'); await A.rest(1500); const first = await row(id, 5); expect(first).toContain('Forward'); expect(A.held.length).toBe(1);
  const older = A.held; A.held = null; await A.answer(); expect(await row(id, 5)).not.toBe(first); // the newer one, confirmed at once
  A.held = older; A.release(); await A.rest(300); A.dead = true;
  const B = await open(browser, u); await B.go(5); await B.answer(); const now = await row(id, 5);
  await A.back(); expect(await row(id, 5)).toBe(now); await A.ctx.close(); await B.ctx.close();
});

const result = async (id) => (await db().query('SELECT status, correct_count, score_pct, (SELECT COUNT(*) FROM assessment_answers x WHERE x.attempt_id = a.id AND x.response IS NOT NULL) n FROM assessment_attempts a WHERE id = ?', [id]))[0][0];
/** The other device: the first `n` right answers, all saved. */
const otherDevice = async (u, id, n) => {
  const at = await ok('POST', '/assessments/evaluation/start', { token: u.token }); const sock = await connect(u.token);
  for (const [i, a] of (await allRight(at.questions)).slice(0, n).entries()) expect((await ask(sock, 'test:answer', { attemptId: id, questionId: a.question_id, index: i, response: a.response, replaces: ['none'] })).ok).toBe(true);
  sock.close();
};
const timeIsUp = (d) => d.page.clock.setSystemTime(Date.now() + 31 * 60 * 1000);
for (const end of ['End test', 'timer']) test(`stale: GPT's case with numbers, the old page comes back three times, then ${end}: 7 right, 63.64%, accepted`, async ({ browser }) => {
  const u = await student({ cleared: false }); const A = await open(browser, u); const id = await idOf(u); const t = await admin();
  await A.go(0); await A.unsure(); await A.unsure(); expect(await row(id, 0)).toBe('blank'); A.dead = true;
  await otherDevice(u, id, 7); const live = async () => Promise.all([0, 1, 2, 3, 4, 5, 6, 7].map((i) => row(id, i))); const now = await live();
  for (let k = 1; k <= 3; k += 1) { await A.back(); expect(await live(), `back ${k} times`).toEqual(now); }
  if (end === 'timer') await timeIsUp(A); else await ok('POST', `/admin/live-tests/${id}/end`, { token: t.token });
  await expect.poll(async () => (await result(id)).status).toBe('completed');
  const r = await result(id); expect([r.correct_count, Number(r.score_pct), Number(r.n)]).toEqual([7, 63.64, 7]);
  await expect(A.page.locator('main')).toContainText('63.6%');
  const st = await ok('GET', '/assessments/evaluation/status', { token: u.token }); expect([st.required, st.reason]).toEqual([false, 'done']);
  const [xp] = await db().query('SELECT total_xp FROM user_rewards WHERE user_id = ?', [u.id]); expect(xp.length).toBe(1); expect(Number(xp[0].total_xp)).toBeGreaterThan(0);
  await A.ctx.close();
});
test('stale: the timer\'s hand-in fails (503): the button hands in the same, with the other device\'s answers', async ({ browser }) => {
  const u = await student({ cleared: false }); const A = await open(browser, u); const id = await idOf(u); const sent = [];
  await A.page.route('**/api/assessments/*/submit', (r) => { sent.push(r.request().postDataJSON()); return sent.length === 1 ? r.fulfill({ status: 503, contentType: 'application/json', body: '{"success":false,"message":"Please try again.","code":"SQL_GRADING_UNAVAILABLE"}' }) : r.continue(); });
  await otherDevice(u, id, 7); await timeIsUp(A);
  await expect(A.page.getByRole('alert')).toContainText('Please try again.'); expect((await result(id)).status).toBe('in_progress');
  await A.go(10); await A.page.getByTestId('submit-test').click(); await A.page.getByTestId('submit-anyway').click();
  await expect.poll(async () => (await result(id)).status).toBe('completed');
  expect([(await result(id)).correct_count, Number((await result(id)).score_pct)]).toEqual([7, 63.64]);
  expect(sent.map((b) => [b.answers.length, b.use_saved.length])).toEqual([[0, 11], [0, 11]]); await A.ctx.close();
});
test('stale: the student\'s own hand-in names no saved answers: what the page shows counts', async ({ browser }) => {
  const u = await student({ cleared: false }); const A = await open(browser, u); let body = null;
  A.page.on('request', (r) => { if (/\/submit$/.test(r.url())) body = r.postDataJSON(); });
  await A.go(5); await A.answer(); await A.page.getByTestId('finish-now').click(); await A.page.getByTestId('submit-anyway').click();
  await expect(A.page.getByTestId('eval-not-accepted')).toBeVisible(); expect(Object.keys(body)).toEqual(['answers', 'page', 'no']); await A.ctx.close();
});

const BASICS = ["Let's start from the basics.", 'Start learning']; const OPEN = ['Your lessons are open.', 'Continue learning'];
/** Seven times "I don't know this yet", handed in; `before` runs just before the hand-in. */
const honestRetake = async (browser, u, before = async () => {}) => {
  const A = await open(browser, u); for (let i = 0; i < 7; i += 1) { await A.go(i); await A.page.getByTestId('unsure-toggle').click(); }
  await before(A.page); await A.page.getByTestId('finish-now').click(); await A.page.getByTestId('submit-anyway').click(); return A;
};
const says = async (A, gate, [title, button]) => {
  await expect(A.page.getByTestId('eval-not-accepted')).toHaveAttribute('data-gate', gate); await expect(A.page.getByTestId('eval-rejected-title')).toHaveText(title);
  if (button) await expect(A.page.getByTestId('start-learning')).toHaveText(button); else await expect(A.page.getByTestId('start-learning')).toHaveCount(0);
  if (title !== BASICS[0]) await expect(A.page.getByTestId('eval-not-accepted')).not.toContainText(/from the basics|begin learning now/i);
};
const handInAll = async (u, make) => { const at = await ok('POST', '/assessments/evaluation/start', { token: u.token }); return ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: await make(at.questions) } }); };
const gateReply = (body, status = 200) => (page) => page.route('**/assessments/evaluation/status', (r) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }));
test('1C-02: after a retake of "I don\'t know", only a beginner is told to start from the basics; everybody else with open lessons continues', async ({ browser }) => {
  const done = await student({ cleared: false }); await handInAll(done, (q) => answersFor(q));
  const beginner = await student({ cleared: false }); await handInAll(beginner, (q) => q.map((x) => ({ question_id: x.question_id, response: null, self_report: 'unsure' })));
  for (const [gate, u, want, before] of [['done', done, OPEN], ['beginner', beginner, BASICS], ['required', await student({ cleared: false }), ['Your answers are saved.', null]], ['exempt', await student(), OPEN, gateReply({ success: true, data: { required: false, reason: 'exempt' } })],
    ['no_content', await student(), OPEN, gateReply({ success: true, data: { required: false, reason: 'no_content', notice: 'No questions yet.' } })]]) {
    const A = await honestRetake(browser, u, before); await says(A, gate, want); await A.ctx.close();
  }
});
test('1C-02: when the gate cannot be asked, nothing is claimed; asked again, a student with open lessons continues', async ({ browser }) => {
  const A = await honestRetake(browser, await student(), gateReply({ success: false, message: 'down' }, 500));
  await says(A, 'unknown', ['Your answers are saved.', null]); await expect(A.page.getByTestId('gate-unknown')).toBeVisible();
  await A.page.unroute('**/assessments/evaluation/status'); await A.page.getByTestId('gate-check-again').click();
  await says(A, /done|exempt/, OPEN); await A.ctx.close();
});

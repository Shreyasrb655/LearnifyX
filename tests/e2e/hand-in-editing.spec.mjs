// 1C-08 and 1C-09 in the browser: while the student's own hand-in is on its way nothing in the test can be changed, after a
// hand-in that failed everything can be changed again, and the server then holds what the page shows (the order of the
// messages itself: tests/db/hand-in-order.test.mjs).
import { test, expect } from '@playwright/test';
import { closeDb, db, fromJson, student } from '../lib/users.mjs';
import { signInAs } from './lib.mjs';
import { classTest, closeSockets } from '../lib/live.mjs';
import { admin } from '../lib/users.mjs';
import { answer } from './steps.mjs';
test.afterAll(async () => { closeSockets(); await closeDb(); }); test.setTimeout(120000);

const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };
const rowsOf = async (u) => (await db().query('SELECT l.question_id, l.question_index AS i, l.response, l.self_report FROM test_live_answers l JOIN assessment_attempts a ON a.id = l.attempt_id WHERE a.user_id = ? ORDER BY 1', [u.id]))[0];
const saved = async (u, i) => { const r = (await rowsOf(u)).find((x) => x.i === i); return r ? r.self_report ?? fromJson(r.response) : null; };
/** The hand-in stops here until fail(body) refuses it, or it is let through. numbers: `no` of each hand-in. */
async function stopHandIns(page) {
  const d = { numbers: [], waiting: null, through: false, arrived: gate() };
  await page.route(/\/assessments\/\d+\/submit$/, async (r) => { d.sent = r.request().postDataJSON(); d.numbers.push(d.sent.no); if (d.through) return r.continue(); const g = gate(); d.waiting = g; d.arrived.open(); const kept = await g.p; await kept?.(); return r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ success: false, code: 'SQL_GRADING_UNAVAILABLE', message: "We couldn't finish checking your answer. Your answers are saved. Please try again." }) }); });
  d.fail = (kept) => { d.arrived = gate(); d.waiting.open(kept); }; return d;
}
const card = (page) => page.getByTestId('question-card');
/** Nothing in the question can be reached: with the mouse, the keyboard or a script that clicks. */
async function nothingChanges(page) {
  await expect(card(page)).toHaveAttribute('inert', ''); const before = await card(page).innerHTML();
  for (const what of ['button', 'input', 'textarea', '[role=slider]', '[data-action]', 'tr[role=checkbox]']) { const all = card(page).locator(what); for (let i = 0; i < Math.min(3, await all.count()); i += 1) { const box = await all.nth(i).boundingBox(); if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await all.nth(i).evaluate((e) => e.focus()); await page.keyboard.press('ArrowRight'); await page.keyboard.type('x'); } }
  expect(await card(page).evaluate((e) => e.contains(document.activeElement))).toBe(false); expect(await card(page).innerHTML()).toBe(before);
}

for (const width of [390, 1366]) test(`evaluation, ${width} px: nothing can be changed while it is handed in; after "Please try again" it can, it is saved, and it is handed in once`, async ({ browser }) => {
  const u = await student({ cleared: false }); const ctx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 768 }); const page = await ctx.newPage(); const d = await stopHandIns(page); await signInAs(page, u);
  await page.goto('/assessments/evaluation'); await page.getByTestId('start-test').click(); await expect(page.getByTestId('eval-runner')).toBeVisible(); const go = (i) => page.locator(`[data-q-dot="${i}"]`).click();
  for (let i = 0; i < 10; i += 1) { await go(i); await answer(page); } await go(10); const last = 10; await answer(page); await page.getByTestId('submit-test').click(); await d.arrived.p;
  const was = await page.getByTestId('eval-counts').innerText(); await nothingChanges(page); await expect(page.getByTestId('unsure-toggle')).toBeDisabled();
  await page.getByTestId('unsure-toggle').evaluate((e) => e.click()); await go(3); await nothingChanges(page); await go(last); expect(await page.getByTestId('eval-counts').innerText()).toBe(was);
  d.fail(); await expect(page.getByRole('alert')).toContainText('Your answers are saved'); await expect(card(page)).not.toHaveAttribute('inert'); await expect.poll(async () => (await rowsOf(u)).length).toBe(11);
  await page.getByTestId('unsure-toggle').click(); await expect.poll(() => saved(u, last)).toBe('unsure'); await page.getByTestId('unsure-toggle').click(); await expect.poll(() => saved(u, last)).not.toBe('unsure');
  d.through = true; await page.getByTestId('submit-test').click(); await expect(page.getByTestId('eval-runner')).toHaveCount(0, { timeout: 40000 }); expect(d.numbers).toHaveLength(2); expect(d.numbers[1]).toBeGreaterThan(d.numbers[0]); expect(d.numbers[0]).toBeGreaterThan(0);
  const [rows] = await db().query('SELECT status FROM assessment_attempts WHERE user_id = ?', [u.id]); expect(rows).toEqual([{ status: 'completed' }]); await ctx.close();
});

test('class test: changed, handed in and kept by the server, then changed back: the server has what the page shows', async ({ browser }) => {
  const t = await admin(); const u = await student(); const ct = await classTest(t, { topic_ids: [42], task_count: 3 }); const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } }); const page = await ctx.newPage(); const d = await stopHandIns(page); await signInAs(page, u);
  await page.goto(`/class-tests/${ct.id}`); await page.getByTestId('class-test-join').click(); await expect(page.getByTestId('test-header')).toBeVisible(); await page.getByRole('button', { name: 'Question 3', exact: true }).click(); const sql = page.getByTestId('sql-input'); const now = async () => (await saved(u, 2))?.sql;
  await sql.fill('SELECT 1'); await expect.poll(now).toBe('SELECT 1'); await page.waitForTimeout(300);
  await sql.fill('SELECT 2'); await page.getByRole('button', { name: 'Submit test' }).click(); await page.getByRole('button', { name: 'Submit anyway' }).click(); await d.arrived.p; await nothingChanges(page);
  // The server keeps the hand-in (as in a real 503), and the student goes back to the first query at once.
  d.fail(() => db().query("UPDATE test_live_answers l JOIN assessment_attempts a ON a.id = l.attempt_id SET l.response = ? WHERE a.user_id = ? AND l.question_index = 2", [JSON.stringify({ task: 'sql_query', sql: 'SELECT 2' }), u.id]));
  await expect(card(page)).not.toHaveAttribute('inert'); await sql.fill('SELECT 1'); await page.waitForTimeout(1500); await expect.poll(now).toBe('SELECT 1'); await expect(sql).toHaveValue('SELECT 1'); await ctx.close();
});

/** The live connection of this page: cut() ends it and refuses every new one until back(). */
async function connection(page) {
  const d = { dead: false, n: 0, said: [] }; await page.routeWebSocket(/\/socket\.io\//, (ws) => { if (d.dead) { ws.close(); return; } const s = ws.connectToServer(); ws.onMessage((m) => { d.said.push(...(String(m).match(/test:(answer|join)/g) ?? [])); s.send(m); }); s.onMessage((m) => ws.send(m)); d.last = ws; d.n += 1; });
  d.cut = async () => { d.dead = true; await d.last.close(); }; d.back = async () => { const k = d.n; d.dead = false; await expect.poll(() => d.n, { timeout: 30000 }).toBeGreaterThan(k); }; return d;
}
const keeps = (u, i, sql) => () => db().query('UPDATE test_live_answers l JOIN assessment_attempts a ON a.id = l.attempt_id SET l.response = ? WHERE a.user_id = ? AND l.question_index = ?', [JSON.stringify({ task: 'sql_query', sql }), u.id, i]);

/** Changes an answer that was given with answer(), in one step. */
async function another(page) {
  const all = ['tr[role=checkbox]', '[data-region]', '[data-action]:enabled', '[data-node]:enabled'];
  if (await page.getByTestId('sql-input').count()) return page.getByTestId('sql-input').fill('SELECT 2');
  if (await page.getByTestId('norm-new-table').count()) return page.getByTestId('norm-new-table').click();
  if (await page.getByRole('slider').count()) return page.getByRole('slider').first().press('ArrowRight');
  for (const what of all) if (await page.locator(what).count() > 1) return page.locator(what).nth(1).click();
  if (await page.getByRole('button', { name: 'One more' }).count()) return page.getByRole('button', { name: 'One more' }).click();
  return page.locator('[data-eval-option]').nth(1).click();
}

test('class test, the connection is lost at the hand-in that is kept: changed back before it is there again, the server gets what the page shows', async ({ browser }) => {
  const t = await admin(); const u = await student(); const ct = await classTest(t, { topic_ids: [42], task_count: 3 }); const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } }); const page = await ctx.newPage(); const d = await stopHandIns(page); const c = await connection(page); await signInAs(page, u);
  await page.goto(`/class-tests/${ct.id}`); await page.getByTestId('class-test-join').click(); await expect(page.getByTestId('test-header')).toBeVisible(); await page.getByRole('button', { name: 'Question 3', exact: true }).click(); const sql = page.getByTestId('sql-input'); const now = async () => (await saved(u, 2))?.sql;
  await sql.fill('SELECT 1'); await expect.poll(now).toBe('SELECT 1'); await page.waitForTimeout(300); await c.cut();
  await sql.fill('SELECT 2'); await page.getByRole('button', { name: 'Submit test' }).click(); await page.getByRole('button', { name: 'Submit anyway' }).click(); await d.arrived.p; d.fail(keeps(u, 2, 'SELECT 2'));
  await expect(card(page)).not.toHaveAttribute('inert'); await sql.fill('SELECT 1'); await page.waitForTimeout(1500); expect(await now()).toBe('SELECT 2');
  await c.back(); await expect.poll(now, { timeout: 20000 }).toBe('SELECT 1'); await expect(sql).toHaveValue('SELECT 1'); await ctx.close();
});

test('evaluation, the connection is lost at the hand-in that is kept: "I don\'t know this yet" after it takes the place of what was handed in', async ({ browser }) => {
  const u = await student({ cleared: false }); const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } }); const page = await ctx.newPage(); const d = await stopHandIns(page); const c = await connection(page); await signInAs(page, u);
  await page.goto('/assessments/evaluation'); await page.getByTestId('start-test').click(); await expect(page.getByTestId('eval-runner')).toBeVisible(); const go = (i) => page.locator(`[data-q-dot="${i}"]`).click(); const last = 10;
  for (let i = 0; i <= last; i += 1) { await go(i); if (i < last) await answer(page); } await answer(page); await expect.poll(async () => (await rowsOf(u)).length).toBe(11); await page.waitForTimeout(1000); const first = await saved(u, last);
  // Changed and handed in at once, so only the hand-in has it. The server keeps that one (as in a real 503).
  await c.cut(); await another(page); await page.getByTestId('submit-test').click(); await d.arrived.p; const [{ id }] = (await rowsOf(u)).filter((r) => r.i === last).map((r) => ({ id: r.question_id })); const kept = d.sent.answers.find((a) => a.question_id === id).response; expect(kept).not.toEqual(first);
  d.fail(() => db().query('UPDATE test_live_answers l JOIN assessment_attempts a ON a.id = l.attempt_id SET l.response = ? WHERE a.user_id = ? AND l.question_index = ?', [JSON.stringify(kept), u.id, last]));
  await expect(card(page)).not.toHaveAttribute('inert'); await page.getByTestId('unsure-toggle').click(); await page.waitForTimeout(1500); expect(await saved(u, last)).toEqual(kept);
  await c.back(); await expect.poll(() => saved(u, last), { timeout: 20000 }).toBe('unsure'); await ctx.close();
});

test('1C-12: evaluation, a question never answered before: marked "I don\'t know this yet", handed in and kept without a live connection, and taken back at once: the server has it cleared', async ({ browser }) => {
  const u = await student({ cleared: false }); const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } }); const page = await ctx.newPage(); const d = await stopHandIns(page); const c = await connection(page); await signInAs(page, u);
  await page.goto('/assessments/evaluation'); await page.getByTestId('start-test').click(); await expect(page.getByTestId('eval-runner')).toBeVisible(); const last = 10;
  for (let i = 0; i <= last; i += 1) { await page.locator(`[data-q-dot="${i}"]`).click(); if (i < last) await answer(page); } await expect.poll(async () => (await rowsOf(u)).length, { timeout: 15000 }).toBe(10); await page.waitForTimeout(500);
  await c.cut(); const toggle = page.getByTestId('unsure-toggle'); await toggle.evaluate((b) => { window.at = performance.now(); b.click(); }); for (const id of ['submit-test', 'submit-anyway']) await page.getByTestId(id).evaluate((b) => b.click()); await d.arrived.p;
  const id = d.sent.answers.find((a) => a.self_report === 'unsure').question_id;
  d.fail(() => db().query("INSERT INTO test_live_answers (attempt_id, question_id, question_index, response, is_correct, partial_score, self_report, page) SELECT id, ?, ?, 'null', 0, 0, 'unsure', active_page FROM assessment_attempts WHERE user_id = ?", [id, last, u.id]));
  await expect(card(page)).not.toHaveAttribute('inert'); const after = await toggle.evaluate(async (b) => { while (performance.now() - window.at < 430) await new Promise(requestAnimationFrame); b.click(); return performance.now() - window.at; }); expect(after).toBeLessThan(690); await page.waitForTimeout(1500); expect(await saved(u, last)).toBe('unsure');
  await c.back(); await expect.poll(() => saved(u, last), { timeout: 20000 }).toBe(null); await ctx.close();
});

test('1C-10: nothing from before a lost connection is sent when it is back: the page says first that it is there, and then what it shows', async ({ browser }) => {
  const t = await admin(); const u = await student(); const ct = await classTest(t, { topic_ids: [42], task_count: 3 }); const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } }); const page = await ctx.newPage(); const c = await connection(page); await signInAs(page, u);
  await page.goto(`/class-tests/${ct.id}`); await page.getByTestId('class-test-join').click(); await expect(page.getByTestId('test-header')).toBeVisible(); await page.getByRole('button', { name: 'Question 3', exact: true }).click(); const sql = page.getByTestId('sql-input'); const now = async () => (await saved(u, 2))?.sql;
  await sql.fill('SELECT 1'); await expect.poll(now).toBe('SELECT 1'); await c.cut(); await expect(sql).toBeVisible(); await sql.fill('SELECT 2'); await page.waitForTimeout(1200); await sql.fill('SELECT 3'); await page.waitForTimeout(1200); c.said.length = 0;
  await c.back(); await expect.poll(now, { timeout: 20000 }).toBe('SELECT 3'); expect(c.said).toEqual(['test:join', 'test:answer']); await ctx.close();
});

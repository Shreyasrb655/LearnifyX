// A test that is opened again somewhere else (a dead phone, emptied browser storage): the answers the server holds
// are there before the timer can hand in, and none of them is lost. On the same device its own draft stays in charge.
import { test, expect } from '@playwright/test';
import { ok } from '../lib/client.mjs';
import { ask, classTest, closeSockets, connect } from '../lib/live.mjs';
import { admin, allRight, closeDb, db, fromJson, student } from '../lib/users.mjs';
import { answer } from './steps.mjs';
import { signInAs } from './lib.mjs';

test.afterAll(async () => { closeSockets(); await closeDb(); });

const held = async (id) => (await db().query("SELECT question_id, response FROM test_live_answers WHERE attempt_id = ? AND response IS NOT NULL AND response NOT IN ('null')", [id]))[0];
const outcome = async (id) => {
  const [[a]] = await db().query('SELECT status, score_pct FROM assessment_attempts WHERE id = ?', [id]);
  const [rows] = await db().query('SELECT response FROM assessment_answers WHERE attempt_id = ?', [id]);
  return { status: a.status, score: Number(a.score_pct), answered: rows.filter((r) => fromJson(r.response) != null).length };
};
const freshPage = async (browser, u) => {
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  await signInAs(page, u);
  return page;
};

test('evaluation: 7 answers given on one device, handed in on another with empty storage: all 7 count', async ({ browser }) => {
  test.setTimeout(180000);
  const u = await student({ cleared: false });
  const first = await freshPage(browser, u);
  await first.goto('/assessments/evaluation');
  await first.getByTestId('start-test').click();
  for (let i = 0; i < 7; i += 1) { await first.locator(`[data-q-dot="${i}"]`).click(); await answer(first); await expect(first.locator(`[data-q-dot="${i}"]`)).toHaveAttribute('data-state', 'counted'); }
  const [[{ id }]] = await db().query('SELECT id FROM assessment_attempts WHERE user_id = ?', [u.id]);
  await expect.poll(async () => (await held(id)).length).toBe(7);
  await first.context().close();

  const second = await freshPage(browser, u);
  await second.goto('/assessments/evaluation');
  await second.getByTestId('start-test').click();
  await expect(second.locator('[data-state="counted"]')).toHaveCount(7);
  await second.locator('[data-q-dot="10"]').click();
  await second.getByRole('button', { name: /^Submit test|Finish and submit now/ }).first().click();
  await second.getByRole('button', { name: /Submit anyway/ }).click();
  await expect.poll(async () => (await outcome(id)).status).toBe('completed');
  expect((await outcome(id)).answered).toBe(7);
  await second.context().close();
});

// The time runs out before the second device opens the test: its page hands in at once.
for (const kind of ['evaluation', 'visual topic test']) {
  test(`${kind}: opened on another device with the time already up, the saved answers are handed in`, async ({ browser }) => {
    const u = await student({ cleared: kind !== 'evaluation' });
    const at = await ok('POST', ...(kind === 'evaluation' ? ['/assessments/evaluation/start', { token: u.token }] : ['/assessments/topic/42/start', { token: u.token, body: { pool: 'visual' } }]));
    const right = await allRight(at.questions);
    const some = right.slice(0, kind === 'evaluation' ? 7 : 2);
    const sock = await connect(u.token);
    for (const [i, a] of some.entries()) expect((await ask(sock, 'test:answer', { attemptId: at.attempt_id, questionId: a.question_id, index: i, response: a.response })).ok).toBe(true);
    sock.close();
    await db().query('UPDATE assessment_attempts SET started_at = started_at - INTERVAL time_limit_seconds + 5 SECOND WHERE id = ?', [at.attempt_id]);

    const page = await freshPage(browser, u);
    await page.goto(kind === 'evaluation' ? '/assessments/evaluation' : '/assessments/topic/42');
    await page.getByTestId('start-test').click();
    await expect.poll(async () => (await outcome(at.attempt_id)).status).toBe('completed');
    expect(await outcome(at.attempt_id)).toEqual({ status: 'completed', answered: some.length, score: Math.round((some.length / right.length) * 10000) / 100 });
    await expect(page.locator('main')).toContainText("Time's up.");
    await page.context().close();
  });
}

test('class test: the other device shows the saved answers and hands them in', async ({ browser }) => {
  const u = await student(); const ct = await classTest(await admin());
  const at = await ok('POST', `/class-tests/${ct.id}/join`, { token: u.token });
  const right = await allRight(at.questions);
  const sock = await connect(u.token);
  for (const [i, a] of right.slice(0, 3).entries()) expect((await ask(sock, 'test:answer', { attemptId: at.attempt_id, questionId: a.question_id, index: i, response: a.response })).ok).toBe(true);
  sock.close();
  const page = await freshPage(browser, u);
  await page.goto(`/class-tests/${ct.id}`);
  await page.getByRole('button', { name: /Join|Resume|Continue/ }).first().click();
  await expect(page.getByTestId('test-header')).toContainText('3 of 4 answered');
  await page.getByRole('button', { name: 'Question 4' }).click();
  await page.getByRole('button', { name: /^Submit test/ }).click();
  await page.getByRole('button', { name: /Submit anyway/ }).click();
  await expect.poll(async () => outcome(at.attempt_id)).toEqual({ status: 'completed', answered: 3, score: 75 });
  await page.context().close();
});

test('same device: its own draft wins, and an answer cleared without a connection stays cleared', async ({ browser }) => {
  const u = await student(); const ct = await classTest(await admin(), { topic_ids: [42], task_count: 3 });
  const page = await freshPage(browser, u);
  const open = async () => { await page.goto(`/class-tests/${ct.id}`); await page.getByRole('button', { name: /Join|Resume|Continue/ }).first().click(); await expect(page.getByTestId('test-header')).toBeVisible(); };
  const go = (n) => page.getByRole('button', { name: new RegExp(`^Question ${n}\\b`) }).click();
  const sql = page.getByTestId('sql-input');
  await open();
  const [[{ id }]] = await db().query('SELECT id FROM assessment_attempts WHERE user_id = ?', [u.id]);
  for (const n of [1, 2]) { await go(n); await sql.fill(`SELECT ${n}`); }
  await expect.poll(async () => (await held(id)).length).toBe(2);
  const before = (await held(id)).map((r) => [r.question_id, fromJson(r.response).sql]).sort((x, y) => x[1].localeCompare(y[1]));

  await sql.fill(''); await go(1); await sql.fill('SELECT 11');
  await expect.poll(() => page.evaluate((i) => localStorage.getItem(`learnifyx.assessment.${i}`), id)).toContain('SELECT 11');
  await expect.poll(async () => (await held(id)).length).toBe(1); // the cleared answer has arrived, so nothing is on its way below
  await page.close();
  await db().query('DELETE FROM test_live_answers WHERE attempt_id = ?', [id]); // as if the server had heard of neither change
  for (const [i, [q]] of before.entries()) await db().query('INSERT INTO test_live_answers (attempt_id, question_id, question_index, response, is_correct, partial_score) VALUES (?, ?, ?, ?, 0, 0)', [id, q, i, JSON.stringify({ task: 'sql_query', sql: `SELECT ${i + 1}` })]);

  const again = await page.context().newPage();
  expect((await held(id)).map((r) => fromJson(r.response).sql).sort()).toEqual(['SELECT 1', 'SELECT 2']);
  await again.goto(`/class-tests/${ct.id}`);
  await again.getByRole('button', { name: /Join|Resume|Continue/ }).first().click();
  await expect(again.getByTestId('test-header')).toContainText('1 of 3 answered');
  await again.getByRole('button', { name: /^Question 1\b/ }).click();
  await expect(again.getByTestId('sql-input')).toHaveValue('SELECT 11');
  await expect.poll(async () => (await held(id)).map((r) => fromJson(r.response).sql)).toEqual(['SELECT 11']); // and the server knows now
  await again.context().close();
});

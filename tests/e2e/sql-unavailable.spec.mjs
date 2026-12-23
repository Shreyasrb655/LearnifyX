// The student's page while the server cannot check SQL answers: a clear message, every answer still there (also
// after a reload), and the same button hands the test in once the server is well again. Never a false result.
import { test, expect } from '@playwright/test';
import { closeDb, db, rightAnswer, student } from '../lib/users.mjs';
import { dbTarget } from '../lib/env.mjs';
import { freePort, services, startApi, stop } from '../lib/services.mjs';
import { fault, faultEnv } from '../lib/sql-faults.mjs';
import { signInAs } from './lib.mjs';

test.afterAll(closeDb);

const SAVED = "We couldn't finish checking your answer. Your answers are saved. Please try again.";
let api; // its own server: only this one has a broken SQL engine
test.beforeAll(async () => {
  const s = services();
  api = await startApi({ db: dbTarget(), port: await freePort(), mlUrl: s.ml, webUrl: s.web, smtpPort: s.smtpPort, name: 'api-sql-fault', env: faultEnv() });
});
test.afterAll(() => stop(api?.child));

/** Hands in through the server with the faults; everything else goes to the usual one. */
async function openPage(browser, u) {
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  await page.route('**/api/assessments/*/submit', (r) => { const at = new URL(r.request().url()); return r.continue({ url: `${api.url}${at.pathname}` }); });
  await signInAs(page, u);
  return page;
}
/** Writes the right query into every SQL question of the test on screen; returns the queries. */
async function answerAll(page, total) {
  const out = [];
  for (let i = 0; i < total; i += 1) {
    await page.getByRole('button', { name: new RegExp(`^Question ${i + 1}\\b`) }).click();
    const prompt = await page.locator('main').innerText();
    const [rows] = await db().query("SELECT id, prompt FROM assessment_questions WHERE topic_id = 42 AND qtype = 'task' AND is_active = 1");
    const q = rows.find((r) => prompt.includes(r.prompt.trim()));
    const { sql } = await rightAnswer(q.id);
    await page.getByTestId('sql-input').fill(sql);
    out.push(sql);
  }
  return out;
}

test('topic test: the message, the answers and the way on, for a hand-in that cannot be checked', async ({ browser }) => {
  const u = await student();
  const page = await openPage(browser, u);
  await page.goto('/assessments/topic/42');
  await page.getByTestId('start-test').click();
  await expect(page.getByTestId('sql-input')).toBeVisible();
  const total = await page.getByRole('button', { name: /^Question \d/ }).count();
  const sent = await answerAll(page, total);
  const handIn = page.getByRole('button', { name: 'Submit test' });

  fault({ crash: 'start' });
  await handIn.click();
  await expect(page.getByRole('alert')).toHaveText(SAVED);
  await expect(handIn).toBeEnabled();
  await expect(page.getByTestId('sql-input')).toHaveValue(sent.at(-1));
  await expect(page.locator('main')).not.toContainText(/Your score|mastery updated/i);
  const [[row]] = await db().query('SELECT id, status, score_pct FROM assessment_attempts WHERE user_id = ? ORDER BY id DESC LIMIT 1', [u.id]);
  expect([row.status, row.score_pct]).toEqual(['in_progress', null]);

  await page.reload();
  await page.getByTestId('start-test').click();
  for (let i = 0; i < total; i += 1) {
    await page.getByRole('button', { name: new RegExp(`^Question ${i + 1}\\b`) }).click();
    await expect(page.getByTestId('sql-input')).toHaveValue(sent[i]);
  }

  fault();
  await handIn.click();
  await expect(page.locator('main')).toContainText('100%');
  const [[done]] = await db().query('SELECT status, score_pct FROM assessment_attempts WHERE id = ?', [row.id]);
  expect([done.status, Number(done.score_pct)]).toEqual(['completed', 100]);
  await page.context().close();
});

test('the server answers 503 with a stable code, and says "saved" only when it is', async () => {
  const u = await student();
  const post = async (path, body) => { const r = await fetch(`${api.url}/api${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u.token}` }, body: JSON.stringify(body) }); return { status: r.status, json: await r.json() }; };
  fault({ crash: 'start' });
  const at = (await post('/assessments/topic/42/start', {})).json.data;
  const answers = [];
  for (const q of at.questions) answers.push({ question_id: q.question_id, response: await rightAnswer(q.question_id), time_taken: 5 });
  const r = await post(`/assessments/${at.attempt_id}/submit`, { answers });
  expect(r).toEqual({ status: 503, json: { success: false, message: SAVED, code: 'SQL_GRADING_UNAVAILABLE' } });
  const [kept] = await db().query('SELECT question_id FROM test_live_answers WHERE attempt_id = ? AND response IS NOT NULL', [at.attempt_id]);
  expect(kept.length).toBe(answers.length);
  fault();
});

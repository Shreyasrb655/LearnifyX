// One overall knowledge figure and level for a student, wherever it is shown: the teacher's list and student page,
// the student's dashboard and Progress page, and Steve. With the ML service on, and asleep with saved knowledge.
import { test, expect } from '@playwright/test';
import { admin, answersFor, closeDb, db, student } from '../lib/users.mjs';
import { ok } from '../lib/client.mjs';
import { dbTarget } from '../lib/env.mjs';
import { freePort, services, startApi, stop } from '../lib/services.mjs';
import { signInAs } from './lib.mjs';

test.afterAll(closeDb);

/** The evaluation score that starts a topic at this knowledge (evaluationStart in profileRules.js, turned round). */
const scoreFor = (k, items) => Math.round(100 * (items === 1 ? ((k - 35) / 35) * 100 : 50 + ((k - 55) / 25) * 50)) / 100;

/** A student whose only assessed topics are these, at exactly these knowledge values: { topic id: knowledge }. */
async function studentAt(topics) {
  const ids = Object.keys(topics).map(Number);
  const u = await student({ cleared: false });
  const at = await ok('POST', '/assessments/evaluation/start', { token: u.token });
  await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(at.questions) } });
  await db().query('DELETE FROM assessment_answers WHERE attempt_id = ? AND topic_id NOT IN (?)', [at.attempt_id, ids]);
  await db().query('UPDATE topic_mastery SET evaluation_score = NULL WHERE user_id = ? AND topic_id NOT IN (?)', [u.id, ids]);
  for (const id of ids) {
    let items = at.questions.filter((q) => q.topic_id === id).length;
    if (!items) { // the evaluation did not ask about this one: one answer on it
      const [[q]] = await db().query('SELECT id FROM assessment_questions WHERE topic_id = ? ORDER BY id LIMIT 1', [id]);
      await db().query('INSERT INTO assessment_answers (attempt_id, question_id, topic_id, position, is_correct, partial_score, response, answered_at) VALUES (?, ?, ?, 99, 1, 1, ?, NOW())', [at.attempt_id, q.id, id, '"x"']);
      await db().query("INSERT INTO topic_mastery (user_id, topic_id, state, evaluation_score) VALUES (?, ?, 'developing', 0) ON DUPLICATE KEY UPDATE evaluation_score = 0", [u.id, id]);
      items = 1;
    }
    await db().query('UPDATE topic_mastery SET evaluation_score = ? WHERE user_id = ? AND topic_id = ?', [scoreFor(topics[id], items), u.id, id]);
  }
  await db().query('DELETE FROM kt_state_cache WHERE user_id = ?', [u.id]);
  return u;
}

/** Every place that shows it, through the API at `api`: { place: 'number level' }. */
async function shown(browser, api, teacher, u) {
  const open = async (user) => {
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
    await page.route('**/api/**', (r) => { const at = new URL(r.request().url()); return r.continue({ url: `${api}${at.pathname}${at.search}` }); });
    await signInAs(page, user);
    return page;
  };
  const words = async (locator, pattern) => { await expect(locator).toContainText(pattern); return (await locator.innerText()).match(pattern).slice(1).join(' '); };
  const LEVEL = '(Weak|Developing|Strong)';
  const out = {};
  const mine = await open(u);
  await mine.goto('/progress');
  out.progress = await words(mine.locator('main'), new RegExp(`Overall knowledge[^0-9]*(\\d+)\\s*out of 100\\s*${LEVEL}`));
  await mine.goto('/dashboard');
  out.dashboard = await words(mine.locator('[data-testid=subject-stats]:has-text("2/")'), /knowledge (\d+) avg/);
  const { reply } = await ok('POST', '/steve/chat', { token: u.token, base: api, body: { message: '[[steve-context]]' } });
  out.steve = reply.match(/^Overall knowledge: (\d+)\/100$/m)?.[1] ?? reply;
  out.steve += ` ${reply.match(/^Overall level: (.*)$/m)?.[1]}`;
  await mine.context().close();
  const theirs = await open(teacher);
  await theirs.goto('/admin/monitor/students');
  await theirs.getByPlaceholder('Search by name, USN or email').fill(u.email);
  await expect(theirs.locator('tbody tr')).toHaveCount(1);
  out.list = await words(theirs.locator('tbody tr td').nth(1), new RegExp(`(\\d+)\\s*${LEVEL}`));
  await theirs.goto(`/admin/monitor/students/${u.id}`);
  out.page = await words(theirs.locator('main'), new RegExp(`Overall knowledge\\s*(\\d+)\\s*${LEVEL}`));
  await theirs.context().close();
  return out;
}

for (const { average, topics, number, level } of [
  { average: 58.95, topics: { 42: 58.9, 43: 59 }, number: '58', level: 'Weak' },
  { average: 61.95, topics: { 42: 61.9, 43: 62 }, number: '61', level: 'Weak' },
]) {
  test(`${average} on average: ${number} and ${level} everywhere, with the ML service on and asleep`, async ({ browser }) => {
    const teacher = await admin();
    const u = await studentAt(topics);
    const want = { progress: `${number} ${level}`, dashboard: number, steve: `${number} ${level}`, list: `${number} ${level}`, page: `${number} ${level}` };
    const s = services();
    const start = async (name, mlUrl) => startApi({ db: dbTarget(), port: await freePort(), mlUrl, webUrl: s.web, smtpPort: s.smtpPort, name: `api-${name}-${u.id}` });
    // Its own server: the shared one may still hold a class list from before this student.
    const on = await start('ml-on', s.ml);
    try { expect(await shown(browser, on.url, teacher, u)).toEqual(want); } finally { await stop(on.child); }
    const off = await start('ml-asleep', `http://127.0.0.1:${await freePort()}`);
    try {
      expect((await ok('GET', '/ml/kt/me/state', { token: u.token, base: off.url })).stale).toBe(true);
      expect(await shown(browser, off.url, teacher, u)).toEqual(want);
    } finally { await stop(off.child); }
  });
}

test('the Subjects pages and the dashboard show the same average as Progress', async ({ page }) => {
  await signInAs(page, await studentAt({ 42: 64.6, 43: 67.8, 44: 44.6 })); // exactly 59; added as decimals, 58
  await page.goto('/progress');
  await expect(page.locator('main')).toContainText(/Overall knowledge[^0-9]*59\s*out of 100\s*Weak/);
  await page.goto('/subjects');
  await expect(page.locator('main a[href="/subjects/410"]')).toContainText('Knowledge 59 avg');
  await page.goto('/subjects/410');
  await expect(page.getByLabel('Knowledge 59 on average')).toBeVisible();
  await page.goto('/dashboard');
  await expect(page.locator('[data-testid=subject-stats]:has-text("3/")')).toContainText('knowledge 59 avg');
});

// Phase 6, step 3.1: one new student from sign-up to the end, and at each point what the page says against what is saved (attempt,
// what each idea shows, the next idea, XP). Four students: one mistake, all right, all "I don't know this yet", an empty hand-in.
// Also run in WebKit (iPhone). Each way of teaching: journey.spec.mjs. The beginner's lessons and retake: beginner-journey.spec.mjs.
import { test, expect } from '@playwright/test';
import { ok } from '../lib/client.mjs';
import { allRight, answersFor, closeDb, db, PASSWORD, unique } from '../lib/users.mjs';
import { closePopups, takeTest } from './steps.mjs';
import { watch } from './lib.mjs';
test.afterAll(closeDb); test.setTimeout(240000);

const NORM = 43;
const lesson = (page) => page.getByTestId('scene-lesson');
const part = (page, id) => page.locator(`[data-scene-id="${id}"]`).first();
const at = (page, mission) => expect.poll(() => lesson(page).evaluate((e) => `${e.dataset.mission} ${e.dataset.phase}`), { timeout: 30000 }).toBe(`${mission} mission`);

async function signUp(page) {
  const id = unique('r'); const email = `${id}@test.local`;
  await page.goto('/register'); await page.getByRole('button', { name: /^Student/ }).click();
  for (const [label, value] of [['First name', 'Rea'], ['Last name', 'Release'], ['Email', email], ['Age', '19'], ['USN', id.toUpperCase().slice(0, 20)]]) await page.getByLabel(label).fill(value);
  await page.getByLabel('Branch').selectOption('ISE'); await page.getByLabel('Semester').selectOption('4');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD); await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click(); await page.getByRole('button', { name: 'Create Account' }).click();
  await page.getByRole('button', { name: /Start your evaluation/ }).click(); await expect(page).toHaveURL(/\/assessments\/evaluation$/);
  const [[row]] = await db().query('SELECT id FROM users WHERE email = ?', [email]); return { id: row.id, token: await page.evaluate(() => localStorage.getItem('token')) };
}
/** Opens the test that the page offers, and returns it as the server gave it, with the key of each task. */
async function start(page, u) {
  const sent = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/start') && r.ok());
  await page.getByTestId('start-test').click(); const t = (await (await sent).json()).data; await expect(page.getByTestId('question-card')).toBeVisible();
  const [[a]] = await db().query('SELECT id FROM assessment_attempts WHERE user_id = ? ORDER BY id DESC LIMIT 1', [u.id]); expect(t.attempt_id).toBe(a.id);
  const [rows] = await db().query('SELECT id, task_key FROM assessment_questions WHERE id IN (?)', [t.questions.map((q) => q.question_id)]); const keys = new Map(rows.map((r) => [r.id, r.task_key]));
  return { id: t.attempt_id, questions: t.questions.map((q) => ({ ...q, key: keys.get(q.question_id) })) };
}
/** Hands in, waits for the server's reply, and closes the pop-ups that come with it. On TiDB the reply can take 10 s: the page has just saved all its answers at once. */
async function submit(page) {
  const reply = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/submit'), { timeout: 60000 });
  await takeTest(page, { n: 0 }); expect((await reply).status()).toBe(200); await closePopups(page);
}
/** These answers are put into the page's own draft, the page is opened again, and the student hands them in with its button. */
async function handIn(page, test_, answers) {
  const key = `learnifyx.assessment.${test_.id}`; await expect.poll(() => page.evaluate((k) => !!localStorage.getItem(k), key)).toBe(true);
  await page.evaluate(([k, list]) => { const d = JSON.parse(localStorage.getItem(k)); for (const a of list) d.answers[a.question_id] = a.response; localStorage.setItem(k, JSON.stringify(d)); }, [key, answers]);
  await page.reload(); await page.getByTestId('start-test').or(page.getByTestId('question-card')).first().waitFor();
  if (await page.getByTestId('start-test').isVisible().catch(() => false)) await page.getByTestId('start-test').click();
  await expect(page.getByTestId('question-card')).toBeVisible(); await submit(page);
}
/** Seven questions "I don't know this yet", then hand in. */
async function unsure(page) {
  for (let i = 0; i < 7; i += 1) { await page.locator(`[data-q-dot="${i}"]`).click(); await expect(page.getByTestId('eval-runner')).toHaveAttribute('data-index', String(i)); await page.getByTestId('unsure-toggle').click(); await expect(page.getByTestId('unsure-toggle')).toHaveAttribute('aria-pressed', 'true'); }
  await page.getByTestId('finish-now').or(page.getByTestId('submit-test')).first().click(); await page.getByTestId('submit-anyway').click(); await expect(page.getByTestId('eval-not-accepted')).toBeVisible();
}
const attempts = async (u) => (await db().query('SELECT kind, topic_id, status, ended_reason, score_pct FROM assessment_attempts WHERE user_id = ? ORDER BY id', [u.id]))[0].map((a) => ({ ...a, score_pct: a.score_pct == null ? null : Number(a.score_pct) }));
const xpOf = async (u) => Number((await db().query('SELECT total_xp FROM user_rewards WHERE user_id = ?', [u.id]))[0][0]?.total_xp ?? 0);
const steps = async (u, topic) => (await db().query("SELECT mission_id, approach, COUNT(*) AS n FROM mission_events WHERE user_id = ? AND topic_id = ? AND outcome = 'completed' GROUP BY mission_id, approach", [u.id, topic]))[0].map((r) => `${r.approach}/${r.mission_id}:${r.n}`).sort();
const next = (u, topic) => ok('GET', `/personalise/topics/${topic}/next`, { token: u.token });

/** The dashboard: the XP that is saved, and for today's topic the idea the server names. Returns today's topic, or null when none is left. */
async function dashboard(page, u) {
  await page.goto('/dashboard'); await expect(page.locator('main')).toContainText(`${await xpOf(u)} XP`, { timeout: 20000 });
  const today = page.locator('section[aria-labelledby="today-a"]'); await expect(today).toBeVisible();
  const link = today.getByRole('link', { name: 'Start lesson' }); const topic = Number((await link.getAttribute('href')).match(/\/topics\/(\d+)/)[1]); const said = await next(u, topic);
  const named = page.getByTestId('today-next');
  if (await named.count()) { await expect(named).toHaveAttribute('data-idea', said.next.idea); await expect(named).toContainText(said.next.title); await expect(link).toHaveAttribute('href', new RegExp(`chapter=${said.next.idea}$`)); }
  return { topic, link, said };
}
/** After a topic test: the score on the page is the saved one, and "What to do next" shows what the server knows of each idea. */
async function result(page, u, topic) {
  const last = (await attempts(u)).at(-1); expect([last.kind, last.topic_id, last.status]).toEqual(['topic', topic, 'completed']);
  await expect(page.locator('main')).toContainText(`${Math.round(last.score_pct)}%`); const said = await next(u, topic);
  const box = page.getByTestId('next-steps'); await expect(box).toBeVisible({ timeout: 40000 }); await expect(box).toHaveAttribute('data-kind', said.next.kind); if (said.next.idea) await expect(box).toHaveAttribute('data-idea', said.next.idea);
  for (const i of said.ideas) await expect(page.getByTestId(`idea-${i.id}`)).toHaveAttribute('data-state', i.state);
  return { score: last.score_pct, said };
}

test('one mistake: sign-up, evaluation, dashboard, the linked chapter, help and back', async ({ page }) => {
  const w = watch(page); const u = await signUp(page);
  const ev = await start(page, u); expect(ev.questions.map((q) => q.key)).toContain('norm-e2');
  await handIn(page, ev, await answersFor(ev.questions, (i, q) => q.key !== 'norm-e2')); // only the 3NF task is wrong
  await page.getByTestId('eval-to-dashboard').click(); await expect(page).toHaveURL(/\/dashboard$/);
  const [first] = await attempts(u); expect([first.kind, first.status, first.ended_reason]).toEqual(['evaluation', 'completed', null]); const xp = await xpOf(u); expect(xp).toBeGreaterThanOrEqual(50);

  const today = await dashboard(page, u); expect([today.topic, today.said.next.kind, today.said.next.idea]).toEqual([NORM, 'practise', 'ch-3nf']);
  await today.link.click(); await expect(page).toHaveURL(/\/topics\/43\?chapter=ch-3nf$/); await expect(page.getByTestId('chapter-menu')).toContainText('Ch 3/4');
  // The student chooses to find it out alone, and taps the wrong student three times.
  if (await lesson(page).getAttribute('data-approach') !== 'discovery') { await page.getByTestId('approach-switch').click(); await page.getByTestId('approach-item-discovery').click(); await expect(lesson(page)).toHaveAttribute('data-approach', 'discovery'); await page.goto('/topics/43?chapter=ch-3nf'); }
  await at(page, '3nf-1'); await page.waitForTimeout(700);
  const choice = page.getByTestId('predict-chip-choice-simpler');
  const wrong = () => part(page, 'nf3-row-T3').click(); const hand = page.getByTestId('ghost-hand');
  await wrong(); await expect(page.getByTestId('steve-caption').filter({ hasText: 'Diya is the only' }).first()).toBeAttached({ timeout: 15000 }); await wrong();
  await expect(hand).toBeVisible({ timeout: 20000 }); await expect(hand).toBeHidden({ timeout: 20000 }); await wrong(); await expect(choice).toBeVisible({ timeout: 20000 });
  await choice.click(); await expect(lesson(page)).toHaveAttribute('data-approach', 'worked_example', { timeout: 15000 }); await expect(lesson(page)).toHaveAttribute('data-chapter', /3nf$/);
  await page.getByTestId('help-back').click(); await expect(lesson(page)).toHaveAttribute('data-approach', 'discovery', { timeout: 15000 }); await at(page, '3nf-1');
  expect(await steps(u, NORM)).toEqual([]); // a mistake and a look at the help finish nothing
  await part(page, 'nf3-row-T1').click(); await part(page, 'nf3-row-T2').click(); await at(page, '3nf-2');
  await expect.poll(() => steps(u, NORM)).toEqual(['discovery/3nf-1:1']); await expect(page.getByTestId('lesson-xp')).toHaveText('10');
  const [[row]] = await db().query("SELECT SUM(wrong_moves) AS n FROM mission_events WHERE user_id = ? AND mission_id = '3nf-1'", [u.id]); expect(Number(row.n)).toBeGreaterThanOrEqual(3);
  await page.reload(); await at(page, '3nf-1'); await expect(page.getByTestId('lesson-xp')).toHaveText('10'); // the address names the chapter, so it opens at its start; what was done stays done
  expect(await steps(u, NORM)).toEqual(['discovery/3nf-1:1']); expect(await xpOf(u)).toBe(xp); expect(await attempts(u)).toHaveLength(1); // the lesson's XP is the lesson's own
  w.check();
});

test('all right: evaluation, topic test, the same after a reload', async ({ page }) => {
  const w = watch(page); const u = await signUp(page);
  const ev = await start(page, u); await handIn(page, ev, await allRight(ev.questions)); await page.getByTestId('eval-to-dashboard').click();
  expect((await attempts(u))[0].score_pct).toBe(100); const before = await xpOf(u);
  for (const i of (await next(u, NORM)).ideas) expect(i.state, i.id).not.toBe('needs_work');
  await page.goto(`/assessments/topic/${NORM}`); const t = await start(page, u); await handIn(page, t, await allRight(t.questions));
  const done = await result(page, u, NORM); expect(done.score).toBe(100); for (const i of done.said.ideas) expect(i.state, i.id).not.toBe('needs_work');
  const after = await xpOf(u); expect(after).toBeGreaterThanOrEqual(before + 20); // 10 for the test and 10 for the score, once
  await page.reload(); await page.waitForLoadState('networkidle'); await dashboard(page, u); await page.reload(); await page.waitForLoadState('networkidle');
  expect(await xpOf(u)).toBe(after); expect(await attempts(u)).toHaveLength(2); w.check();
});

test('all "I don\u2019t know this yet": twice honest opens the lessons, and nothing is counted as known or wrong', async ({ page }) => {
  const w = watch(page); const u = await signUp(page);
  await start(page, u); await unsure(page); await page.goto(`/topics/${NORM}`); await expect(page).toHaveURL(/\/assessments\/evaluation$/); // once is not enough
  await start(page, u); await unsure(page); await page.getByTestId('start-learning').click(); await expect(page).toHaveURL(/\/dashboard$/);
  expect((await attempts(u)).map((a) => a.ended_reason)).toEqual(['not_accepted', 'not_accepted']); const today = await dashboard(page, u); expect(await xpOf(u)).toBe(0);
  await expect(page.locator('section[aria-labelledby="today-a"]')).toContainText('Not assessed'); for (const i of today.said.ideas) expect(i.state, i.id).toBe('new');
  await today.link.click(); await expect(lesson(page)).toHaveAttribute('data-approach', 'worked_example', { timeout: 30000 });
  await page.reload(); await expect(lesson(page)).toHaveAttribute('data-approach', 'worked_example', { timeout: 30000 }); expect(await steps(u, today.topic)).toEqual([]); expect(await xpOf(u)).toBe(0); w.check();
});

test('an empty hand-in: the evaluation opens nothing and gives nothing; an empty topic test is 0% and one attempt', async ({ page }) => {
  const w = watch(page); const u = await signUp(page);
  await start(page, u); await takeTest(page, { n: 0 }); await expect(page.getByTestId('eval-not-accepted')).toBeVisible();
  expect((await attempts(u)).map((a) => [a.kind, a.ended_reason])).toEqual([['evaluation', 'not_accepted']]); expect(await xpOf(u)).toBe(0);
  await page.goto(`/topics/${NORM}?chapter=ch-3nf`); await expect(page).toHaveURL(/\/assessments\/evaluation$/);
  const ev = await start(page, u); await handIn(page, ev, await allRight(ev.questions)); const before = (await next(u, NORM)).ideas;
  await page.goto(`/assessments/topic/${NORM}`); await start(page, u); await submit(page);
  const done = await result(page, u, NORM); expect(done.score).toBe(0); expect(done.said.ideas.map((i) => i.id)).toEqual(before.map((i) => i.id));
  const xp = await xpOf(u); await page.reload(); await page.waitForLoadState('networkidle'); await dashboard(page, u); expect(await xpOf(u)).toBe(xp); expect(await attempts(u)).toHaveLength(3); w.check();
});

// The new evaluation test (one per subject) and its switch SUBJECT_EVALUATION. Not set: students see the present evaluation and
// the server has no such address. With SUBJECT_EVALUATION=on for the whole run: a new student takes both tests by tapping,
// gets a level per topic, the lessons follow it, and the learning score stays as it was.
import { test, expect } from '@playwright/test';
import { closeDb, db, fromJson, student } from '../lib/users.mjs';
import { api } from '../lib/client.mjs';
import { signInAs, watch } from './lib.mjs';
import { solve } from '../../backend/src/subjectEvaluation/tasks.js';

const ON = process.env.SUBJECT_EVALUATION === 'on';
const SHOTS = process.env.EV_SHOTS; // a folder for pictures, only when somebody wants to look
test.afterAll(closeDb);

async function open(browser, width, over) {
  const page = await browser.newPage({ viewport: { width, height: 850 } });
  await page.route(/ytimg\.com/, (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' }));
  const w = watch(page); const u = await student(over); await signInAs(page, u); return { page, w, u };
}
/** Nothing runs over the side, and no table of the test has a hidden part. */
const fits = async (page) => { expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect(await page.locator('.ev-table').evaluateAll((l) => l.filter((e) => e.scrollWidth > e.clientWidth + 1).length)).toBe(0); };
const last = async (u) => (await db().execute('SELECT * FROM subject_evaluations WHERE user_id = ? ORDER BY id DESC LIMIT 1', [u.id]))[0][0];

/** Answers the question on the screen by tapping, right or wrong. */
async function give(page, topic, no, seed, right) {
  const a = solve(topic, no, seed); const ev = page.locator('.ev'); const tap = (id) => ev.locator(`[data-id="${id}"]`).first().click();
  if (Array.isArray(a)) {
    if (right) for (const id of a) await tap(id);
    else { const ids = await ev.locator('[data-pick]').evaluateAll((l) => l.map((e) => e.dataset.id)); await tap(a.length > 1 ? a[1] : ids.find((x) => !a.includes(x))); }
  } else if (typeof a === 'number') await ev.locator('input[type=range]').fill(String(right ? a : a - 5));
  else { const zones = [...new Set(Object.values(a))]; for (const [c, z] of Object.entries(a)) { await ev.locator(`[data-card="${c}"]`).click(); await ev.locator(`[data-zone="${right ? z : zones[(zones.indexOf(z) + 1) % zones.length]}"]`).click(); } }
}

/** plan: for each topic the marks to produce. Returns how many questions were asked. */
async function take(page, u, plan, shot) {
  let asked = 0;
  for (const marks of plan) for (const [no, m] of marks.entries()) {
    await expect(page.locator('.ev-top')).toContainText(`question ${no + 1} of up to 3`);
    const row = await last(u); const ids = fromJson(row.topic_ids); const topic = (await db().execute('SELECT name FROM topics WHERE id = ?', [ids[plan.indexOf(marks)]]))[0][0].name;
    await expect(page.locator('.ev-top')).toContainText(topic); await fits(page);
    if (m === 'unsure') { await page.getByRole('button', { name: "I don't know this" }).click(); await page.getByRole('button', { name: 'Yes, next topic' }).click(); } else {
      await expect(page.getByRole('button', { name: 'Save and go on' })).toBeDisabled();
      await give(page, topic, no, row.seed, m === 'right'); await fits(page);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${shot}-${String(asked).padStart(2, '0')}.png`, fullPage: true });
      await page.getByRole('button', { name: 'Save and go on' }).click();
    }
    asked += 1;
    await expect.poll(async () => fromJson((await last(u)).answers).length).toBe(asked);
    expect(fromJson((await last(u)).answers).at(-1).mark).toBe(m);
  }
  return asked;
}
const R3 = ['right', 'right', 'right'];

for (const width of [390, 1366]) {
  test(`the new evaluation is ${ON ? 'on' : 'off'} at ${width} px`, async ({ browser }) => {
    test.setTimeout(240000);
    const { page, w, u } = await open(browser, width, { cleared: false });
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/assessments\/evaluation$/);
    if (!ON) {
      await expect(page.getByRole('heading').first()).toBeVisible(); await expect(page.locator('.ev')).toHaveCount(0);
      expect((await api('GET', '/subject-evaluation', { token: u.token })).status).toBe(404);
      expect((await api('GET', '/assessments/evaluation/status', { token: u.token })).json.data).not.toHaveProperty('subject_tests');
      w.check(); await page.close(); return;
    }
    // DBMS: one topic of every kind of result
    const dbms = page.locator('.ev-subjects li', { hasText: 'Database Management Systems' });
    await expect(dbms).toContainText('5 topics, at most 15 questions'); if (SHOTS) await page.screenshot({ path: `${SHOTS}/${width}-choose.png`, fullPage: true });
    await dbms.getByRole('button', { name: 'Start the test' }).click();
    await expect(page.locator('[data-steve-root]')).toHaveCount(0); // nobody to ask during the test
    await take(page, u, [['unsure']], `${width}-dbms`);
    await page.reload(); await page.locator('.ev-subjects li', { hasText: 'Database' }).getByRole('button', { name: 'Go on with the test' }).click(); // goes on where it was
    const plan = [['unsure'], R3, ['right', 'wrong', 'right'], ['wrong', 'wrong'], ['right', 'unsure']]; let asked = 1;
    for (const [i, marks] of plan.entries()) if (i) for (const [no, m] of marks.entries()) {
      await expect(page.locator('.ev-top')).toContainText(`Topic ${i + 1} of 5`); await expect(page.locator('.ev-top')).toContainText(`question ${no + 1} of up to 3`);
      const row = await last(u); const topic = (await db().execute('SELECT name FROM topics WHERE id = ?', [fromJson(row.topic_ids)[i]]))[0][0].name;
      if (m === 'unsure') { await page.getByRole('button', { name: "I don't know this" }).click(); await page.getByRole('button', { name: i === 4 ? 'Yes, finish' : 'Yes, next topic' }).click(); } else { await give(page, topic, no, row.seed, m === 'right'); await fits(page); if (SHOTS) await page.screenshot({ path: `${SHOTS}/${width}-db-${i}${no}.png`, fullPage: true }); await page.getByRole('button', { name: 'Save and go on' }).click(); }
      asked += 1; await expect.poll(async () => fromJson((await last(u)).answers).length).toBe(asked);
    }
    const levels = page.getByTestId('evaluation-levels'); await expect(levels.locator('li')).toHaveCount(5); await fits(page);
    expect(await levels.locator('li').evaluateAll((l) => l.map((e) => e.dataset.level))).toEqual(['dont_know', 'strong', 'average', 'dont_know', 'dont_know']);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${width}-levels.png`, fullPage: true });
    // The lessons follow the level, and say why
    const ids = fromJson((await last(u)).topic_ids); const lesson = async (i) => (await api('GET', `/personalise/topics/${ids[i]}/profile`, { token: u.token })).json.data;
    const text = JSON.stringify(await lesson(1)); expect(text).toContain('strong already'); expect(text).toContain('problem_first'); expect(JSON.stringify(await lesson(0))).toContain('worked_example');
    // AI: every picture is used once, all right
    await page.getByRole('button', { name: 'Next: Introduction to Artificial Intelligence' }).click();
    await page.locator('.ev-subjects li', { hasText: 'Artificial' }).getByRole('button', { name: 'Start the test' }).click();
    expect(await take(page, u, Array.from({ length: 6 }, () => [...R3]), `${width}-ai`)).toBe(18);
    await expect(levels.locator('[data-level=strong]')).toHaveCount(6); await expect(levels.getByText('Strong', { exact: true })).toHaveCount(6);
    await page.getByRole('link', { name: 'Go to my dashboard' }).click();
    await expect(page.getByTestId('evaluation-card')).toContainText('1 strong, 1 average, 3 not known yet'); await expect(page.getByTestId('evaluation-card')).toContainText('6 strong, 0 average, 0 not known yet'); await fits(page);
    await expect(page.getByText('Take your evaluation to unlock your path')).toHaveCount(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${width}-dashboard.png`, fullPage: true });
    if (process.env.VITE_STORY_LESSONS === 'on') { const shelf = page.getByTestId('story-shelf'); const NEW = process.env.VITE_NEW_DESIGN === 'on'; if (NEW) await page.getByRole('button', { name: 'DBMS', exact: true }).click(); await expect(NEW ? shelf : shelf.getByRole('link', { name: /JOIN/ })).toContainText('Your level: Average'); if (NEW) await page.getByRole('button', { name: 'Intro to AI' }).click(); await shelf.getByRole('link', { name: /BFS/ }).click(); await expect(page.locator('.story .lv select')).toHaveValue('2'); }
    // The level is shown where there is no score; "not assessed" is nowhere
    for (const at of ['/dashboard', '/subjects', `/subjects/${(await last(u)).subject_id}`, '/progress']) { await page.goto(at); await expect(page.getByRole('heading', { level: 1 })).toBeVisible(); await expect(page.getByText(/your level: |no score yet/i).first()).toBeVisible(); await expect(page.getByText(/not assessed/i)).toHaveCount(0); await expect(page.getByText(/first step: the evaluation|Start with the evaluation/)).toHaveCount(0); await fits(page); if (SHOTS) await page.screenshot({ path: `${SHOTS}/${width}-page${at.replaceAll('/', '_')}.png`, fullPage: true }); }
    // An old lesson opens, taught for the level
    await page.goto(`/topics/${ids[1]}`); await expect(page.getByTestId('scene-lesson')).toBeVisible({ timeout: 20000 }); if (SHOTS) await page.screenshot({ path: `${SHOTS}/${width}-lesson.png` });
    // Nothing of it is a mark, a knowledge estimate or XP
    for (const q of ['SELECT COUNT(*) AS n FROM assessment_attempts WHERE user_id = ?', 'SELECT COUNT(*) AS n FROM topic_mastery WHERE user_id = ?', 'SELECT COUNT(*) AS n FROM user_rewards WHERE user_id = ? AND total_xp > 0']) expect((await db().execute(q, [u.id]))[0][0].n, q).toBe(0);
    w.check(); await page.close();
  });
}

test('the answers stay on the server, and nobody can send for somebody else', async () => {
  test.skip(!ON, 'only with the switch on');
  const a = await student({ cleared: false }); const b = await student({ cleared: false });
  const { subjects } = (await api('GET', '/subject-evaluation', { token: a.token })).json.data; const s = subjects.find((x) => /Database/.test(x.name));
  const two = await Promise.all([1, 2].map(() => api('POST', `/subject-evaluation/subject/${s.id}/start`, { token: a.token }))); expect(two[0].json.data.id).toBe(two[1].json.data.id); // two tabs, one test
  const t = two[0].json.data; expect(JSON.stringify(t)).not.toMatch(/"answer"|seed|"mark"/);
  const row = await last(a); const right = { answered: 0, response: solve(t.question.topic, 0, row.seed) };
  const send = (who, body, path = 'answer') => api('POST', `/subject-evaluation/${t.id}/${path}`, { token: who.token, body });
  expect((await send(b, right)).status).toBe(404); expect((await send(b, { answered: 0 }, 'finish')).status).toBe(404); expect((await send(a, { answered: 0, response: 'x' })).status).toBe(400); expect((await send(a, { answered: 0, response: [] })).status).toBe(400); expect((await send(a, {})).status).toBe(400);
  expect(fromJson((await last(a)).answers)).toEqual([]);
  const same = await Promise.all([1, 2, 3].map(() => send(a, right))); expect(same.every((r) => r.json.data.answered === 1)).toBe(true); expect(fromJson((await last(a)).answers)).toHaveLength(1); // sent three times, counted once
  expect(JSON.stringify(same[0].json.data)).not.toMatch(/"mark"|"right"|wrong/);
  expect((await send(a, {}, 'finish')).status).toBe(400); expect((await send(a, { answered: 0 }, 'finish')).json.data.status).toBe('in_progress'); const end = (await send(a, { answered: 1 }, 'finish')).json.data; expect(end.result.topics.map((x) => x.level)).toEqual(Array(5).fill('dont_know')); // not reached is never "not assessed"
  expect((await send(a, { answered: 1, unsure: true })).json.data.status).toBe('completed'); expect((await api('POST', `/subject-evaluation/subject/${s.id + 100000}/start`, { token: a.token })).status).toBe(404);
});

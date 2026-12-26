// P3-01: help after the same mistake three times is a visit to the same idea, not a switch of approach.
// "Show me every step" and "Try another way" open the chapter the student was stuck in, taught another way, for this visit only.
// Rules: frontend/src/components/scene/approach/{assist,approach}.test.mjs (choicesFor, ideaOf for every chapter).
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { ok } from '../lib/client.mjs';
import { BACKEND } from '../lib/env.mjs';
import { closeDb, db, student } from '../lib/users.mjs';
import { signInAs, watch } from './lib.mjs';
test.afterAll(closeDb); test.setTimeout(120000);

const SQL = 42;
const content = (f) => JSON.parse(fs.readFileSync(path.join(BACKEND, 'scripts/content', `ise4_${f}.json`), 'utf8')).topics[0];
const SQL_WE = content('dbms_sql_approaches').approaches.approaches.worked_example.chapters;
const lesson = (page) => page.getByTestId('scene-lesson');
const says = (page, text) => expect(page.getByTestId('steve-caption').filter({ hasText: text }).first()).toBeAttached({ timeout: 15000 });
const record = (page, u, key = '') => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), `learnifyx.scene.u${u.id}.${SQL}${key}`);

async function open(browser, { approach = null, k = null, seed = null } = {}) {
  const u = await student();
  if (k != null) {
    await db().query('INSERT INTO topic_mastery (user_id, topic_id, state, mastery_score) VALUES (?, ?, ?, ?)', [u.id, SQL, k < 62 ? 'weak' : k < 80 ? 'developing' : 'strong', k]);
  }
  if (approach) await ok('PUT', `/personalise/topics/${SQL}/approach`, { token: u.token, body: { approach } });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } }); const page = await ctx.newPage();
  const w = watch(page); await signInAs(page, u);
  if (seed) await page.addInitScript(([key, v]) => { if (!sessionStorage.getItem('e2e-seeded')) { localStorage.setItem(key, JSON.stringify(v)); sessionStorage.setItem('e2e-seeded', '1'); } }, [`learnifyx.scene.u${u.id}.${SQL}${seed.key}`, seed.value]);
  // Asking for help must never change the student's own approach: no request may store one.
  const stored = []; page.on('request', (r) => { if (r.method() === 'PUT' && r.url().includes('/approach')) stored.push(r.url()); });
  return { u, ctx, page, w, stored };
}
/** A drop with real clicks: tap the employee's card, then (once the scene asks for it) the department. */
async function drop(page, emp, dept) {
  await page.locator(`[data-scene-id="emp-${emp}"]`).first().click();
  await expect(page.getByText('Now tap the department for')).toBeVisible();
  await page.locator(`[data-scene-id="dept-${dept}"]`).click();
  await expect(page.getByText('Now tap the department for')).toHaveCount(0);
}
/** A right drop: the card is in its department before the next move. */
async function place(page, emp, dept) {
  await drop(page, emp, dept);
  await expect(page.locator(`[data-scene-id="dept-${dept}"] [data-scene-id="emp-${emp}"]`)).toBeVisible();
}
/** Steve has opened the step. It sets up its scene and speaks its first line 350 ms after it starts: a drop before that is set back, and its answer is spoken over. */
const FIRST = { 'join-1': "Asha's dept_id is 10", 'join-2': 'Now the rest', 'we-sql-join-try': 'Your turn: drag Ravi, John and Karan', 'st-sql-join-a': 'Drag Asha and Meena onto the departments' };
const opened = (page, step) => says(page, FIRST[step]);
/** The same wrong drop three times: the line, then the reason with a shown move, then the choice of how to go on. */
async function stuck(page, emp, wrongDept) {
  await drop(page, emp, wrongDept);
  await says(page, 'Keys must match');
  await drop(page, emp, wrongDept);
  await expect(page.getByTestId('ghost-hand')).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId('ghost-hand')).toBeHidden({ timeout: 20000 });
  await drop(page, emp, wrongDept);
  await expect(page.getByTestId('predict-chip-choice-retry')).toBeVisible({ timeout: 20000 });
}
/** Play a worked example to its end with "Next step", then "Your turn". */
async function watchWorked(page) {
  const box = page.getByTestId('worked-player'); await expect(box).toBeVisible({ timeout: 15000 });
  const n = Number(await box.getAttribute('data-beats'));
  for (let i = 0; i < n; i += 1) await page.getByTestId('worked-next').click();
  await page.getByTestId('worked-your-turn').click();
}

test('P3-01: stuck on Joins in discovery, "Show me every step" opens Joins as a worked example', async ({ browser }) => {
  // The student got to Joins by working through the lesson: Joins is their own place, no link in the address.
  const ch = content('dbms_sql_scene').scene.chapters; const done = ch.slice(0, 2).flatMap((c) => c.missions.map((m) => m.id));
  const value = { chapter: 2, maxChapter: 2, mission: 0, done, chapters: ['ch-tables', 'ch-filter'], concepts: [], xp: done.length * 10 };
  const { ctx, page, w, stored } = await open(browser, { approach: 'discovery', seed: { key: '', value } });
  await page.goto(`/topics/${SQL}`);
  await expect(lesson(page)).toHaveAttribute('data-mission', 'join-1', { timeout: 30000 });
  await opened(page, 'join-1');
  await stuck(page, 1, 20); // Asha (dept_id 10) on Engineering (id 20)
  await page.getByTestId('predict-chip-choice-simpler').click();
  await expect(lesson(page)).toHaveAttribute('data-approach', 'worked_example', { timeout: 15000 });
  await expect(lesson(page)).toHaveAttribute('data-chapter', 'we-sql-join');
  await expect(lesson(page)).toHaveAttribute('data-support', 'full');
  await expect(page.getByTestId('chapter-objective')).toContainText('JOIN on the shared key');
  await expect(page.getByTestId('approach-reason')).toContainText('Steve shows you this idea step by step');
  await expect(page.getByTestId('help-back')).toBeVisible();
  expect(stored, 'help is not a switch of approach').toEqual([]);
  w.check(); await ctx.close();
});

test('back from the help: the same approach, chapter and step, with the scene as it was (button and browser Back)', async ({ browser }) => {
  const { ctx, page, w, stored } = await open(browser, { approach: 'discovery' });
  await page.goto(`/topics/${SQL}?chapter=ch-join`);
  await expect(lesson(page)).toHaveAttribute('data-mission', 'join-1', { timeout: 30000 });
  await opened(page, 'join-1');
  await place(page, 1, 10); // join-1 done
  await expect(lesson(page)).toHaveAttribute('data-mission', 'join-2', { timeout: 20000 });
  await opened(page, 'join-2');
  await place(page, 2, 10); // Ravi placed: part of the work on this step
  await expect(page.locator('[data-scene-id="dept-10"] [data-scene-id="emp-2"]')).toBeVisible();
  for (const leave of ['button', 'browser']) {
    await stuck(page, 3, 10); // Meena (dept_id 20) on Sales
    await page.getByTestId('predict-chip-choice-simpler').click();
    await expect(lesson(page)).toHaveAttribute('data-chapter', 'we-sql-join', { timeout: 15000 });
    if (leave === 'button') await page.getByTestId('help-back').click(); else await page.goBack();
    await expect(lesson(page)).toHaveAttribute('data-approach', 'discovery', { timeout: 15000 });
    await expect(lesson(page)).toHaveAttribute('data-chapter', 'ch-join');
    await expect(lesson(page)).toHaveAttribute('data-mission', 'join-2');
    await expect(page.locator('[data-scene-id="dept-10"] [data-scene-id="emp-2"]'), leave).toBeVisible();
    await expect(page.locator('[data-scene-id="dept-10"] [data-scene-id="emp-1"]'), leave).toBeVisible();
    await expect(page.getByTestId('help-back')).toHaveCount(0);
  }
  expect(stored).toEqual([]);
  w.check(); await ctx.close();
});

test('a worked example already done: the help plays Joins, ends with "Back to your lesson", no Topic complete and no XP twice', async ({ browser }) => {
  const done = SQL_WE.flatMap((c) => c.missions.map((m) => m.id));
  const value = { chapter: 5, maxChapter: 5, mission: 0, done, chapters: SQL_WE.map((c) => c.id), concepts: [], xp: done.length * 10 };
  const { u, ctx, page, w } = await open(browser, { approach: 'discovery', seed: { key: '.worked_example', value } });
  await page.goto(`/topics/${SQL}?chapter=ch-join`);
  await expect(lesson(page)).toHaveAttribute('data-mission', 'join-1', { timeout: 30000 });
  await opened(page, 'join-1');
  await stuck(page, 1, 20);
  await page.getByTestId('predict-chip-choice-simpler').click();
  await expect(lesson(page)).toHaveAttribute('data-mission', 'we-sql-join-show', { timeout: 15000 });
  await watchWorked(page);
  await expect(lesson(page)).toHaveAttribute('data-mission', 'we-sql-join-try', { timeout: 15000 });
  await opened(page, 'we-sql-join-try');
  for (const [e, d] of [[2, 10], [4, 20], [6, 30]]) await place(page, e, d);
  await expect(lesson(page)).toHaveAttribute('data-mission', 'we-sql-join-vary', { timeout: 20000 });
  await page.getByTestId('predict-chip-inner').click();
  await page.locator('[data-scene-id="run-inner"]').click();
  await expect(page.getByTestId('help-back-end')).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId('topic-end')).toHaveCount(0);
  await expect(page.getByTestId('next-chapter')).toHaveCount(0);
  const after = await record(page, u, '.worked_example');
  expect(after.xp, 'no XP twice').toBe(value.xp);
  expect(after.chapter, 'its own place stays').toBe(5);
  await page.getByTestId('help-back-end').click();
  await expect(lesson(page)).toHaveAttribute('data-approach', 'discovery', { timeout: 15000 });
  await expect(lesson(page)).toHaveAttribute('data-mission', 'join-1');
  w.check(); await ctx.close();
});

test('a worked example half done keeps its own place (Aggregation); a refresh stays on the idea; the switcher opens the own place', async ({ browser }) => {
  const done = SQL_WE.slice(0, 2).flatMap((c) => c.missions.map((m) => m.id));
  const value = { chapter: 4, maxChapter: 4, mission: 0, done, chapters: SQL_WE.slice(0, 2).map((c) => c.id), concepts: [], xp: done.length * 10 };
  const { u, ctx, page, w } = await open(browser, { approach: 'discovery', seed: { key: '.worked_example', value } });
  await page.goto(`/topics/${SQL}?chapter=ch-join`);
  await expect(lesson(page)).toHaveAttribute('data-mission', 'join-1', { timeout: 30000 });
  await opened(page, 'join-1');
  await stuck(page, 1, 20);
  await page.getByTestId('predict-chip-choice-simpler').click();
  await expect(lesson(page)).toHaveAttribute('data-chapter', 'we-sql-join', { timeout: 15000 });
  expect((await record(page, u, '.worked_example')).chapter).toBe(4);
  await page.reload();
  await expect(lesson(page)).toHaveAttribute('data-chapter', 'we-sql-join', { timeout: 30000 });
  await expect(lesson(page)).toHaveAttribute('data-approach', 'worked_example');
  await page.getByTestId('approach-switch').click();
  await page.getByTestId('approach-item-discovery').click();
  await expect(lesson(page)).toHaveAttribute('data-approach', 'discovery', { timeout: 15000 });
  await expect(lesson(page)).toHaveAttribute('data-chapter', 'ch-tables'); // discovery's own place: the link kept it
  expect(new URL(page.url()).searchParams.get('help')).toBeNull();
  expect((await record(page, u, '.worked_example')).chapter).toBe(4);
  w.check(); await ctx.close();
});

test('guided to full: the full demonstration is on the screen', async ({ browser }) => {
  const { ctx, page, w } = await open(browser, { k: 55 });
  await page.goto(`/topics/${SQL}?chapter=ch-join`);
  await expect(lesson(page)).toHaveAttribute('data-support', 'guided', { timeout: 30000 });
  await expect(page.getByTestId('worked-player')).toHaveAttribute('data-guided', 'true');
  await watchWorked(page);
  await expect(lesson(page)).toHaveAttribute('data-mission', 'we-sql-join-try', { timeout: 20000 });
  await opened(page, 'we-sql-join-try');
  await stuck(page, 2, 20); // Ravi (dept_id 10) on Engineering
  await expect(page.getByTestId('predict-chip-choice-simpler')).toHaveText('Show me every step');
  await page.getByTestId('predict-chip-choice-simpler').click();
  await expect(lesson(page)).toHaveAttribute('data-support', 'full', { timeout: 15000 });
  await expect(lesson(page)).toHaveAttribute('data-chapter', 'we-sql-join');
  await expect(page.getByTestId('worked-player')).toHaveAttribute('data-guided', 'false');
  w.check(); await ctx.close();
});

test('story: "Try another way" opens Joins in discovery; on the full worked example, "Show me again" starts Joins again', async ({ browser }) => {
  const s = await open(browser, { approach: 'story' });
  await s.page.goto(`/topics/${SQL}?chapter=ch-join`);
  await expect(lesson(s.page)).toHaveAttribute('data-chapter', 'st-sql-join', { timeout: 30000 });
  await expect(s.page.getByTestId('panel-text')).toBeVisible({ timeout: 15000 });
  const panels = content('dbms_sql_approaches').approaches.approaches.story.chapters[2].missions[0].panels.length;
  for (let i = 1; i < panels; i += 1) { // one panel at a time: the next one is on the screen before the next click
    const before = await s.page.getByTestId('panel-text').textContent();
    await s.page.getByTestId('panel-next').click();
    await expect(s.page.getByTestId('panel-text')).not.toHaveText(before);
  }
  await s.page.getByTestId('panel-start').click();
  await expect(lesson(s.page)).toHaveAttribute('data-mission', 'st-sql-join-a', { timeout: 20000 });
  await opened(s.page, 'st-sql-join-a');
  await stuck(s.page, 1, 20);
  await s.page.getByTestId('predict-chip-choice-other').click();
  await expect(lesson(s.page)).toHaveAttribute('data-approach', 'discovery', { timeout: 15000 });
  await expect(lesson(s.page)).toHaveAttribute('data-chapter', 'ch-join');
  await expect(s.page.getByTestId('approach-reason')).toContainText('The same idea, taught another way');
  s.w.check(); await s.ctx.close();

  const f = await open(browser, { approach: 'worked_example' });
  await f.page.goto(`/topics/${SQL}?chapter=ch-join`);
  await watchWorked(f.page);
  await expect(lesson(f.page)).toHaveAttribute('data-mission', 'we-sql-join-try', { timeout: 20000 });
  await opened(f.page, 'we-sql-join-try');
  await stuck(f.page, 2, 20);
  await expect(f.page.getByTestId('predict-chip-choice-again')).toHaveText('Show me again');
  await f.page.getByTestId('predict-chip-choice-again').click();
  await expect(lesson(f.page)).toHaveAttribute('data-mission', 'we-sql-join-show', { timeout: 15000 });
  await expect(lesson(f.page)).toHaveAttribute('data-chapter', 'we-sql-join');
  f.w.check(); await f.ctx.close();
});

// One idea in each of the other 10 topics: the help link opens that idea's chapter in the worked example.
const TOPICS = { 40: 'dbms_intro', 41: 'dbms_er', 43: 'dbms_normalization', 44: 'dbms_transactions', 45: 'ai_agents', 46: 'ai_search', 47: 'ai_informed', 48: 'ai_logic', 49: 'ai_bayes', 50: 'ai_ml' };
test('one idea in each of the other 10 topics: the help opens that chapter, taught step by step', async ({ browser }) => {
  const { ctx, page, w } = await open(browser, { approach: 'discovery' });
  for (const [id, key] of Object.entries(TOPICS)) {
    const ideas = content(`${key}_scene`).scene.chapters;
    const i = ideas.length - 1; // the last idea: never the place a lesson opens at
    const want = content(`${key}_approaches`).approaches.approaches.worked_example.chapters[i].id;
    await page.goto(`/topics/${id}?chapter=${ideas[i].id}&help=worked_example`);
    await expect(lesson(page), key).toHaveAttribute('data-chapter', want, { timeout: 30000 });
    await expect(lesson(page), key).toHaveAttribute('data-approach', 'worked_example');
    await expect(page.getByTestId('help-back'), key).toBeVisible();
  }
  w.check(); await ctx.close();
});

test('a recap: a link to one idea, on to another chapter, stuck there, "Try another way" and back: the recap is there, never an empty page', async ({ browser }) => {
  const SEARCH = 46; const u = await student(); const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } }); const page = await ctx.newPage();
  const w = watch(page); await signInAs(page, u); await page.addInitScript((k) => localStorage.setItem(k, '1'), `learnifyx.revision.${u.id}`); // exam revision is on
  await page.goto(`/topics/${SEARCH}?chapter=ch-search-ucs`); await expect(lesson(page)).toHaveAttribute('data-chapter', 'we-ch-search-ucs', { timeout: 30000 }); // a recap shows a linked idea as a worked example
  await page.getByTestId('chapter-menu').click(); await page.getByTestId('chapter-item-0').click(); await expect(lesson(page)).toHaveAttribute('data-chapter', 'we-ch-search-map');
  await watchWorked(page); await expect(lesson(page)).toHaveAttribute('data-mission', 'we-srch-map-3', { timeout: 15000 });
  await page.locator('[data-testid^="predict-chip-"]').first().click();
  const choice = page.getByTestId('predict-chip-choice-other');
  for (let i = 0; i < 6 && !(await choice.count()); i += 1) { await page.locator('[data-scene-id="node-G"]').first().click(); await choice.waitFor({ timeout: 6000 }).catch(() => {}); }
  await choice.click(); await expect(lesson(page)).toHaveAttribute('data-chapter', 'ch-search-map', { timeout: 15000 });
  await page.getByTestId('help-back').click(); await expect(page.getByTestId('help-back')).toHaveCount(0); await expect(lesson(page)).toHaveAttribute('data-approach', 'recap_drill', { timeout: 15000 });
  w.check(); await ctx.close();
});

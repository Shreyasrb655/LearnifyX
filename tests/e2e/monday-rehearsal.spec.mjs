// The parts of the Monday rehearsal (4 January 2027) that evaluation-design-demo.spec.mjs does not play: all six of the crew, a browser that
// is closed in the middle, what each level gets in a lesson, a student who has marks already, Steve, and less motion.
// Only with all three switches on: SUBJECT_EVALUATION, VITE_NEW_DESIGN, VITE_STORY_LESSONS.
import { test, expect } from '@playwright/test';
import { answersFor, closeDb, db, fromJson, student } from '../lib/users.mjs';
import { signInAs, watch } from './lib.mjs';
import { api } from '../lib/client.mjs';
import { solve } from '../../backend/src/subjectEvaluation/tasks.js';

test.skip(['SUBJECT_EVALUATION', 'VITE_NEW_DESIGN', 'VITE_STORY_LESSONS'].some((k) => process.env[k] !== 'on'), 'the three switches are not all on');
test.afterAll(closeDb); const SHOTS = process.env.EV_SHOTS;
const quiet = (c) => c.route(/ytimg\.com/, (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' }));
const open = async (browser, u, ctx = {}) => { const c = await browser.newContext({ viewport: { width: 1366, height: 768 }, ...ctx }); await quiet(c); const page = await c.newPage(); if (u) await signInAs(page, u); return { c, page, w: watch(page) }; };
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(900); await page.screenshot({ path: `${SHOTS}/r-${name}.png` }); } };
const row = async (u) => (await db().execute('SELECT * FROM subject_evaluations WHERE user_id = ? ORDER BY id DESC LIMIT 1', [u.id]))[0][0];
const R = ['right', 'right', 'right'];
/** A finished test through the server, with these marks: 'right', 'wrong' (two right, one wrong is Average) or 'unsure'. */
async function take(u, subject, marks) {
  const [[s]] = await db().execute("SELECT id FROM subjects WHERE name = ? AND branch = 'ISE' AND semester = 4", [subject]); let v = (await api('POST', `/subject-evaluation/subject/${s.id}/start`, { token: u.token })).json.data; const { seed } = await row(u);
  for (const t of marks) for (const m of t) { const a = solve(v.question.topic, v.question.no - 1, seed); const wrong = () => { if (typeof a === 'number') return a === 0 ? 5 : a - 5; if (!Array.isArray(a)) { const [k] = Object.keys(a); return { ...a, [k]: v.question.visual.zones.find((z) => z.id !== a[k]).id }; } return a.length > 1 ? a.slice(1) : null; }; const r = await api('POST', `/subject-evaluation/${v.id}/answer`, { token: u.token, body: m === 'unsure' ? { answered: v.answered, unsure: true } : { answered: v.answered, response: m === 'right' ? a : wrong() } }); expect(r.status, r.text).toBe(200); v = r.json.data; }
  return v;
}
const DBMS = 'Database Management Systems'; const AI = 'Introduction to Artificial Intelligence';

test('all six of the crew are there, cover their eyes at both password fields, and the typed text can be read', async ({ browser }) => {
  const { c, page, w } = await open(browser); await page.goto('/register'); await page.getByRole('button', { name: /Student/ }).first().click(); const crew = page.locator('.crew'); await expect(crew).toBeVisible(); const members = await crew.locator('canvas, img').count(); expect(members).toBeGreaterThanOrEqual(6);
  await page.getByLabel('First name').fill('Asha'); const pw = page.locator('input[autocomplete="new-password"]'); for (const i of [0, 1]) { await pw.nth(i).click(); await expect(crew).toHaveAttribute('data-hiding', 'true'); await page.getByLabel('First name').click(); await expect(crew).not.toHaveAttribute('data-hiding', 'true'); }
  const contrast = await page.getByLabel('First name').evaluate((e) => { const k = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); const rgb = (x) => { k.clearRect(0, 0, 1, 1); k.fillStyle = x; k.fillRect(0, 0, 1, 1); return [...k.getImageData(0, 0, 1, 1).data]; }; const L = (x) => { const [r, g, b] = x.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }; let p = e; while (p && rgb(getComputedStyle(p).backgroundColor)[3] < 250) p = p.parentElement; const a = L(rgb(getComputedStyle(e).color)); const b = L(rgb(p ? getComputedStyle(p).backgroundColor : '#fff')); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }); expect(contrast).toBeGreaterThanOrEqual(4.5); w.check(); await c.close();
});

test('the browser is closed in the middle of the evaluation: the next day it goes on at the same question, and after the end a reload shows the levels', async ({ browser }) => {
  const u = await student({ cleared: false }); const a = await open(browser, u); await a.page.goto('/assessments/evaluation'); await a.page.locator('.ev-subjects li', { hasText: DBMS }).getByRole('button', { name: 'Start the test' }).click(); await a.page.getByRole('button', { name: "I don't know this" }).click(); await a.page.getByRole('button', { name: 'Yes, next topic' }).click(); const top = a.page.locator('.ev-top'); await expect(top).toContainText('Topic 2 of 5'); const was = await top.innerText(); const ask = await a.page.locator('.ev h1, .ev h2').first().innerText(); const state = await a.c.storageState(); await a.c.close();
  const b = await open(browser, null, { storageState: state }); await b.page.goto('/'); await b.page.goto('/assessments/evaluation'); await b.page.getByRole('button', { name: 'Go on with the test' }).click(); await expect(b.page.locator('.ev-top')).toHaveText(was); expect(await b.page.locator('.ev h1, .ev h2').first().innerText()).toBe(ask); expect(fromJson((await row(u)).answers)).toHaveLength(1);
  await b.page.getByRole('button', { name: 'End the test now' }).click(); await b.page.getByRole('button', { name: 'Yes, end the test' }).click(); await expect(b.page.getByTestId('evaluation-levels').locator('li')).toHaveCount(5); await b.page.reload(); await b.page.getByRole('button', { name: 'See your levels' }).first().click(); await expect(b.page.getByTestId('evaluation-levels').locator('li')).toHaveCount(5); expect((await row(u)).status).toBe('completed'); b.w.check(); await b.c.close();
});

test('each level gets its own start in the lessons, and another topic shows another lesson', async ({ browser }) => {
  test.setTimeout(150000); const u = await student({ cleared: false }); await take(u, DBMS, [['unsure'], R, ['right', 'wrong', 'right'], ['unsure'], ['unsure']]); await take(u, AI, [['unsure'], R, ['unsure'], ['unsure'], ['unsure'], ['unsure']]); const { c, page, w } = await open(browser, u); const seen = {};
  for (const [name, topic] of [['strong', 'The Relational Model and ER Modelling'], ['average', 'SQL and Relational Algebra'], ['beginner', 'Normalization'], ['strong-ai', 'Problem Solving and Search']]) { const [[t]] = await db().execute("SELECT t.id FROM topics t JOIN subjects s ON s.id = t.subject_id WHERE t.name = ? AND s.branch = 'ISE' AND s.semester = 4", [topic]); await page.goto(`/topics/${t.id}`); const l = page.getByTestId('scene-lesson'); await expect(l).toBeVisible({ timeout: 20000 }); await expect(page.locator('body')).toContainText(topic); await page.waitForTimeout(800); seen[name] = await l.innerText(); await expect(page.locator('body')).not.toContainText(/\bnull\b|NaN|undefined/); await shot(page, `lesson-${name}`); }
  if (process.env.EV_TEXT) console.log(JSON.stringify(Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, v.slice(0, 420)])), null, 1));
  expect(seen.beginner).toMatch(/Worked example/i); expect(seen.strong).not.toMatch(/Worked example/i); expect(seen['strong-ai']).not.toMatch(/Worked example/i); expect(new Set(Object.values(seen)).size).toBe(4); w.check(); await c.close();
});

test('a student who has marks already: the evaluation changes no mark, XP or progress on the pages, and the questions bring no answer', async ({ browser }) => {
  const u = await student(); const t = (await api('POST', '/assessments/topic/42/start', { token: u.token })).json.data; const done = await api('POST', `/assessments/${t.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(t.questions, (_q, i) => i % 4 !== 0) } }); expect(done.status, done.text).toBe(200);
  const state = async () => JSON.stringify(await Promise.all([['assessment_attempts', 'id'], ['topic_mastery', 'topic_id'], ['user_rewards', 'user_id'], ['learner_profiles', 'topic_id']].map(async ([x, o]) => (await db().query(`SELECT * FROM ${x} WHERE user_id = ? ORDER BY ${o}`, [u.id]))[0]))); const before = await state();
  const { c, page, w } = await open(browser, u); const look = async () => { await page.goto('/progress'); await expect(page.getByRole('heading', { level: 1 })).toBeVisible(); await page.waitForLoadState('networkidle'); const text = await page.locator('main').innerText(); await page.goto('/dashboard'); const xp = await page.getByText(/^\d+ XP$/).first().innerText(); expect(xp).not.toBe('0 XP'); return `${text.replaceAll("Your level: Doesn't know it yet", 'No score yet')} ${xp}`; }; const was = await look();
  const sent = []; page.on('response', async (r) => { if (/subject-evaluation\/(subject\/)?\d+\/(start|answer)/.test(r.url())) sent.push(await r.text()); }); await page.goto('/assessments/evaluation'); await page.locator('.ev-subjects li', { hasText: DBMS }).getByRole('button', { name: 'Start the test' }).click(); await expect(page.locator('.ev-top')).toBeVisible(); await expect.poll(() => sent.length).toBe(1); expect(sent[0]).not.toMatch(/"(answer|answers|correct|solution|seed|mark|isRight)"\s*:/i); await page.getByRole('button', { name: 'End the test now' }).click(); await page.getByRole('button', { name: 'Yes, end the test' }).click(); await expect(page.getByTestId('evaluation-levels')).toBeVisible();
  expect(await look()).toBe(was); expect(was).toMatch(/Knowledge \d+/); expect(await state()).toBe(before); w.check(); await c.close();
});

test('Steve answers in a lesson that the evaluation opened', async ({ browser }) => {
  const u = await student({ cleared: false }); await take(u, DBMS, [['unsure'], ['unsure'], ['unsure'], ['unsure'], ['unsure']]); const { c, page, w } = await open(browser, u); await page.goto('/topics/42'); await expect(page.getByTestId('scene-lesson')).toBeVisible({ timeout: 20000 }); await page.getByTestId('ask-steve').first().click(); const box = page.getByLabel('Message Steve'); await box.fill('What is a tuple?'); await box.press('Enter'); await expect(page.getByText(/You said: What is a tuple\?/)).toBeVisible({ timeout: 15000 }); w.check(); await c.close();
});

test('with less motion: every page of the demo is there, with its picture, and nothing waits for an animation', async ({ browser }) => {
  const u = await student(); const { c, page, w } = await open(browser, u, { reducedMotion: 'reduce' });
  for (const [p, pic] of [['/', '.campus'], ['/dashboard', '.nd-hero'], ['/assessments/evaluation', '.ev-subjects'], ['/story/join', '.story .do button'], ['/story/search', '.story .do button'], ['/story/sort', '.story .do button']]) { await page.goto(p); await expect(page.locator(pic).first(), p).toBeVisible(); await expect(page.locator('h1, h2').first(), p).toBeVisible(); await page.waitForTimeout(500); await shot(page, `calm${p.replaceAll('/', '-')}`); } w.check(); await c.close();
});

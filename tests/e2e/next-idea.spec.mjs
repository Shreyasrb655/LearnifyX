// "What to do next", "Check yourself", and what a student finds in a lesson: on the page, for a student.
// The rules are in tests/unit/next-idea.test.mjs, what the database holds in tests/db/next-idea.test.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { BACKEND } from '../lib/env.mjs';
import { ok } from '../lib/client.mjs';
import { answersFor, closeDb, db, student } from '../lib/users.mjs';
import { cutOff, looksRight, signInAs, watch } from './lib.mjs';
test.afterAll(closeDb); test.setTimeout(150000);

const open = async (browser, u, width = 1366) => { const ctx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 768 }); const page = await ctx.newPage(); const w = watch(page, { allow: [/ERR_TUNNEL/] }); await signInAs(page, u); return { ctx, page, w }; };
const keyOf = async (id) => (await db().query('SELECT task_key FROM assessment_questions WHERE id = ?', [id]))[0][0].task_key;
/** An SQL topic test handed in, with every task right but this one. */
async function sqlTest(u, wrong) {
  const at = await ok('POST', '/assessments/topic/42/start', { token: u.token, body: { pool: 'visual' } });
  const keys = await Promise.all(at.questions.map((q) => keyOf(q.question_id)));
  return ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(at.questions, (i) => keys[i] !== wrong) } });
}
const fits = async (page, width) => { expect(await cutOff(page)).toEqual([]); expect(await looksRight(page, { touch: width < 768 })).toEqual([]); };
const lesson = (page) => page.getByTestId('scene-lesson');

for (const width of [390, 1366]) test(`after a topic test the page names the next idea, and the button opens the lesson there, ${width} px`, async ({ browser }) => {
  const u = await student(); const { ctx, page, w } = await open(browser, u, width);
  await page.goto('/assessments/topic/42'); await page.getByTestId('start-test').click();
  for (let i = 0; ; i += 1) { // an answer that runs and is wrong
    await page.getByTestId('sql-input').fill('SELECT name FROM employees WHERE id = 1'); await page.waitForTimeout(900);
    const next = page.getByRole('button', { name: /^Next/ }); if (!(await next.count()) || !(await next.isEnabled()) || i > 5) break; await next.click();
  }
  await page.getByTestId('submit-test').or(page.getByRole('button', { name: /Submit|Hand in|Finish/ })).first().click();
  const sure = page.getByTestId('submit-anyway'); if (await sure.isVisible().catch(() => false)) await sure.click();
  const box = page.getByTestId('next-steps'); await expect(box).toBeVisible({ timeout: 40000 });
  await expect(box).toHaveAttribute('data-idea', 'ch-filter'); await expect(page.getByTestId('idea-ch-tables')).toHaveAttribute('data-state', 'new');
  await fits(page, width);
  await page.getByTestId('next-go').click();
  await expect(page).toHaveURL(/\/topics\/42\?chapter=ch-filter$/); await expect(lesson(page)).toHaveAttribute('data-chapter', /(^|-)(ch-|sql-)filter$/);
  w.check(); await ctx.close();
});

test('two students, the same score, opposite mistakes: two different next ideas, on the page', async ({ browser }) => {
  for (const [wrong, idea] of [['sql-1', 'ch-filter'], ['sql-2', 'ch-join']]) {
    const u = await student(); expect((await sqlTest(u, wrong)).correct_count).toBe(2);
    const got = await ok('GET', '/personalise/topics/42/next', { token: u.token }); expect([got.next.kind, got.next.idea]).toEqual(['practise', idea]);
    const { ctx, page } = await open(browser, u); await page.goto(`/topics/42?chapter=${got.next.idea}`);
    await expect(page.getByTestId('chapter-menu')).toContainText(idea === 'ch-join' ? 'Ch 3/6' : 'Ch 2/6'); await ctx.close();
  }
});

for (const width of [390, 1366]) test(`a topic without a topic test: "Check yourself" is answered, saved, and names the idea that was missed, ${width} px`, async ({ browser }) => {
  const u = await student(); const { ctx, page, w } = await open(browser, u, width); await page.goto('/topics/44?check=1');
  await expect(page.getByTestId('check-bar')).toBeVisible(); await fits(page, width);
  const right = {};
  const [[{ approaches }]] = await db().query('SELECT approaches FROM lessons WHERE topic_id = 44'); const all = (typeof approaches === 'string' ? JSON.parse(approaches) : approaches).approaches.recap_drill.chapters.flatMap((c) => c.missions).flatMap((m) => m.questions ?? []);
  for (const q of all) right[q.id] = q.answer;
  const missed = all.find((q) => q.id === 'i1'); let done = false;
  await expect.poll(async () => {
    if (await page.getByTestId('topic-end').count()) return 'end';
    const go = page.getByTestId('drill-finish').or(page.getByTestId('next-chapter')).first(); if (await go.isVisible().catch(() => false)) { await go.click().catch(() => {}); return 'on'; }
    const id = await page.getByTestId('drill-card').getAttribute('data-question', { timeout: 500 }).catch(() => null);
    if (right[id]) {
      const wrong = id === 'i1' && !done; const chip = wrong ? missed.chips.find((c) => c.id !== missed.answer).id : right[id];
      const b = page.locator(`[data-question="${id}"] [data-testid="drill-chip-${chip}"]:enabled`); if (await b.count()) { if (await b.click({ timeout: 800 }).then(() => true, () => false)) done ||= wrong; }
    }
    return 'on';
  }, { timeout: 120000, intervals: [250] }).toBe('end');
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('learnifyx.scene.')))).toEqual([]); // a check is no lesson progress
  const box = page.getByTestId('next-steps'); await expect(box).toHaveAttribute('data-idea', 'ch-interleave'); await expect(page.getByTestId('idea-ch-acid')).toHaveAttribute('data-state', 'shown');
  await expect(page.getByTestId('next-reason')).toContainText('You missed a question on'); await fits(page, width);
  await page.getByTestId('recap-replay').click(); await expect(page.getByTestId('drill-card')).toHaveAttribute('data-question', all[0].id); await expect(page.getByTestId('drill-progress')).toContainText('0 of'); // "Check again" asks everything again
  await page.goto('/topics/44?chapter=ch-interleave'); await expect(page.getByTestId('check-bar')).toHaveCount(0); await expect(page.getByTestId('chapter-menu')).toContainText('Ch 2/3');
  w.check(); await ctx.close();
});

test('two students on one computer: each has a place of their own in the lesson', async ({ browser }) => {
  const [a, b] = [await student(), await student()]; const { ctx, page } = await open(browser, a);
  const xp = () => page.getByTestId('lesson-xp').innerText(); const as = (u) => page.evaluate(([t, d]) => { localStorage.setItem('token', t); if (d) localStorage.setItem('lx_device_id', d); }, [u.token, u.device_id ?? null]);
  await page.goto('/topics/42'); await page.locator('[data-scene-id="emp-row-1"]').click(); await expect.poll(xp).toBe('10'); // the first mission: tap a row
  await as(b); await page.goto('/topics/42'); await expect(lesson(page)).toBeVisible(); expect(await xp()).toBe('0');
  await as(a); await page.goto('/topics/42'); await expect.poll(xp).toBe('10'); await ctx.close();
});

test('a worked example: "Next step" pressed to the end leads to "Your turn", and the scene has every step of it', async ({ browser }) => {
  const u = await student(); const { ctx, page, w } = await open(browser, u); await page.goto('/topics/42');
  await page.getByTestId('approach-switch').click(); await page.getByTestId('approach-item-worked_example').click();
  const box = page.getByTestId('worked-player'); await expect(box).toBeVisible(); const n = Number(await box.getAttribute('data-beats'));
  await expect(box).toHaveAttribute('data-beat', '0');
  for (let i = 0; i < n; i += 1) await page.getByTestId('worked-next').click(); // faster than Steve
  await expect(page.getByTestId('worked-your-turn')).toBeVisible({ timeout: 3000 }); await expect(box).toHaveAttribute('data-done', 'true');
  await expect(page.locator('[data-scene-id="scene"], [data-testid="scene-area"]').first()).toContainText('points at'); // the last step: a foreign key followed
  await page.getByTestId('worked-your-turn').click(); await expect(lesson(page)).toHaveAttribute('data-step-kind', 'mission'); w.check(); await ctx.close();
});

test('a link to one idea in a topic the student is recapping shows that idea, and the recap is still there after it', async ({ browser }) => {
  const u = await student(); await ok('PUT', '/personalise/topics/42/approach', { token: u.token, body: { approach: 'recap_drill' } });
  const { ctx, page, w } = await open(browser, u); await page.goto('/topics/42?chapter=ch-join');
  await expect(lesson(page)).toHaveAttribute('data-approach', 'worked_example'); await expect(page.getByTestId('chapter-menu')).toContainText('Ch 3/6');
  await page.getByTestId('approach-switch').click(); const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/personalise/topics/42/approach')); await page.getByTestId('approach-item-recap_drill').click(); await saved;
  await expect(lesson(page)).toHaveAttribute('data-approach', 'recap_drill'); await expect(page).toHaveURL(/\/topics\/42$/);
  // Exam-revision mode is a recap too: turned on in a lesson that was opened at one idea, it must not stay there.
  await ok('PUT', '/personalise/topics/42/approach', { token: u.token, body: { approach: 'discovery' } }); await page.goto('/topics/42?chapter=ch-join'); await expect(lesson(page)).toHaveAttribute('data-approach', 'discovery');
  await page.getByTestId('approach-switch').click(); await page.getByTestId('revision-toggle').click();
  await expect(lesson(page)).toHaveAttribute('data-approach', 'recap_drill'); w.check(); await ctx.close();
});

test('no page offers a topic test for a topic that has none', async ({ browser }) => {
  const u = await student({ cleared: false }); const at = await ok('POST', '/assessments/evaluation/start', { token: u.token });
  await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(at.questions, () => false) } });
  const [rows] = await db().query("SELECT DISTINCT topic_id FROM assessment_questions WHERE qtype = 'task' AND is_active = 1 AND is_evaluation = 0 AND task_verified = 1"); const has = new Set(rows.map((r) => String(r.topic_id)));
  const res = await ok('GET', `/assessments/attempts/${at.attempt_id}`, { token: u.token }).catch(() => null);
  if (res) expect(res.topics_with_test.every((t) => has.has(String(t)))).toBe(true);
  const { ctx, page } = await open(browser, u);
  for (const t of [40, 42, 44, 50]) {
    await page.goto(`/topics/${t}?view=classic`); await page.waitForLoadState('networkidle');
    const n = await page.locator(`a[href="/assessments/topic/${t}"]`).count(); expect(n > 0, `topic ${t}`).toBe(has.has(String(t)));
  }
  await ctx.close();
});

// ---------- P2-01: one chapter finished is not the whole topic ----------
const NORM = async () => (await db().query("SELECT id FROM topics WHERE name = 'Normalization'"))[0][0].id;
const tap = (page, id) => page.locator(`[data-scene-id="${id}"]`).first().click();
const PLAY = {
  '1nf-1': ['cell-phones-A1', 'cell-phones-A3'], '1nf-2': ['split-btn'], '1nf-3': ['nf-key-order_id', 'nf-key-phone'], '1nf-4': ['chip:One', 'add-phone'],
  '3nf-1': ['nf3-row-T1', 'nf3-row-T2'], '3nf-2': ['arrow-usn-dept', 'arrow-dept-name'], '3nf-3': ['update-hod'], '3nf-4': ['chip:One', 'split-3nf'],
  '3nf-5': ['pick:3', 'rejoin-btn'], // Phase 4: join the 3NF tables again, added at the end of the chapter
  'bcnf-1': ['fd-key', 'fd-det'], 'bcnf-2': ['pick:yes', 'det-fd-det'], 'bcnf-3': ['pick:2', 'update-course'], 'bcnf-4': ['pick:3', 'split-bcnf'], 'bcnf-5': ['pick:no', 'add-row'],
};
/** Plays these missions of the discovery lesson with the mouse. */
async function play(page, missions) {
  for (const m of missions) {
    await expect(lesson(page)).toHaveAttribute('data-mission', m, { timeout: 20000 }); await expect(lesson(page)).toHaveAttribute('data-phase', 'mission');
    for (const x of PLAY[m]) if (x.startsWith('chip:')) await page.getByRole('button', { name: x.slice(5), exact: true }).first().click(); else if (x.startsWith('pick:')) await page.getByTestId(`predict-chip-${x.slice(5)}`).click(); else await tap(page, x);
  }
}
const third = ['3nf-1', '3nf-2', '3nf-3', '3nf-4', '3nf-5']; const first = ['1nf-1', '1nf-2', '1nf-3', '1nf-4'];
const record = (page, u, t) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), `learnifyx.scene.u${u.id}.${t}`);

for (const width of [390, 1366]) test(`P2-01: the last chapter, opened from "What to do next", finishes that chapter only, ${width} px`, async ({ browser }) => {
  const u = await student({ cleared: false }); const t = await NORM();
  const at = await ok('POST', '/assessments/evaluation/start', { token: u.token }); const keys = await Promise.all(at.questions.map((q) => keyOf(q.question_id))); expect(keys).toContain('norm-e2');
  await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(at.questions, (i) => keys[i] !== 'norm-e2') } });
  await ok('PUT', `/personalise/topics/${t}/approach`, { token: u.token, body: { approach: 'discovery' } });
  const got = await ok('GET', `/personalise/topics/${t}/next`, { token: u.token }); expect([got.next.kind, got.next.title]).toEqual(['practise', 'Third normal form']);
  const { ctx, page, w } = await open(browser, u, width); await page.goto(`/topics/${t}?chapter=${got.next.idea}`); await play(page, third.slice(0, 1));
  await expect(lesson(page)).toHaveAttribute('data-mission', '3nf-2', { timeout: 20000 }); await page.reload(); await play(page, third); // a refresh in the middle
  await expect(page.getByTestId('chapter-end')).toBeVisible({ timeout: 20000 }); await expect(page.getByTestId('topic-end')).toHaveCount(0);
  await expect(page.getByTestId('chapters-left')).toContainText('First normal form'); await expect(page.getByTestId('chapters-left')).toContainText('Second normal form'); await expect(page.getByTestId('next-chapter')).toContainText('First normal form'); await fits(page, width);
  // Leave, and open the topic again: not complete, and at the place the student had.
  await page.goto('/dashboard'); await page.goto(`/topics/${t}`); await expect(lesson(page)).toHaveAttribute('data-chapter', 'ch-1nf'); await expect(lesson(page)).toHaveAttribute('data-phase', 'mission');
  const p = await record(page, u, t); expect([p.chapters, p.chapter, p.finished, p.xp]).toEqual([['ch-3nf'], 0, undefined, 50]);
  const now = await ok('GET', `/personalise/topics/${t}/next`, { token: u.token }); expect(now.ideas.map((x) => x.state)[2]).toBe('practised');
  if (width > 1000) { // the first chapter, played on: the second is next, not the end; then another student on this computer
    await play(page, first); await expect(page.getByTestId('next-chapter')).toContainText('Second normal form', { timeout: 20000 }); await page.getByTestId('next-chapter').click(); await expect(lesson(page)).toHaveAttribute('data-chapter', 'ch-2nf');
    expect((await record(page, u, t)).chapters).toEqual(['ch-3nf', 'ch-1nf']); const b = await student(); await ok('PUT', `/personalise/topics/${t}/approach`, { token: b.token, body: { approach: 'discovery' } });
    const as = (x) => page.evaluate(([k, d]) => { localStorage.setItem('token', k); if (d) localStorage.setItem('lx_device_id', d); }, [x.token, x.device_id ?? null]);
    await as(b); await page.goto(`/topics/${t}`); await expect(lesson(page)).toHaveAttribute('data-chapter', 'ch-1nf'); await expect(page.getByTestId('lesson-xp')).toHaveText('0');
    await as(u); await page.goto(`/topics/${t}`); await expect(lesson(page)).toHaveAttribute('data-chapter', 'ch-2nf'); await expect(page.getByTestId('lesson-xp')).toHaveText('90');
  }
  w.check(); await ctx.close();
});

/** The Normalization lesson in discovery, and put(record): what this browser remembers of it. */
async function withRecord(browser) {
  const u = await student(); const t = await NORM(); await ok('PUT', `/personalise/topics/${t}/approach`, { token: u.token, body: { approach: 'discovery' } });
  const { ctx, page, w } = await open(browser, u); await page.goto('/dashboard');
  // A record as an older page saved it: the Phase 4 decision about BCNF (kept under key#later) was not made for it yet.
  const put = (done, over = {}) => page.evaluate(([k, v]) => { localStorage.removeItem(`${k}#later`); localStorage.setItem(k, JSON.stringify(v)); }, [`learnifyx.scene.u${u.id}.${t}`, { chapter: 2, mission: 0, done, concepts: [], xp: done.length * 10, finished: true, maxChapter: 2, ...over }]);
  return { u, t, ctx, page, w, put };
}
const second = ['2nf-1', '2nf-2', '2nf-3', '2nf-4'];
// Phase 4: BCNF, the fourth chapter. A student who had not finished the three old chapters before it needs it too.
const bcnf = ['bcnf-1', 'bcnf-2', 'bcnf-3', 'bcnf-4', 'bcnf-5'];

test('P2-01: an old record counts what was done, not its "finished"; a check and an unknown chapter change nothing', async ({ browser }) => {
  const { u, t, ctx, page, w, put } = await withRecord(browser);
  await put(third); await page.goto(`/topics/${t}`); await expect(lesson(page)).toHaveAttribute('data-chapter', 'ch-1nf'); await expect(lesson(page)).toHaveAttribute('data-phase', 'mission');
  await put([...first, ...second, ...third]); await page.goto(`/topics/${t}`); await expect(page.getByTestId('topic-end')).toBeVisible();
  const before = await record(page, u, t); expect(before.chapters).toEqual(['ch-1nf', 'ch-2nf', 'ch-3nf']);
  await page.goto(`/topics/${t}?check=1`); await expect(page.getByTestId('check-bar')).toBeVisible(); expect(await record(page, u, t)).toEqual(before);
  await page.goto(`/topics/${t}?chapter=no-such`); await expect(page.getByTestId('topic-end')).toBeVisible(); w.check(); await ctx.close();
});

// XP: 10 a step. 1NF 4, 2NF 4, 3NF 5: 130; with BCNF's 5: 180.
const end = async (page, xp = '+130') => { await expect(page.getByTestId('topic-end')).toBeVisible({ timeout: 20000 }); await expect(page.getByTestId('recap-xp')).toHaveText(xp); };

test('P2-01: the last missing chapter completes the topic; played again from the menu it gives no XP twice', async ({ browser }) => {
  const { t, ctx, page, w, put } = await withRecord(browser);
  await put([...first, ...second], { finished: false }); await page.goto(`/topics/${t}?chapter=ch-3nf`); await play(page, third);
  await expect(page.getByTestId('next-chapter')).toContainText('Boyce-Codd normal form', { timeout: 20000 }); await page.getByTestId('next-chapter').click(); await play(page, bcnf); await end(page, '+180');
  await page.getByTestId('chapter-menu').click(); await page.getByTestId('chapter-item-2').click(); await expect(lesson(page)).toHaveAttribute('data-phase', 'mission'); await play(page, third); await end(page, '+180');
  w.check(); await ctx.close();
});

test('P2-01: Replay after the end goes on with the second chapter and takes nothing away', async ({ browser }) => {
  const { u, t, ctx, page, w, put } = await withRecord(browser); await put([...first, ...second, ...third]); await page.goto(`/topics/${t}`); await end(page);
  await page.getByTestId('recap-replay').click(); await play(page, first); await expect(page.getByTestId('next-chapter')).toContainText('Second normal form', { timeout: 20000 }); await expect(page.getByTestId('lesson-xp')).toHaveText('130');
  expect((await record(page, u, t)).chapters).toEqual(['ch-1nf', 'ch-2nf', 'ch-3nf']); w.check(); await ctx.close();
});

test('a refresh after going on from a linked chapter opens the chapter the student is in, not the link again; Back and Forward keep the place', async ({ browser }) => {
  const { u, t, ctx, page, w } = await withRecord(browser); await page.goto(`/topics/${t}?chapter=ch-3nf`); await play(page, third.slice(0, 1)); await expect(lesson(page)).toHaveAttribute('data-mission', '3nf-2', { timeout: 20000 });
  await page.goBack(); await expect(page).toHaveURL(/dashboard/); await page.goForward(); await expect(lesson(page)).toHaveAttribute('data-chapter', 'ch-3nf', { timeout: 20000 }); await play(page, third);
  await page.getByTestId('next-chapter').click({ timeout: 20000 }); await play(page, first.slice(0, 2)); await expect(lesson(page)).toHaveAttribute('data-mission', '1nf-3', { timeout: 20000 });
  await page.reload(); await expect(lesson(page)).toHaveAttribute('data-chapter', 'ch-1nf', { timeout: 20000 }); await expect(page).toHaveURL(new RegExp(`/topics/${t}$`));
  const p = await record(page, u, t); expect([p.chapters, p.xp]).toEqual([['ch-3nf'], 70]); w.check(); await ctx.close();
});

test('the same lesson in two tabs: a chapter finished in one is not lost by the other', async ({ browser }) => {
  const { u, t, ctx, page, w } = await withRecord(browser); await page.goto(`/topics/${t}`); const two = await ctx.newPage(); await two.goto(`/topics/${t}?chapter=ch-3nf`);
  await play(page, first); await expect(page.getByTestId('chapter-end')).toBeVisible({ timeout: 20000 }); await play(two, third); await expect(two.getByTestId('chapter-end')).toBeVisible({ timeout: 20000 });
  const p = await record(page, u, t); expect([[...p.chapters].sort(), p.xp]).toEqual([['ch-1nf', 'ch-3nf'], 90]); await two.reload(); await expect(two.getByTestId('lesson-xp')).toHaveText('90'); w.check(); await ctx.close();
});

test('another way of teaching, chosen after going on from a linked chapter, opens at its own place, not at the link again', async ({ browser }) => {
  const { t, ctx, page, w } = await withRecord(browser); await page.goto(`/topics/${t}?chapter=ch-3nf`); await expect(lesson(page)).toHaveAttribute('data-chapter', 'ch-3nf');
  await page.getByTestId('chapter-menu').click(); await page.getByTestId('chapter-item-0').click(); await expect(lesson(page)).toHaveAttribute('data-chapter', 'ch-1nf');
  await page.getByTestId('approach-switch').click(); await page.getByTestId('approach-item-story').click();
  await expect(lesson(page)).toHaveAttribute('data-approach', 'story'); await expect(lesson(page)).toHaveAttribute('data-chapter', 'st-ch-1nf'); w.check(); await ctx.close();
});

// ---------- P2-06 and P2-07: what is done is decided in one place, also when a chapter is left in the middle and in two tabs ----------
/** Normalization, problem first: chapters 1 and 2 done, and the third opened. */
async function problemFirst(browser, { width = 1366, more = {} } = {}) {
  const u = await student(); const t = await NORM(); await ok('PUT', `/personalise/topics/${t}/approach`, { token: u.token, body: { approach: 'problem_first' } });
  const { ctx, page, w } = await open(browser, u, width); await page.goto('/dashboard'); const key = `learnifyx.scene.u${u.id}.${t}.problem_first`;
  // Phase 4: BCNF was done earlier, from a link, so 3NF is the one chapter missing.
  await page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [key, { chapter: 2, mission: 0, done: ['pf-1nf-4', 'pf-1nf-3', 'pf-2nf-4', 'pf-2nf-3'], chapters: ['pf-ch-1nf', 'pf-ch-2nf', 'pf-ch-bcnf'], concepts: [], xp: 40, maxChapter: 3, ...more }]);
  await page.goto(`/topics/${t}`); await expect(lesson(page)).toHaveAttribute('data-chapter', 'pf-ch-3nf');
  const read = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key); return { u, t, ctx, page, w, read };
}
const at = (page, mission, phase) => expect.poll(() => lesson(page).evaluate((e) => `${e.dataset.mission} ${e.dataset.phase}`), { timeout: 20000 }).toBe(`${mission} ${phase}`);
const chip = (page, id) => page.getByTestId(`predict-chip-${id}`).click();
const goTo = async (page, i, chapter) => { await page.getByTestId('chapter-menu').click(); await page.getByTestId(`chapter-item-${i}`).click(); await expect(lesson(page)).toHaveAttribute('data-chapter', chapter); };
/** The two steps added to the end of the problem-first 3NF chapter in Phase 4: join the tables again, then the staff table. */
const later = async (page) => { await at(page, 'pf-3nf-5', 'mission'); await chip(page, '3'); await tap(page, 'rejoin-btn'); await at(page, 'pf-tr-3nf', 'mission'); await chip(page, '3'); for (const r of ['X1', 'X3', 'X4']) await tap(page, `nf3-row-${r}`); };
const completed = async (u) => (await db().query("SELECT mission_id, COUNT(*) AS n FROM mission_events WHERE user_id = ? AND outcome = 'completed' GROUP BY mission_id", [u.id]))[0].map((r) => `${r.mission_id}:${r.n}`).sort();

for (const width of [390, 1366]) test(`P2-06: a "why?" that is not answered waits, wherever the student goes meanwhile, ${width} px`, async ({ browser }) => {
  const { u, t, ctx, page, w, read } = await problemFirst(browser, { width });
  await at(page, 'pf-3nf-4', 'mission'); await chip(page, 'one'); await tap(page, 'split-3nf'); await at(page, 'pf-3nf-4', 'why');
  await goTo(page, 0, 'pf-ch-1nf'); await goTo(page, 2, 'pf-ch-3nf'); await at(page, 'pf-3nf-4', 'why'); // the one in the middle of the chapter
  await chip(page, 'why-b'); await at(page, 'pf-3nf-3', 'mission'); await chip(page, 'two'); await tap(page, 'update-hod'); await at(page, 'pf-3nf-3', 'why');
  for (const i of [0, 1]) { await goTo(page, i, ['pf-ch-1nf', 'pf-ch-2nf'][i]); await goTo(page, 2, 'pf-ch-3nf'); await at(page, 'pf-3nf-3', 'why'); } // the last one
  await expect(page.getByTestId('next-chapter')).toHaveCount(0); expect((await read()).chapters).toEqual(['pf-ch-1nf', 'pf-ch-2nf', 'pf-ch-bcnf']); await fits(page, width);
  await chip(page, 'why-a'); await later(page); await expect(page.getByTestId('topic-end')).toBeVisible({ timeout: 20000 });
  const p = await read(); expect([p.chapters, p.xp]).toEqual([['pf-ch-1nf', 'pf-ch-2nf', 'pf-ch-bcnf', 'pf-ch-3nf'], 80]); expect(await completed(u)).toEqual(['pf-3nf-3:1', 'pf-3nf-4:1', 'pf-3nf-5:1', 'pf-tr-3nf:1']);
  await page.goto(`/topics/${t}`); await expect(page.getByTestId('topic-end')).toBeVisible(); w.check(); await ctx.close();
});

test('P2-06: a chapter left while Steve still praises the last step is done; left before the "why?" comes, the question waits; a refresh starts the chapter again', async ({ browser }) => {
  const { ctx, page, w, read } = await problemFirst(browser);
  await chip(page, 'one'); await tap(page, 'split-3nf'); await at(page, 'pf-3nf-4', 'celebrate'); await goTo(page, 0, 'pf-ch-1nf'); await goTo(page, 2, 'pf-ch-3nf'); await at(page, 'pf-3nf-4', 'why');
  await chip(page, 'why-a'); await goTo(page, 0, 'pf-ch-1nf'); await goTo(page, 2, 'pf-ch-3nf'); await at(page, 'pf-3nf-3', 'mission'); // answered: the theory that is not needed stays skipped
  await chip(page, 'two'); await tap(page, 'update-hod'); await at(page, 'pf-3nf-3', 'why'); await page.reload(); await at(page, 'pf-3nf-4', 'mission'); expect((await read()).chapters).toHaveLength(3);
  await chip(page, 'one'); await tap(page, 'split-3nf'); await at(page, 'pf-3nf-4', 'why'); await chip(page, 'why-a'); await at(page, 'pf-3nf-3', 'mission'); await chip(page, 'two'); await tap(page, 'update-hod'); await at(page, 'pf-3nf-3', 'why');
  await chip(page, 'why-a'); await later(page); await at(page, 'pf-tr-3nf', 'celebrate'); await goTo(page, 0, 'pf-ch-1nf'); const p = await read(); expect([p.chapters.length, p.xp]).toEqual([4, 80]); w.check(); await ctx.close(); // the last step done, and left before the end screen
  const d = await withRecord(browser); await d.put([...second, ...third, ...bcnf], { finished: undefined, chapters: ['ch-2nf', 'ch-3nf', 'ch-bcnf'], chapter: 0 }); await d.page.goto(`/topics/${d.t}`); await play(d.page, first); await at(d.page, '1nf-4', 'celebrate');
  await d.page.goto('/dashboard'); expect((await record(d.page, d.u, d.t)).chapters.sort()).toEqual(['ch-1nf', 'ch-2nf', 'ch-3nf', 'ch-bcnf']); await d.page.goto(`/topics/${d.t}`); await end(d.page, '+180'); await d.ctx.close();
});

test('P2-07: what another tab finishes counts here at once, without a refresh and without disturbing the student', async ({ browser }) => {
  const { u, t, ctx, page, w } = await withRecord(browser); await page.goto(`/topics/${t}`); const two = await ctx.newPage(); await two.goto(`/topics/${t}?chapter=ch-3nf`);
  await play(page, first); await expect(page.getByTestId('chapter-end')).toBeVisible({ timeout: 20000 }); await page.getByTestId('next-chapter').click(); await expect(lesson(page)).toHaveAttribute('data-chapter', 'ch-2nf'); await at(page, '2nf-1', 'mission'); const id = await page.evaluate(() => { window.__same = document.querySelector('[data-testid="scene-lesson"]'); return document.querySelector('[data-testid="scene-lesson"]').dataset.mission; });
  await play(two, third); await expect(two.getByTestId('chapters-left')).toHaveText(/Still to do in this topic: Second normal form, Boyce-Codd normal form$/, { timeout: 20000 }); await expect(two.getByTestId('lesson-xp')).toHaveText('90');
  await expect(page.getByTestId('lesson-xp')).toHaveText('90'); await at(page, id, 'mission'); expect(await page.evaluate(() => window.__same?.isConnected)).toBe(true); // the same page, the same step
  await page.evaluate(([k, all]) => { const p = JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify({ ...p, chapters: [...p.chapters, 'ch-2nf', 'ch-bcnf'], done: [...p.done, ...all] })); }, [`learnifyx.scene.u${u.id}.${t}`, [...second, ...bcnf]]); // the second chapter and BCNF as well
  await expect(two.getByTestId('topic-end')).toBeVisible({ timeout: 20000 }); await expect(two.getByTestId('recap-xp')).toHaveText('+180'); // it waited at "Next chapter"
  w.check(); await ctx.close();
});

test('P2-07: a tab that only hears the other one does not write its own place over it: a refresh opens the chapter the student works in', async ({ browser }) => {
  const { u, t, ctx, page, w, put } = await withRecord(browser); await put([], { finished: undefined, chapters: [], chapter: 0 }); await page.goto(`/topics/${t}`); await expect(lesson(page)).toHaveAttribute('data-chapter', 'ch-1nf'); // open, and not used
  const two = await ctx.newPage(); await two.goto(`/topics/${t}`); await goTo(two, 2, 'ch-3nf'); await play(two, third.slice(0, 1)); await at(two, '3nf-2', 'mission');
  await expect(page.getByTestId('lesson-xp')).toHaveText('10'); await page.waitForTimeout(500); expect((await record(two, u, t)).chapter).toBe(2); // the idle tab has heard it
  await two.reload(); await expect(lesson(two)).toHaveAttribute('data-chapter', 'ch-3nf'); await expect(two.getByTestId('lesson-xp')).toHaveText('10');
  await play(page, first.slice(0, 1)); await at(page, '1nf-2', 'mission'); const p = await record(page, u, t); expect([p.chapter, [...p.done].sort(), p.xp]).toEqual([0, ['1nf-1', '3nf-1'], 20]); w.check(); await ctx.close(); // working here again: this tab's place
});

/** Steve's own opening line of a step (steve.start in the content) is on the screen. It comes a moment after the step, and would take the place of a line said before it. */
const START = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(BACKEND, 'scripts/content/ise4_dbms_normalization_scene.json'), 'utf8')).topics[0].scene.chapters.flatMap((c) => c.missions).map((m) => [m.id, m.steve.start]));
const opened = (page, mission) => { expect(START[mission]).toBeTruthy(); return expect(page.getByTestId('steve-caption').filter({ hasText: START[mission] }).first()).toBeAttached({ timeout: 15000 }); };

test('3NF: "Split" pressed before the HOD change, or while Steve still praises the step before, never blocks the step', async ({ browser }) => {
  const { u, t, ctx, page, w } = await withRecord(browser); await page.goto(`/topics/${t}?chapter=ch-3nf`); await play(page, ['3nf-1', '3nf-2']);
  await tap(page, 'split-3nf'); await at(page, '3nf-3', 'mission'); // too soon: pressed during the praise
  await opened(page, '3nf-3'); await tap(page, 'split-3nf'); await expect(page.getByTestId('steve-caption').filter({ hasText: 'change the HOD first' }).first()).toBeAttached({ timeout: 15000 }); await at(page, '3nf-3', 'mission');
  await tap(page, 'update-hod'); await at(page, '3nf-4', 'mission'); await play(page, ['3nf-4']);
  const p = await record(page, u, t); expect(p.done).toEqual(expect.arrayContaining(['3nf-1', '3nf-2', '3nf-3', '3nf-4'])); w.check(); await ctx.close();
});

for (const [k, support] of [[30, 'full'], [55, 'guided']]) test(`3NF worked example, ${support}: "Split" pressed in the moment after "Your turn" does not reach the student's own step`, async ({ browser }) => {
  const u = await student(); const t = await NORM();
  await db().query('INSERT INTO topic_mastery (user_id, topic_id, state, mastery_score) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE state = VALUES(state), mastery_score = VALUES(mastery_score)', [u.id, t, 'weak', k]);
  const { ctx, page, w } = await open(browser, u); await page.goto(`/topics/${t}?chapter=ch-3nf`); const scene = (id) => page.locator(`[data-scene-id="${id}"]`);
  await expect(lesson(page)).toHaveAttribute('data-approach', 'worked_example', { timeout: 30000 }); await expect(lesson(page)).toHaveAttribute('data-support', support); await at(page, 'we-ch-3nf-show', 'mission');
  const turn = page.getByTestId('worked-your-turn'); while (!(await turn.count())) { await page.getByTestId('worked-next').click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(150); }
  // "Your turn", and "Split" as soon as Steve's step is over: less than 0.7 seconds, too short for a test that waits between two clicks.
  const phase = await page.evaluate(() => new Promise((done) => {
    const root = document.querySelector('[data-testid="scene-lesson"]'); document.querySelector('[data-testid="worked-your-turn"]').click();
    const look = () => { if (root.dataset.phase === 'mission') { requestAnimationFrame(look); return; } const now = root.dataset.phase; document.querySelector('[data-scene-id="split-3nf"]').click(); done(now); }; look();
  }));
  expect(phase).toBe('celebrate'); await at(page, 'we-3nf-3', 'mission'); await expect(scene('split-3nf-result')).toHaveCount(0); await expect(scene('nf3-row-T1')).toBeVisible();
  await chip(page, 'two'); await tap(page, 'update-hod'); await at(page, 'we-3nf-4', 'mission'); w.check(); await ctx.close(); // the step can be finished
});

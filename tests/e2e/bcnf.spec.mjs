// Phase 4: BCNF, the fourth chapter of Normalization, added after students had finished the topic. On the page, for a student.
// The rule (sceneProgress.js): a record from before BCNF whose three old chapters are all done keeps "finished", with a saved note that
// BCNF was added later for it; every other record needs BCNF. Rules by hand: tests/unit/scene-progress.test.mjs, the scene: scene.test.mjs.
import { test, expect } from '@playwright/test';
import { ok } from '../lib/client.mjs';
import { closeDb, db, student } from '../lib/users.mjs';
import { cutOff, looksRight, signInAs, watch } from './lib.mjs';
test.afterAll(closeDb); test.setTimeout(180000);

const NORM = async () => (await db().query("SELECT id FROM topics WHERE name = 'Normalization'"))[0][0].id;
const lesson = (page) => page.getByTestId('scene-lesson');
const tap = (page, id) => page.locator(`[data-scene-id="${id}"]`).first().click();
const fits = async (page, width) => { expect(await cutOff(page)).toEqual([]); expect(await looksRight(page, { touch: width < 768 })).toEqual([]); };
const says = (page, text) => expect(page.getByTestId('steve-caption').filter({ hasText: text }).first()).toBeAttached({ timeout: 15000 });
// pick:<id> answers the step's prediction first.
const PLAY = {
  '3nf-1': ['nf3-row-T1', 'nf3-row-T2'], '3nf-2': ['arrow-usn-dept', 'arrow-dept-name'], '3nf-3': ['update-hod'], '3nf-4': ['chip:One', 'split-3nf'], '3nf-5': ['pick:3', 'rejoin-btn'],
  'bcnf-1': ['fd-key', 'fd-det'], 'bcnf-2': ['pick:yes', 'det-fd-det'], 'bcnf-3': ['pick:2', 'update-course'], 'bcnf-4': ['pick:3', 'split-bcnf'], 'bcnf-5': ['pick:no', 'add-row'],
};
async function play(page, missions) {
  for (const m of missions) {
    await expect(lesson(page)).toHaveAttribute('data-mission', m, { timeout: 20000 }); await expect(lesson(page)).toHaveAttribute('data-phase', 'mission');
    for (const x of PLAY[m]) {
      if (x.startsWith('chip:')) await page.getByRole('button', { name: x.slice(5), exact: true }).first().click();
      else if (x.startsWith('pick:')) await page.getByTestId(`predict-chip-${x.slice(5)}`).click();
      else await tap(page, x);
    }
  }
}
const first = ['1nf-1', '1nf-2', '1nf-3', '1nf-4']; const second = ['2nf-1', '2nf-2', '2nf-3', '2nf-4'];
const thirdOld = ['3nf-1', '3nf-2', '3nf-3', '3nf-4']; const third = [...thirdOld, '3nf-5'];
const bcnf = ['bcnf-1', 'bcnf-2', 'bcnf-3', 'bcnf-4', 'bcnf-5'];

/** A student in the Normalization lesson (discovery), with this record in the browser (as an older version of the page saved it). */
async function withRecord(browser, record, width = 1366) {
  const u = await student(); const t = await NORM(); await ok('PUT', `/personalise/topics/${t}/approach`, { token: u.token, body: { approach: 'discovery' } });
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 768 }); const page = await ctx.newPage();
  const w = watch(page, { allow: [/ERR_TUNNEL/] }); await signInAs(page, u); await page.goto('/dashboard');
  const key = `learnifyx.scene.u${u.id}.${t}`;
  if (record) await page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [key, { mission: 0, concepts: [], xp: record.done.length * 10, ...record }]);
  const read = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  return { u, t, ctx, page, w, read };
}
const menu = async (page, i, id) => { await page.getByTestId('chapter-menu').click(); await page.getByTestId(`chapter-item-${i}`).click(); await expect(lesson(page)).toHaveAttribute('data-chapter', id); };

test('BCNF: a student who finished Normalization before BCNF stays finished; BCNF opened and left halfway changes nothing; finished, it counts once', async ({ browser }) => {
  // Saved by the page before Phase 4: three chapters, 12 steps (3NF had 4 then), 120 XP, no stamp.
  const { t, ctx, page, w, read } = await withRecord(browser, { chapter: 2, maxChapter: 2, done: [...first, ...second, ...thirdOld], chapters: ['ch-1nf', 'ch-2nf', 'ch-3nf'] });
  await page.goto(`/topics/${t}`); await expect(page.getByTestId('topic-end')).toBeVisible({ timeout: 20000 });
  let p = await read(); expect([p.stamp, p.later, p.xp]).toEqual([1, ['ch-bcnf'], 120]);
  await menu(page, 3, 'ch-bcnf'); await play(page, bcnf.slice(0, 2)); await expect(lesson(page)).toHaveAttribute('data-mission', 'bcnf-3', { timeout: 20000 });
  await page.goto('/dashboard'); await page.goto(`/topics/${t}`); await expect(page.getByTestId('topic-end')).toBeVisible({ timeout: 20000 }); // left halfway: still finished
  p = await read(); expect([p.chapters, p.later, p.xp]).toEqual([['ch-1nf', 'ch-2nf', 'ch-3nf'], ['ch-bcnf'], 140]);
  await menu(page, 3, 'ch-bcnf'); await play(page, bcnf); await expect(page.getByTestId('topic-end')).toBeVisible({ timeout: 20000 });
  p = await read(); expect([p.chapters, p.xp]).toEqual([['ch-1nf', 'ch-2nf', 'ch-3nf', 'ch-bcnf'], 170]); // 120 + the 5 BCNF steps once
  await menu(page, 3, 'ch-bcnf'); await play(page, bcnf); await expect(page.getByTestId('topic-end')).toBeVisible({ timeout: 20000 });
  expect((await read()).xp).toBe(170); w.check(); await ctx.close(); // played again: no XP twice
});

test('BCNF: an old record with two chapters needs 3NF and BCNF; a new student after three chapters is not finished, and "Next chapter" opens BCNF', async ({ browser }) => {
  const old = await withRecord(browser, { chapter: 1, maxChapter: 1, done: [...first, ...second], chapters: ['ch-1nf', 'ch-2nf'] });
  await old.page.goto(`/topics/${old.t}`); await expect(lesson(old.page)).toHaveAttribute('data-chapter', 'ch-3nf', { timeout: 20000 });
  expect((await old.read()).later).toEqual([]); await old.ctx.close();
  // A new student (the record of the new page has the stamp): 1NF and 2NF done, then 3NF from a link.
  const { t, ctx, page, w, read } = await withRecord(browser, { chapter: 1, maxChapter: 1, done: [...first, ...second], chapters: ['ch-1nf', 'ch-2nf'], stamp: 1, later: [] });
  await page.goto(`/topics/${t}?chapter=ch-3nf`); await play(page, third);
  await expect(page.getByTestId('chapter-end')).toBeVisible({ timeout: 20000 }); await expect(page.getByTestId('topic-end')).toHaveCount(0);
  await expect(page.getByTestId('chapters-left')).toHaveText(/Still to do in this topic: Boyce-Codd normal form$/);
  await expect(page.getByTestId('next-chapter')).toContainText('Boyce-Codd normal form'); await page.getByTestId('next-chapter').click();
  await expect(lesson(page)).toHaveAttribute('data-chapter', 'ch-bcnf'); await play(page, bcnf);
  await expect(page.getByTestId('topic-end')).toBeVisible({ timeout: 20000 }); await expect(page.getByTestId('recap-xp')).toHaveText('+180'); // 8 + 5 + 5 steps
  expect((await read()).chapters).toEqual(['ch-1nf', 'ch-2nf', 'ch-3nf', 'ch-bcnf']); w.check(); await ctx.close();
});

test('BCNF: stuck three times on the same arrow, "Show me every step" opens BCNF as a worked example', async ({ browser }) => {
  const { t, ctx, page, w } = await withRecord(browser, { chapter: 3, maxChapter: 3, done: [...first, ...second, ...third], chapters: ['ch-1nf', 'ch-2nf', 'ch-3nf'], stamp: 1, later: [] });
  await page.goto(`/topics/${t}`); await expect(lesson(page)).toHaveAttribute('data-mission', 'bcnf-1', { timeout: 30000 });
  await says(page, 'This table is in 3NF');
  await tap(page, 'fd-wrong'); await says(page, 'DBMS has two instructors');
  await tap(page, 'fd-wrong'); await expect(page.getByTestId('ghost-hand')).toBeVisible({ timeout: 20000 }); await expect(page.getByTestId('ghost-hand')).toBeHidden({ timeout: 20000 });
  await tap(page, 'fd-wrong'); await expect(page.getByTestId('predict-chip-choice-simpler')).toHaveText('Show me every step', { timeout: 20000 });
  await page.getByTestId('predict-chip-choice-simpler').click();
  await expect(lesson(page)).toHaveAttribute('data-approach', 'worked_example', { timeout: 15000 }); await expect(lesson(page)).toHaveAttribute('data-chapter', 'we-ch-bcnf');
  await expect(page.getByTestId('chapter-objective')).toContainText('determinant that is not a key'); w.check(); await ctx.close();
});

for (const width of [360, 390, 1366]) test(`BCNF: the five steps, the split and the lost dependency fit on the screen, ${width} px`, async ({ browser }) => {
  const { t, ctx, page, w } = await withRecord(browser, { chapter: 3, maxChapter: 3, done: [...first, ...second, ...third], chapters: ['ch-1nf', 'ch-2nf', 'ch-3nf'], stamp: 1, later: [] }, width);
  await page.goto(`/topics/${t}`); await expect(lesson(page)).toHaveAttribute('data-mission', 'bcnf-1', { timeout: 30000 }); await fits(page, width);
  await play(page, bcnf.slice(0, 4)); await expect(lesson(page)).toHaveAttribute('data-mission', 'bcnf-5', { timeout: 20000 }); await fits(page, width);
  await play(page, ['bcnf-5']); await expect(page.locator('[data-scene-id="bcnf-lost"]')).toContainText('Asha has DBMS with Dr. Rao and Dr. Sen'); await fits(page, width);
  w.check(); await ctx.close();
});

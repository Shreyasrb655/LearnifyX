// Phase 6, step 3.3: the same three chapters (3NF, SQL ORDER BY, logic) with every control pressed twice, with reduced motion, from the
// keyboard only, and with another chapter opened in the middle of a run. Each time: the chapter reaches its end, every step is saved
// once and paid once, and the page fits. A press that is too early: early-moves.spec.mjs. All lessons: tests/lessons.
import { test, expect } from '@playwright/test';
import { ok } from '../lib/client.mjs';
import { closeDb, db, student } from '../lib/users.mjs';
import { cutOff, looksRight, signInAs, watch } from './lib.mjs';
test.afterAll(closeDb); test.setTimeout(150000);

// chip:<name> is Steve's question with a button of that name, pick:<id> a prediction, anything else a part of the scene.
const CHAPTERS = {
  '3NF': { topic: 43, chapter: 'ch-3nf', own: 2, other: 0, steps: { '3nf-1': ['nf3-row-T1', 'nf3-row-T2'], '3nf-2': ['arrow-usn-dept', 'arrow-dept-name'], '3nf-3': ['update-hod'], '3nf-4': ['chip:One', 'split-3nf'], '3nf-5': ['pick:3', 'rejoin-btn'] }, leave: ['3nf-4', 'split-3nf'] },
  'SQL ORDER BY': { topic: 42, chapter: 'ch-order', own: 5, other: 0, steps: { 'order-1': ['play-btn'], 'order-2': ['FROM', 'WHERE', 'GROUP-BY', 'HAVING', 'SELECT', 'ORDER-BY'].map((c) => `clause-${c}`), 'order-3': ['sort-desc'], 'order-4': ['pick:yes', 'alias-order'], 'order-5': ['pick:no', 'alias-where'], 'order-6': ['pick:research', 'limit-btn', 'play-btn'] }, leave: ['order-1', 'play-btn'] },
  logic: { topic: 48, chapter: 'ch-logic-props', own: 0, other: 1, steps: { 'logic-1': ['obj-a', 'obj-a'], 'logic-2': ['tool-shape', 'obj-b', 'tool-color', 'obj-b'], 'logic-3': ['tool-size', 'obj-c'], 'logic-4': ['pick:green', 'obj-d', 'obj-d'], 'logic-rows': ['pick:tf', 'guess-tf-f', 'guess-ff-t', 'guess-ft-t', 'guess-tt-t', 'switch-q', 'switch-p', 'switch-q'] }, leave: ['logic-2', 'tool-shape'] },
};
const lesson = (page) => page.getByTestId('scene-lesson');
const target = (page, m) => (m.startsWith('chip:') ? page.getByRole('button', { name: m.slice(5), exact: true }).first() : m.startsWith('pick:') ? page.getByTestId(`predict-chip-${m.slice(5)}`) : page.locator(`[data-scene-id="${m}"]`).first());
const place = (page) => lesson(page).evaluate((e) => `${e.dataset.mission} ${e.dataset.phase}`);
const at = (page, mission) => expect.poll(() => place(page), { timeout: 30000 }).toBe(`${mission} mission`);
const key = (u, topic) => `learnifyx.scene.u${u.id}.${topic}`;

async function open(browser, c, width, options = {}) {
  const u = await student(); await ok('PUT', `/personalise/topics/${c.topic}/approach`, { token: u.token, body: { approach: 'discovery' } });
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 768, ...options }); const page = await ctx.newPage();
  const w = watch(page, { allow: [/ERR_TUNNEL/] }); await signInAs(page, u);
  await page.goto(`/topics/${c.topic}?chapter=${c.chapter}`); await expect(lesson(page)).toHaveAttribute('data-chapter', c.chapter, { timeout: 30000 });
  /** The chapter is at its end: every step saved once on the server, once in the record, paid once. */
  const finished = async () => {
    await expect(page.getByTestId('chapter-end').or(page.getByTestId('topic-end')).first()).toBeVisible({ timeout: 40000 }); const steps = Object.keys(c.steps);
    const mine = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key(u, c.topic)); expect([...mine.done].sort()).toEqual([...steps].sort()); expect(mine.xp).toBe(10 * steps.length);
    const saved = async () => (await db().query("SELECT mission_id, COUNT(*) AS n FROM mission_events WHERE user_id = ? AND outcome = 'completed' GROUP BY mission_id", [u.id]))[0].map((r) => `${r.mission_id}:${r.n}`).sort();
    await expect.poll(saved).toEqual(steps.map((s) => `${s}:1`).sort());
    expect(await cutOff(page)).toEqual([]); expect(await looksRight(page, { touch: width < 768 })).toEqual([]); w.check(); await ctx.close();
  };
  return { u, page, finished };
}
/** Plays the chapter, or some of its steps, each move with `press`. */
async function play(page, c, press, steps = Object.keys(c.steps)) { for (const s of steps) { await at(page, s); for (const m of c.steps[s]) await press(m); } }
/** To a control with the Tab key alone, as a student without a mouse: a control Tab does not reach is a fault. */
async function tabTo(page, loc) {
  await expect(loc).toBeVisible({ timeout: 15000 }); await expect(loc).toBeEnabled();
  for (let i = 0; i < 200; i += 1) { if (await loc.evaluate((e) => e === document.activeElement || (e.contains(document.activeElement) && document.activeElement.matches('button, [role=button], input')), null, { timeout: 5000 }).catch(() => false)) return; await page.keyboard.press('Tab'); }
  throw new Error(`Tab does not reach ${loc}`);
}

for (const width of [390, 1366]) for (const [name, c] of Object.entries(CHAPTERS)) {
  test(`${name}, every control tapped twice at once: each step counts once, ${width} px`, async ({ browser }) => {
    const { page, finished } = await open(browser, c, width);
    for (const [step, moves] of Object.entries(c.steps)) {
      await at(page, step);
      // Two taps with nothing in between. The second may meet a step that is already done, or a guess that is given: then there is nothing to tap.
      for (const m of moves) { if (await place(page) !== `${step} mission`) break; const t = target(page, m); if (m.includes(':') && !(await t.isVisible())) await t.waitFor({ timeout: 15000 }); await t.evaluate((e) => { e.click(); e.click(); }); }
      // Two taps on a switch are off again: the student looks and taps once.
      for (let i = 0; i < 3 && await page.waitForTimeout(400).then(() => place(page)) === `${step} mission`; i += 1) for (const m of moves.filter((x) => !x.includes(':'))) { if (await place(page) !== `${step} mission`) break; const t = target(page, m); if (await t.isVisible() && await t.isEnabled()) await t.click(); }
    }
    await finished();
  });

  test(`${name} with reduced motion: played to its end, nothing moves for long, ${width} px`, async ({ browser }) => {
    const { page, finished } = await open(browser, c, width, { reducedMotion: 'reduce' });
    await play(page, c, (m) => target(page, m).click());
    // With reduced motion a label may still fade in and out; nothing may slide, grow or go round and round.
    const long = await page.evaluate(() => document.getAnimations().filter((a) => { const t = a.effect?.getComputedTiming(); const props = new Set((a.effect?.getKeyframes() ?? []).flatMap((k) => Object.keys(k))); return a.playState === 'running' && (t.endTime === Infinity || (t.duration > 400 && ['transform', 'translate', 'scale', 'rotate', 'left', 'top', 'width', 'height'].some((p) => props.has(p)))); }).map((a) => `${a.animationName ?? a.transitionProperty ?? 'script'} on ${a.effect.target?.outerHTML?.slice(0, 160)}`)); expect(long).toEqual([]);
    await finished();
  });

  test(`${name} from the keyboard only, ${width} px`, async ({ browser }) => {
    const { page, finished } = await open(browser, c, width);
    let n = 0; await play(page, c, async (m) => { await tabTo(page, target(page, m)); await page.keyboard.press((n += 1) % 2 ? 'Enter' : 'Space'); });
    await finished();
  });

  test(`${name}, another chapter opened in the middle of a run: that chapter is not touched, and this one goes on, ${width} px`, async ({ browser }) => {
    const { u, page, finished } = await open(browser, c, width); const [leave, last] = c.leave; const steps = Object.keys(c.steps); const from = steps.indexOf(leave);
    // The other chapter is open to this student, as after an earlier visit.
    await page.evaluate((k) => { const p = JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify({ ...p, maxChapter: 9 })); }, key(u, c.topic)); await page.reload(); await expect(lesson(page)).toHaveAttribute('data-chapter', c.chapter);
    await play(page, c, (m) => target(page, m).click(), steps.slice(0, from)); await at(page, leave);
    for (const m of c.steps[leave]) { await target(page, m).click(); if (m === last) break; }
    const own = await lesson(page).evaluate((e) => e.dataset.chapter);
    await page.getByTestId('chapter-menu').click(); await page.getByTestId(`chapter-item-${c.other}`).click(); await expect(lesson(page)).not.toHaveAttribute('data-chapter', own);
    const there = await place(page); await page.waitForTimeout(6000); expect(await place(page), 'the run that was left does not move the other chapter').toBe(there); // longer than the longest run of these three
    await page.getByTestId('chapter-menu').click(); await page.getByTestId(`chapter-item-${c.own}`).click(); await expect(lesson(page)).toHaveAttribute('data-chapter', c.chapter);
    // Where the student left: this step again, or the next one when it was done.
    await expect.poll(() => place(page), { timeout: 30000 }).toMatch(/ mission$/); const now = (await place(page)).split(' ')[0]; expect([leave, steps[from + 1]]).toContain(now);
    await play(page, c, async (m) => { const t = target(page, m); if (m.includes(':')) await t.waitFor({ timeout: 8000 }).catch(() => {}); /* the question may be answered already */ if (!m.includes(':') || await t.isVisible()) await t.click(); }, steps.slice(steps.indexOf(now)));
    await finished();
  });
}

// ---------- a press in the moment between two steps with different scenes ----------
test('a slow phone: a tap on the old scene while the next one is on its way does nothing, and breaks nothing', async ({ browser }) => {
  const u = await student(); await ok('PUT', '/personalise/topics/42/approach', { token: u.token, body: { approach: 'recap_drill' } });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }); const page = await ctx.newPage(); const w = watch(page, { allow: [/ERR_TUNNEL/] }); await signInAs(page, u);
  await page.addInitScript(() => { window.setImmediate = (f) => setTimeout(f, 150); }); // React draws a new step 150 ms late, as on a busy phone
  await page.goto('/topics/42'); await expect(lesson(page)).toHaveAttribute('data-mission', 'rd-sql-sum-tables', { timeout: 30000 });
  await page.evaluate(() => { window.taps = 0; setInterval(() => { const row = document.querySelector('[data-scene-id="emp-row-1"]'); if (row && document.querySelector('[data-testid="scene-lesson"]').dataset.phase !== 'mission') { window.taps += 1; row.click(); } }, 20); });
  await expect.poll(async () => { for (const id of ['summary-done', 'summary-next']) { const b = page.getByTestId(id); if (await b.isVisible().catch(() => false)) { await b.click({ timeout: 1000 }).catch(() => {}); break; } } return lesson(page).getAttribute('data-mission'); }, { timeout: 60000 }).toBe('rd-sql-sum-filter');
  expect(await page.evaluate(() => window.taps)).toBeGreaterThan(3);
  await expect(page.locator('[data-scene-id="emp-row-1"]').or(page.getByTestId('summary-next')).or(page.getByTestId('summary-done')).first()).toBeVisible();
  w.check(); await ctx.close();
});

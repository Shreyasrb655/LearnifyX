// Phase 4 corrections, on the page: a student who does not press the buttons in the intended order. A move that is too early waits, a wrong
// query does not finish the step, an answer is not said before the guess, and Steve describes what is on the screen.
// The rules by hand: frontend/src/components/scene/scene.test.mjs; every step from every state: approach/reachable.test.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { BACKEND } from '../lib/env.mjs';
import { ok } from '../lib/client.mjs';
import { closeDb, db, student } from '../lib/users.mjs';
import { cutOff, looksRight, signInAs, watch } from './lib.mjs';
test.afterAll(closeDb); test.setTimeout(180000);

const lesson = (page) => page.getByTestId('scene-lesson');
const part = (page, id) => page.locator(`[data-scene-id="${id}"]`).first();
const says = (page, text) => expect(page.getByTestId('steve-caption').filter({ hasText: text }).first()).toBeAttached({ timeout: 15000 });
const at = async (page, mission, phase = 'mission') => { await expect(lesson(page)).toHaveAttribute('data-mission', mission, { timeout: 30000 }); await expect(lesson(page)).toHaveAttribute('data-phase', phase, { timeout: 30000 }); };
/** Steve's own opening line of a step (steve.start in the content) is on the screen: it comes a moment after the step (after the guess, where there is one), and would take the place of a "Not yet" said before it. */
const START = Object.fromEntries(['dbms_normalization', 'dbms_sql'].flatMap((f) => JSON.parse(fs.readFileSync(path.join(BACKEND, 'scripts/content', `ise4_${f}_scene.json`), 'utf8')).topics[0].scene.chapters.flatMap((c) => c.missions).map((m) => [m.id, m.steve.start])));
const opened = async (page, mission) => { expect(START[mission]).toBeTruthy(); await says(page, START[mission]); };
const fits = async (page, width) => { expect(await cutOff(page)).toEqual([]); expect(await looksRight(page, { touch: width < 768 })).toEqual([]); };
/** pick:<id> answers the prediction, tick:<id> presses the bar at that mark, anything else is a button of the scene. */
async function press(page, ...moves) {
  for (const m of moves) {
    if (m.startsWith('pick:')) await page.getByTestId(`predict-chip-${m.slice(5)}`).click();
    else if (m.startsWith('tick:')) { const el = part(page, m.slice(5)); await el.scrollIntoViewIfNeeded(); const b = await el.boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }
    else await part(page, m).click();
  }
}
async function open(browser, topic, chapter, width) {
  const u = await student(); const [[row]] = await db().query('SELECT id FROM topics WHERE name = ?', [topic]);
  await ok('PUT', `/personalise/topics/${row.id}/approach`, { token: u.token, body: { approach: 'discovery' } });
  const ctx = await browser.newContext({ viewport: { width, height: width < 768 ? 844 : 768 }, hasTouch: width < 768 }); const page = await ctx.newPage();
  const w = watch(page, { allow: [/ERR_TUNNEL/] }); await signInAs(page, u); await page.goto(`/topics/${row.id}?chapter=${chapter}`); await expect(lesson(page)).toHaveAttribute('data-chapter', chapter, { timeout: 30000 });
  const xp = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k))?.xp, `learnifyx.scene.u${u.id}.${row.id}`);
  return { page, xp, end: async () => { await fits(page, width); w.check(); await ctx.close(); } };
}

for (const width of [390, 1366]) {
  test(`P4-01: BCNF, "Split" and the later buttons pressed too early wait, and the chapter is finished without a refresh, ${width} px`, async ({ browser }) => {
    const { page, xp, end } = await open(browser, 'Normalization', 'ch-bcnf', width);
    await at(page, 'bcnf-1'); await opened(page, 'bcnf-1'); await press(page, 'split-bcnf'); await says(page, 'find the two true arrows first'); await press(page, 'fd-key', 'fd-det');
    await press(page, 'update-course'); // while Steve still praises the step before: it does not use up a later step
    await at(page, 'bcnf-2'); await press(page, 'pick:yes'); await opened(page, 'bcnf-2'); await press(page, 'split-bcnf'); await says(page, 'determinant that is not a key first'); await press(page, 'det-fd-det');
    await at(page, 'bcnf-3'); await press(page, 'pick:2'); await opened(page, 'bcnf-3'); await press(page, 'split-bcnf'); await says(page, 'change the course first'); await at(page, 'bcnf-3'); await expect(part(page, 'split-bcnf-result')).toHaveCount(0);
    await press(page, 'split-bcnf', 'split-bcnf', 'update-course'); await at(page, 'bcnf-4'); await press(page, 'pick:3', 'split-bcnf');
    await at(page, 'bcnf-5'); await press(page, 'pick:no', 'add-row'); await expect(part(page, 'bcnf-lost')).toContainText('Asha has DBMS with Dr. Rao and Dr. Sen');
    await expect(page.getByTestId('chapter-end')).toBeVisible({ timeout: 30000 }); expect(await xp()).toBe(50); await end();
  });

  test(`P4-02: LIMIT 1 with ASC keeps Engineering and does not finish the step; DESC and a new run do, ${width} px`, async ({ browser }) => {
    const { page, xp, end } = await open(browser, 'SQL and Relational Algebra', 'ch-order', width);
    await at(page, 'order-1'); await opened(page, 'order-1'); await press(page, 'limit-btn'); await says(page, 'Leave LIMIT off for now'); await press(page, 'play-btn');
    await at(page, 'order-2'); await press(page, ...['FROM', 'WHERE', 'GROUP-BY', 'HAVING', 'SELECT', 'ORDER-BY'].map((c) => `clause-${c}`));
    await at(page, 'order-3'); await press(page, 'sort-desc'); await at(page, 'order-4'); await press(page, 'pick:yes', 'alias-order'); await at(page, 'order-5'); await press(page, 'pick:no', 'alias-where');
    await at(page, 'order-6'); await press(page, 'pick:research', 'sort-asc', 'limit-btn', 'play-btn'); await says(page, 'LIMIT 1 kept Engineering (56,500)');
    await at(page, 'order-6'); await expect(part(page, 'stage-panel')).toContainText('Engineering'); await expect(part(page, 'stage-panel')).not.toContainText('Research');
    await press(page, 'sort-desc'); await expect(part(page, 'stage-panel')).toContainText('Press play'); await at(page, 'order-6'); // the run from before does not answer for the changed query
    await press(page, 'play-btn'); await expect(page.getByTestId('chapter-end')).toBeVisible({ timeout: 40000 }); expect(await xp()).toBe(60); await end();
  });
}

test('P4-04: the truth table does not give a row away when an object is changed by hand', async ({ browser }) => {
  const { page, end } = await open(browser, 'Knowledge Representation and Logic', 'ch-logic-props', 390);
  await at(page, 'logic-1'); await press(page, 'obj-a', 'obj-a'); await at(page, 'logic-2'); await press(page, 'tool-shape', 'obj-b', 'tool-color', 'obj-b');
  await at(page, 'logic-3'); await press(page, 'tool-size', 'obj-c'); await at(page, 'logic-4'); await press(page, 'pick:green', 'obj-d', 'obj-d');
  await at(page, 'logic-rows'); await press(page, 'pick:tf', 'tool-size', 'obj-c'); await says(page, 'c is now big'); await says(page, 'Guess this row before you see it');
  await expect(page.getByTestId('steve-caption').filter({ hasText: /s3 turned/ })).toHaveCount(0); await expect(part(page, 'light-s3')).not.toContainText(/true|false/i);
  for (const [row, value] of [['tf', 'f'], ['ff', 't'], ['ft', 't'], ['tt', 't']]) await press(page, `guess-${row}-${value}`);
  await expect(part(page, 'light-s3')).toContainText(/false/i); await press(page, 'switch-q', 'switch-p', 'switch-q');
  await expect(page.getByTestId('chapter-end')).toBeVisible({ timeout: 30000 }); await end();
});

test('P4-05: MIN without LEFT JOIN has no Marketing and does not finish the step; with it, Marketing is NULL', async ({ browser }) => {
  const { page, end } = await open(browser, 'SQL and Relational Algebra', 'ch-agg', 1366);
  await at(page, 'agg-1'); await press(page, 'agg-sum'); await expect(part(page, 'sql-select')).toHaveText(/SELECT SUM\(e\.salary\)$/); await press(page, 'agg-sum', 'group-btn');
  await at(page, 'agg-2'); await press(page, 'pick:research', 'agg-avg'); await at(page, 'agg-3'); await press(page, 'tick:htick-50000'); await at(page, 'agg-4'); await press(page, 'pick:no', 'where-avg-btn');
  await at(page, 'agg-5'); await press(page, 'pick:research', 'tick:htick-60000'); await expect(lesson(page)).toHaveAttribute('data-mission', 'agg-5'); await press(page, 'having-thumb'); await page.keyboard.press('PageDown');
  await at(page, 'agg-6'); await press(page, 'pick:one-zero', 'count-star', 'count-col');
  await at(page, 'agg-7'); await press(page, 'pick:engineering', 'left-join-btn', 'agg-min'); await says(page, 'Marketing is not in the result at all'); await at(page, 'agg-7'); await expect(part(page, 'bin-40')).toHaveCount(0);
  await press(page, 'left-join-btn'); await expect(page.getByTestId('chapter-end')).toBeVisible({ timeout: 30000 }); await expect(page.locator('[data-scene-id^="value-"]').filter({ hasText: 'NULL' })).toHaveCount(1); await end();
});

test('agents: every price shows its own scores, and the step asks for 1 point', async ({ browser }) => {
  const { page, end } = await open(browser, 'Intelligent Agents', 'ch-agent-reflex', 390);
  await at(page, 'agent-5'); await press(page, 'btn-step', 'btn-step', 'btn-step', 'btn-step'); await at(page, 'agent-6'); await press(page, 'btn-run20', 'btn-run20');
  await at(page, 'agent-7'); await press(page, 'agent-random', 'btn-run100', 'btn-run20'); await at(page, 'agent-8'); await press(page, 'pick:no', 'btn-run100');
  await at(page, 'agent-cost'); await press(page, 'pick:random');
  for (const [cost, reflex, random] of [[2, -44, -32], [3, -76, -53], [0, 20, 10]]) {
    await press(page, `cost-${cost}`); await expect(part(page, 'score-reflex')).toContainText(String(reflex)); await expect(part(page, 'score-random')).toContainText(String(random)); await at(page, 'agent-cost');
  }
  await press(page, 'cost-1'); await expect(part(page, 'score-random')).toContainText('-11'); await expect(page.getByTestId('chapter-end')).toBeVisible({ timeout: 30000 }); await end();
});

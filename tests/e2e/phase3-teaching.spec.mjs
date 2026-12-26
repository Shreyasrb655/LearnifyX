// Phase 3 adaptive teaching on the page: the support level each student gets, the chapter objective, "Not sure yet",
// and the help ladder (the same mistake twice: reason and a shown step; a third time: the choice).
// The rules are in frontend/src/components/scene/approach/{assist,teach}.test.mjs; the content in approach.test.mjs.
import { test, expect } from '@playwright/test';
import { ok } from '../lib/client.mjs';
import { closeDb, db, student } from '../lib/users.mjs';
import { signInAs, watch } from './lib.mjs';
test.afterAll(closeDb); test.setTimeout(90000);

const lesson = (page) => page.getByTestId('scene-lesson');
// What Steve says in the lesson (the scene's own caption: the page may show other Steve bubbles, such as the video pick).
const says = (page, text) => expect(page.getByTestId('steve-caption').filter({ hasText: text }).first()).toBeAttached({ timeout: 15000 });
async function open(browser, u) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } }); const page = await ctx.newPage();
  const w = watch(page); await signInAs(page, u); return { ctx, page, w };
}
/** A student whose knowledge on this topic is k (a topic score, which the rules read when nothing newer is known). */
async function withKnowledge(topic, k) {
  const u = await student();
  await db().query('INSERT INTO topic_mastery (user_id, topic_id, state, mastery_score) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE state = VALUES(state), mastery_score = VALUES(mastery_score)',
    [u.id, topic, k < 62 ? 'weak' : k < 80 ? 'developing' : 'strong', k]);
  return u;
}

const INFORMED = 47;
for (const [k, approach, support] of [[30, 'worked_example', 'full'], [55, 'worked_example', 'guided'], [85, 'problem_first', 'challenge']]) {
  test(`knowledge ${k}: ${approach} with ${support} support, and the chapter states its objective`, async ({ browser }) => {
    const u = await withKnowledge(INFORMED, k);
    const { ctx, page, w } = await open(browser, u);
    await page.goto(`/topics/${INFORMED}`);
    await expect(lesson(page)).toHaveAttribute('data-approach', approach, { timeout: 30000 });
    await expect(lesson(page)).toHaveAttribute('data-support', support);
    await expect(page.getByTestId('chapter-objective')).toContainText('Work out f = g + h and pick the cell A* expands next.');
    if (k === 85) { // problem first asks first: "Not sure yet" is there, and it is not a mistake
      await page.getByTestId('predict-chip-unsure').click();
      await says(page, "That's honest");
      await expect(lesson(page)).toHaveAttribute('data-detour', '');
    }
    w.check(); await ctx.close();
  });
}

test('the same mistake twice gets the reason and a shown move; a third time, the choice of how to go on', async ({ browser }) => {
  const SEARCH = 46;
  const u = await student(); await ok('PUT', `/personalise/topics/${SEARCH}/approach`, { token: u.token, body: { approach: 'discovery' } });
  const { ctx, page, w } = await open(browser, u);
  await page.goto(`/topics/${SEARCH}`);
  await expect(lesson(page)).toHaveAttribute('data-mission', 'srch-map-1', { timeout: 30000 });
  await says(page, 'Tap every state');
  const g = page.locator('[data-scene-id="node-G"]').first();
  await g.click(); // G is not one road from S
  await says(page, 'more than one road from S');
  await g.click(); await g.click(); // dropped, then the same mistake again
  await says(page, /Follow each road that leaves S|Watch my hand/);
  await expect(page.getByTestId('ghost-hand')).toBeVisible({ timeout: 20000 });
  await g.click(); await g.click(); // a third time
  await expect(page.getByTestId('predict-chip-choice-retry')).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId('predict-chip-choice-simpler')).toHaveText('Show me every step');
  await page.getByTestId('predict-chip-choice-retry').click();
  await says(page, 'Okay, your turn.');
  // Nothing was marked right: the mission is still open, and the student solves it.
  await expect(lesson(page)).toHaveAttribute('data-mission', 'srch-map-1');
  w.check(); await ctx.close();
});

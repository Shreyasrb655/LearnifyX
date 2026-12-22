// The search task in the browser: the path ends at the goal, Undo and Reset still work, an older draft with
// extra nodes opens and can be undone, and the corrected answer is graded as right. The teacher's step view
// shows an extra step as the first mistake, and still opens steps saved before the grading fix.
import { test, expect } from '@playwright/test';
import { ok } from '../lib/client.mjs';
import { classTest } from '../lib/live.mjs';
import { admin, answersFor, closeDb, db, rightAnswer, student } from '../lib/users.mjs';
import { answer, closePopups } from './steps.mjs';
import { signInAs, watch } from './lib.mjs';

test.afterAll(closeDb);

const ENDED = 'Your path has reached the goal. Use Undo to change it.';
const go = async (page, i) => { await page.locator(`[data-q-dot="${i}"]`).click(); await expect(page.getByTestId('eval-runner')).toHaveAttribute('data-index', String(i)); };
const tap = async (page, ids) => { for (const id of ids) await page.locator(`[data-node="${id}"]`).click(); };
const path = (page) => page.getByTestId('search-phase').getByText(/^Path so far:/);
const reopen = async (page) => {
  await page.reload();
  await page.getByTestId('start-test').or(page.getByTestId('eval-runner')).first().waitFor();
  if (await page.getByTestId('start-test').isVisible().catch(() => false)) await page.getByTestId('start-test').click();
  await expect(page.getByTestId('eval-runner')).toBeVisible();
};

for (const [name, use] of [['computer', {}], ['phone', { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } }]]) {
  test.describe(name, () => {
    test.use(use);
    test(`search path: ends at the goal, Undo, Reset, an old draft and a corrected answer (${name})`, async ({ page }) => {
      test.setTimeout(120000);
      const w = watch(page);
      const u = await student({ cleared: false });
      await signInAs(page, u);
      const at = await ok('POST', '/assessments/evaluation/start', { token: u.token });
      const [first, second] = at.questions.map((q, i) => (q.presentation?.task === 'search_order' ? i : -1)).filter((i) => i >= 0);
      const [k1, k2] = [await rightAnswer(at.questions[first].question_id), await rightAnswer(at.questions[second].question_id)];
      await page.goto('/assessments/evaluation');
      await page.getByTestId('start-test').click();
      await go(page, first);

      // expand to the goal, then tap the path: after the goal every tap is ignored, with a neutral note
      await tap(page, k1.expand);
      await expect(page.getByTestId('search-phase')).toContainText('Step 2');
      await expect(page.getByTestId('search-path-ended')).toHaveCount(0);
      await tap(page, k1.path);
      await expect(page.getByTestId('search-path-ended')).toHaveText(ENDED);
      await tap(page, k1.expand.filter((id) => !k1.path.includes(id)));
      await expect(path(page)).toHaveText(`Path so far: ${k1.path.join(' → ')}`);

      // a goal tapped too early gets the same note (it does not say the path is wrong); Undo opens it again
      const goal = k1.path.at(-1);
      await page.getByTestId('task-undo').click();
      await expect(page.getByTestId('search-path-ended')).toHaveCount(0);
      for (let n = k1.path.length - 1; n > 1; n -= 1) await page.getByTestId('task-undo').click();
      await tap(page, [goal]);
      await expect(path(page)).toHaveText(`Path so far: ${k1.path[0]} → ${goal}`);
      await expect(page.getByTestId('search-path-ended')).toHaveText(ENDED);
      await page.getByTestId('task-undo').click();
      // from the keyboard
      const next = page.locator(`[data-node="${k1.path[1]}"]`);
      await next.focus(); await next.press('Enter');
      await expect(path(page)).toHaveText(`Path so far: ${k1.path.slice(0, 2).join(' → ')}`);

      // Reset starts over
      await page.getByTestId('task-reset').click();
      await expect(page.getByTestId('search-phase')).toContainText('Step 1');
      await expect(page.getByTestId('search-expanded')).toContainText('None yet');
      await tap(page, k1.expand); await tap(page, k1.path);

      // a draft saved before the fix, with two nodes after the goal: it opens as saved and can be undone
      const key = `learnifyx.assessment.${at.attempt_id}`;
      await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), key)).toContain('search_order');
      const extras = k2.expand.filter((id) => !k2.path.includes(id)).slice(0, 2);
      await page.evaluate(([k, id, response]) => {
        const d = JSON.parse(localStorage.getItem(k)); d.answers[id] = response; localStorage.setItem(k, JSON.stringify(d));
      }, [key, at.questions[second].question_id, { ...k2, path: [...k2.path, ...extras] }]);
      await reopen(page);
      await go(page, first);
      await expect(path(page)).toHaveText(`Path so far: ${k1.path.join(' → ')}`);
      await go(page, second);
      await expect(path(page)).toHaveText(`Path so far: ${[...k2.path, ...extras].join(' → ')}`);
      await expect(page.getByTestId('search-path-ended')).toHaveText(ENDED);
      await page.getByTestId('task-undo').click();
      await expect(path(page)).toHaveText(`Path so far: ${[...k2.path, extras[0]].join(' → ')}`);
      if (name === 'computer') { // corrected here; the phone hands it in with one node too many
        await page.getByTestId('task-undo').click();
        await expect(path(page)).toHaveText(`Path so far: ${k2.path.join(' → ')}`);
      }

      // hand in and read the result, also after a reload
      for (const i of at.questions.keys()) if (i !== first && i !== second) { await go(page, i); await answer(page); }
      await page.getByTestId('finish-now').or(page.getByTestId('submit-test')).first().click();
      const anyway = page.getByRole('button', { name: /Submit anyway/ });
      if (await anyway.isVisible({ timeout: 2000 }).catch(() => false)) await anyway.click();
      const review = page.getByTestId('evaluation-review');
      await expect(review).toBeVisible({ timeout: 30000 });
      await closePopups(page);
      const item = (i) => review.locator(`[data-review-q="${at.questions[i].question_id}"]`);
      await expect(item(first)).toHaveAttribute('data-review-correct', 'true');
      await expect(item(second)).toHaveAttribute('data-review-correct', String(name === 'computer'));
      if (name === 'phone') {
        await item(second).getByRole('button').first().click();
        const n = k2.expand.length + k2.path.length;
        await expect(item(second)).toContainText(`Partly right (${Math.round((100 * n) / (n + 1))}%)`);
      }
      w.check();
    });
  });
}

test('the teacher’s step view: an extra step is the first mistake; steps saved before the fix still open', async ({ page }) => {
  const a = await admin(); const s = await student();
  const ct = await classTest(a, { subject_id: 411, topic_ids: [45, 46], task_count: 6 });
  const at = await ok('POST', `/class-tests/${ct.id}/join`, { token: s.token });
  const answers = await answersFor(at.questions);
  for (const r of answers) { if (r.response.path) r.response.path.push('A'); else r.response.actions.push('Forward'); }
  await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: s.token, body: { answers } });
  // the first task as the old grader saved it: full marks and a mistake after the last listed step, or none
  const [[old]] = await db().execute('SELECT id, rubric FROM assessment_answers WHERE attempt_id = ? AND position = 0', [at.attempt_id]);
  const r = typeof old.rubric === 'string' ? JSON.parse(old.rubric) : old.rubric;
  const steps = r.steps.filter((x) => x.ok);
  await db().execute('UPDATE assessment_answers SET partial_score = 1, rubric = ? WHERE id = ?', [JSON.stringify({ steps, first_mistake: steps.length + 1, counted: steps.length, of: steps.length }), old.id]);
  const w = watch(page);
  await signInAs(page, a);
  await page.goto(`/admin/class-tests/${ct.id}`);
  await page.locator('[data-action="trace"]').first().click();
  const tasks = page.getByTestId('trace-dialog').locator('> ol > li');
  await expect(tasks).toHaveCount(6);
  await expect(tasks.nth(0)).toContainText('100% of the marks');
  await expect(tasks.nth(0)).not.toContainText('first mistake');
  for (let i = 1; i < 6; i += 1) {
    await expect(tasks.nth(i)).toContainText(/Extra (path node|step) \d+ \(not needed\) \(student: (A|Forward)\) · first mistake/);
    await expect(tasks.nth(i)).not.toContainText('100% of the marks');
  }
  await db().execute('UPDATE assessment_answers SET partial_score = 0.9 WHERE id = ?', [old.id]);
  w.check();
});

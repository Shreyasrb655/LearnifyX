// Phase 1A in the browser: the evaluation page counts real attempts only. A fragment shows "in progress"
// with a neutral hint, the count and the minimum are exact, the way back to unfinished work works, and
// the slider counts from mouse, touch and keyboard (also at 0 and at its starting position) and after a reload.
import { test, expect } from '@playwright/test';
import { closeDb, db, student } from '../lib/users.mjs';
import { answer } from './steps.mjs';
import { signInAs, watch } from './lib.mjs';

test.afterAll(closeDb);

async function openEvaluation(page) {
  const u = await student({ cleared: false });
  await signInAs(page, u);
  await page.goto('/assessments/evaluation');
  await page.getByTestId('start-test').click();
  await expect(page.getByTestId('eval-runner')).toBeVisible();
  return u;
}
const kindAt = async (page, i) => {
  await page.locator(`[data-q-dot="${i}"]`).click();
  await expect(page.getByTestId('eval-runner')).toHaveAttribute('data-index', String(i));
  return (await page.getByTestId('eval-question').getAttribute('data-eval-kind')).replace(/^(task|scene)_/, '');
};
const dot = (page, i) => page.locator(`[data-q-dot="${i}"]`);

test('six real attempts and a fragment: 6 of 11, the fragment is in progress, the page says what is missing', async ({ page }) => {
  test.setTimeout(180000);
  const w = watch(page, { allow: [/\/assessments\/\d+\/submit/] });
  await openEvaluation(page);
  const total = await page.locator('[data-q-dot]').count();
  expect(total).toBe(11);
  const kinds = [];
  for (let i = 0; i < total; i += 1) kinds.push(await kindAt(page, i));
  const frag = kinds.indexOf('agent_run');
  const real = kinds.map((k, i) => i).filter((i) => i !== frag && /^(agent_run|search_order|sql_query|normalise)$/.test(kinds[i])).slice(0, 6);

  // the fragment: one robot action is started, not counted, and the hint says what is missing (not if it is right)
  await kindAt(page, frag);
  await answer(page, { fragment: true });
  await expect(page.getByTestId('not-counted')).toHaveText('Not counted yet: add at least two actions.');
  await expect(dot(page, frag)).toHaveAttribute('data-state', 'in_progress');
  for (const i of real) { await kindAt(page, i); await answer(page); await expect(dot(page, i)).toHaveAttribute('data-state', 'counted'); }
  await expect(page.locator('[data-state="counted"]')).toHaveCount(6);

  // a SQL query that names no table of the task is in progress too, with its own hint
  const sqlIdx = kinds.indexOf('sql_query');
  await kindAt(page, sqlIdx);
  const before = await page.getByTestId('sql-input').inputValue();
  await page.getByTestId('sql-input').fill("SELECT name FROM teachers WHERE x = 'students'");
  await expect(page.getByTestId('not-counted')).toHaveText('Not counted yet: write a SELECT from a table shown in this question.');
  await expect(page.locator('[data-state="counted"]')).toHaveCount(real.includes(sqlIdx) ? 5 : 6); // clearing a counted answer lowers the count
  // the table in brackets is the same real source (phase 1 corrections)
  await page.getByTestId('sql-input').fill('SELECT usn, name FROM (students) WHERE cgpa >= 8.0');
  await expect(dot(page, sqlIdx)).toHaveAttribute('data-state', 'counted');
  await expect(page.getByTestId('not-counted')).toHaveCount(0);
  await page.getByTestId('sql-input').fill(before || 'SELECT 1');

  // a reload keeps the draft and the count
  await page.reload();
  await page.getByTestId('start-test').or(page.getByTestId('eval-runner')).first().waitFor();
  if (await page.getByTestId('start-test').isVisible().catch(() => false)) await page.getByTestId('start-test').click();
  await expect(page.locator('[data-state="counted"]')).toHaveCount(6);
  await expect(dot(page, frag)).toHaveAttribute('data-state', 'in_progress');

  // finishing early: the exact count and minimum, and the way back to the unfinished answer
  await page.getByTestId('finish-now').or(page.getByTestId('submit-test')).first().click();
  const shortfall = page.getByTestId('shortfall');
  const inProgress = await page.locator('[data-state="in_progress"]').count();
  await expect(shortfall).toHaveText(inProgress === 1
    ? '6 of 11 questions attempted. You need 7 to finish. One answer is still in progress. Return to it or try another question.'
    : `6 of 11 questions attempted. You need 7 to finish. ${inProgress} answers are still in progress. Return to them or try another question.`);
  await page.getByTestId('go-unfinished').click();
  await expect(page.getByTestId('eval-runner')).toHaveAttribute('data-index', String(await page.locator('[data-state="in_progress"]').first().getAttribute('data-q-dot')));

  // handing it in anyway: rejected, with the same numbers
  await page.getByTestId('finish-now').or(page.getByTestId('submit-test')).first().click();
  await page.getByTestId('submit-anyway').click();
  await expect(page.getByTestId('eval-not-accepted')).toBeVisible();
  await expect(page.getByTestId('eval-attempted')).toContainText('6 of 11 questions attempted; 7 are needed');
  w.check();
});

test('the slider counts from the keyboard at 0, a click on its starting position and after a reload; untouched does not', async ({ page }) => {
  await openEvaluation(page);
  const total = await page.locator('[data-q-dot]').count();
  const sliders = [];
  for (let i = 0; i < total; i += 1) if ((await kindAt(page, i)) === 'having_slider') sliders.push(i);
  expect(sliders.length).toBeGreaterThanOrEqual(2);
  await expect(dot(page, sliders[0])).toHaveAttribute('data-state', 'untouched');
  // keyboard: ArrowLeft at the minimum reports 0
  await kindAt(page, sliders[0]);
  const thumb = page.getByRole('slider').first();
  await thumb.focus(); await thumb.press('ArrowLeft');
  await expect(thumb).toHaveAttribute('aria-valuenow', '0');
  await expect(dot(page, sliders[0])).toHaveAttribute('data-state', 'counted');
  // mouse: pressing on the starting position (the left end) is a deliberate answer
  await kindAt(page, sliders[1]);
  const track = page.getByRole('slider').first().locator('..');
  await track.scrollIntoViewIfNeeded(); // page.mouse does not scroll by itself
  const box = await track.boundingBox();
  await page.mouse.click(box.x + 1, box.y + box.height / 2);
  await expect(dot(page, sliders[1])).toHaveAttribute('data-state', 'counted');
  await page.reload();
  await page.getByTestId('start-test').or(page.getByTestId('eval-runner')).first().waitFor();
  if (await page.getByTestId('start-test').isVisible().catch(() => false)) await page.getByTestId('start-test').click();
  for (const i of sliders.slice(0, 2)) await expect(dot(page, i)).toHaveAttribute('data-state', 'counted');
});

test('the timer runs out in the browser: handed in by itself, a fragment is not counted', async ({ page }) => {
  test.setTimeout(90000);
  const u = await openEvaluation(page);
  const total = await page.locator('[data-q-dot]').count();
  const kinds = [];
  for (let i = 0; i < total; i += 1) kinds.push(await kindAt(page, i));
  const [frag, real] = kinds.map((k, i) => (k === 'agent_run' ? i : -1)).filter((i) => i >= 0);
  await kindAt(page, frag); await answer(page, { fragment: true });
  await kindAt(page, real); await answer(page);
  await expect(dot(page, real)).toHaveAttribute('data-state', 'counted');
  // about 15 seconds left
  const [[at]] = await db().execute("SELECT id, time_limit_seconds FROM assessment_attempts WHERE user_id = ? AND kind = 'evaluation'", [u.id]);
  const used = Number(at.time_limit_seconds) - 15;
  expect(used).toBeGreaterThan(0);
  await db().execute('UPDATE assessment_attempts SET started_at = ? WHERE id = ?', [new Date(Date.now() - used * 1000), at.id]);
  await page.reload();
  await page.getByTestId('start-test').or(page.getByTestId('eval-runner')).first().waitFor();
  if (await page.getByTestId('start-test').isVisible().catch(() => false)) await page.getByTestId('start-test').click();
  await expect(page.getByTestId('eval-not-accepted')).toBeVisible({ timeout: 45000 });
  await expect(page.getByTestId('eval-attempted')).toContainText('1 of 11 questions attempted; 7 are needed');
});

test.describe('touch', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 }, isMobile: true });
  test('a tap on the slider counts on a phone', async ({ page }) => {
    await openEvaluation(page);
    const total = await page.locator('[data-q-dot]').count();
    let s = -1;
    for (let i = 0; i < total && s < 0; i += 1) if ((await kindAt(page, i)) === 'having_slider') s = i;
    const track = page.getByRole('slider').first().locator('..');
    await track.scrollIntoViewIfNeeded();
    const box = await track.boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(dot(page, s)).toHaveAttribute('data-state', 'counted');
  });
});

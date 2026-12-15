// A new student, start to finish, as on a phone (also run in WebKit, the engine of iPhone Safari):
// register -> evaluation (too few answers, then accepted) -> dashboard -> subject tabs -> a lesson in
// every approach -> topic test -> progress.
import { test, expect } from '@playwright/test';
import { closeDb, PASSWORD, unique } from '../lib/users.mjs';
import { closePopups, takeTest } from './steps.mjs';
import { visited, watch } from './lib.mjs';

test.afterAll(closeDb);
const APPROACHES = ['discovery', 'worked_example', 'problem_first', 'story', 'recap_drill'];

test('a new student, from sign-up to progress', async ({ page }) => {
  test.setTimeout(240000);
  const w = watch(page);
  const id = unique('j');
  await page.goto('/register');
  await page.getByRole('button', { name: /^Student/ }).click();
  await page.getByLabel('First name').fill('Jo');
  await page.getByLabel('Last name').fill('Journey');
  await page.getByLabel('Email').fill(`${id}@test.local`);
  await page.getByLabel('Age').fill('19');
  await page.getByLabel('USN').fill(id.toUpperCase().slice(0, 20));
  await page.getByLabel('Branch').selectOption('ISE');
  await page.getByLabel('Semester').selectOption('4');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Database Management Systems')).toBeVisible();
  await page.getByRole('button', { name: 'Create Account' }).click();
  await expect(page.getByRole('heading', { name: "You're in!" })).toBeVisible();
  await page.getByRole('button', { name: /Start your evaluation/ }).click();
  await expect(page).toHaveURL(/\/assessments\/evaluation$/);

  console.log('step: Lessons stay closed until the evaluation is done.');
  await page.goto('/topics/42');
  await expect(page).toHaveURL(/\/assessments\/evaluation$/);

  console.log('step: Too few answers: saved but not accepted.');
  await page.getByTestId('start-test').click();
  await expect(page.getByTestId('eval-runner')).toBeVisible();
  await takeTest(page, { n: 1 });
  await expect(page.getByTestId('eval-not-accepted')).toBeVisible();
  await page.getByTestId('eval-retake').click();

  console.log('step: Accepted.');
  await page.getByTestId('start-test').click();
  await expect(page.getByTestId('eval-runner')).toBeVisible();
  await takeTest(page);
  await closePopups(page);
  await page.getByTestId('eval-to-dashboard').click();
  await expect(page).toHaveURL(/\/dashboard$/);
  visited('/assessments/evaluation', 'student', 0); visited('/dashboard', 'student', 0);

  console.log('step: Subject tabs.');
  // Phones get tabs (chips); wide screens with many subjects get a drop-down.
  const tabs = page.getByRole('tab').filter({ visible: true });
  const select = page.getByTestId('subject-select').locator('select');
  await expect(tabs.first().or(select)).toBeVisible();
  if (await select.isVisible()) {
    const values = await select.locator('option').evaluateAll((o) => o.map((x) => x.value));
    expect(values.length).toBeGreaterThan(1);
    for (const v of values) { await select.selectOption(v); await expect(select).toHaveValue(v); }
  } else {
    const n = await tabs.count();
    expect(n).toBeGreaterThan(1);
    for (let i = 0; i < n; i += 1) { await tabs.nth(i).click(); await expect(tabs.nth(i)).toHaveAttribute('aria-selected', 'true'); }
  }

  console.log('step: A lesson in each approach: it opens on that approach and its first step can be played.');
  await page.goto('/topics/42');
  const lesson = page.getByTestId('scene-lesson');
  await expect(lesson).toBeVisible();
  for (const a of APPROACHES) {
    await page.getByTestId('approach-switch').click();
    await page.getByTestId(`approach-item-${a}`).click();
    await expect(lesson).toHaveAttribute('data-approach', a);
    await expect(lesson).toHaveAttribute('data-phase', /.+/);
  }

  console.log('step: Topic test, then progress.');
  await page.goto('/assessments/topic/42');
  await page.getByTestId('start-test').click();
  await takeTest(page);
  await closePopups(page);
  await expect(page.getByText(/score|%/i).first()).toBeVisible();
  await page.goto('/progress');
  await expect(page.getByText('SQL and Relational Algebra').first()).toBeVisible();
  w.check();
});

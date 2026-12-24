// Phase 1C, G11: the whole way of an honest beginner in the browser: two honest evaluations -> dashboard -> first lesson
// -> a retake left open -> topic test -> an accepted evaluation. On a phone, on a wide screen, and with the ML service
// off. And what the teacher sees of it. Numbers in names: PHASE1C_PROMPT.md B14, A9.
// In two halves, because the whole way in one test ran out of time in WebKit on GitHub (run 35; a click takes the same
// time there on the page of 1f87f0d). The second half begins where the first ends: two honest evaluations handed in.
import { test, expect } from '@playwright/test';
import { ok } from '../lib/client.mjs';
import { admin, closeDb, db, student } from '../lib/users.mjs';
import { dbTarget } from '../lib/env.mjs';
import { freePort, services, startApi, stop } from '../lib/services.mjs';
import { answer, closePopups, takeTest } from './steps.mjs';
import { cutOff, looksRight, signInAs, watch } from './lib.mjs';

test.afterAll(closeDb);
test.setTimeout(150000);

const start = async (page) => { await page.getByTestId('start-test').click(); await expect(page.getByTestId('eval-runner')).toBeVisible(); };
/** Seven questions "I don't know this yet", then hand in. */
async function honest(page) {
  for (let i = 0; i < 7; i += 1) {
    await page.locator(`[data-q-dot="${i}"]`).click(); await expect(page.getByTestId('eval-runner')).toHaveAttribute('data-index', String(i));
    await page.getByTestId('unsure-toggle').click(); await expect(page.getByTestId('unsure-toggle')).toHaveAttribute('aria-pressed', 'true');
  }
  await page.getByTestId('finish-now').or(page.getByTestId('submit-test')).first().click();
  await page.getByTestId('submit-anyway').click();
  await expect(page.getByTestId('eval-not-accepted')).toBeVisible();
}
const clean = async (page, width) => { expect(await cutOff(page)).toEqual([]); const small = await looksRight(page, { touch: width < 768 }); expect(small).toEqual([]); };

/** A signed-in student at this width, with or without the ML service; what the page logs is checked at the end. */
async function walk(browser, { width, ml }, u, steps) {
  const s = services();
  const own = ml ? null : await startApi({ db: dbTarget(), port: await freePort(), mlUrl: `http://127.0.0.1:${await freePort()}`, webUrl: s.web, smtpPort: s.smtpPort, name: `api-journey-ml-off-${u.id}` });
  try {
    // A wide screen is not a phone: without this the iPhone project draws it with a phone's three pixels for each one.
    const page = await (await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 768, ...(width < 768 ? {} : { deviceScaleFactor: 1 }) })).newPage();
    if (own) await page.route('**/api/**', (r) => { const at = new URL(r.request().url()); return r.continue({ url: `${own.url}${at.pathname}${at.search}` }); });
    const w = watch(page, { allow: ml ? [] : [/503/] });
    await signInAs(page, u);
    await steps(page);
    w.check();
    await page.context().close();
  } finally { if (own) await stop(own.child); }
}
/** Two honest evaluations, handed in without a page. */
async function beginner() {
  const u = await student({ cleared: false });
  for (let k = 0; k < 2; k += 1) {
    const at = await ok('POST', '/assessments/evaluation/start', { token: u.token });
    await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: at.questions.slice(0, 7).map((q) => ({ question_id: q.question_id, response: null, self_report: 'unsure' })) } });
  }
  return u;
}

for (const setup of [{ width: 390, ml: true }, { width: 1366, ml: true }, { width: 390, ml: false }]) {
  const { width, ml } = setup; const where = `${width} px, ML service ${ml ? 'on' : 'off (D07)'}`;

  test(`G11, D03: from "I don't know this yet" to the first lesson, ${where}`, async ({ browser }) => {
    const u = await student({ cleared: false });
    await walk(browser, setup, u, async (page) => {
      await page.goto('/dashboard'); await expect(page).toHaveURL(/\/assessments\/evaluation$/);
      await start(page); await honest(page);
      await expect(page.getByTestId('eval-next-step')).toContainText('Try once more');
      await expect(page.getByTestId('start-learning')).toHaveCount(0);
      await page.goto('/topics/42'); await expect(page).toHaveURL(/\/assessments\/evaluation$/); // once is not enough
      await start(page); await honest(page);
      await page.getByTestId('start-learning').click();

      // The dashboard: a first lesson, not assessed, and the evaluation as an offer.
      await expect(page).toHaveURL(/\/dashboard$/);
      const notice = page.getByTestId('beginner-dashboard');
      await expect(notice).toBeVisible();
      await expect(page.locator('#eval-hero')).toHaveCount(0);
      const today = page.locator('section[aria-labelledby="today-a"]');
      await expect(today).toContainText('Not assessed'); await expect(today).not.toContainText(/Weak|Knowledge \d/);
      await expect(page.locator('main')).not.toContainText(/knowledge \d+ avg/i);
      await expect(page.getByLabel('Opens after your evaluation')).toHaveCount(0);
      await expect(page.getByText(/Your first step: the evaluation|Start with the evaluation/)).toHaveCount(0); // Steve
      await page.waitForTimeout(600); await clean(page, width);
      await page.screenshot({ path: `test-results/beginner-dashboard-${width}${ml ? '' : '-ml-off'}.png`, fullPage: true });

      // The first lesson opens on the full worked example.
      await today.getByRole('link', { name: /Start lesson/ }).click();
      const lesson = page.getByTestId('scene-lesson');
      await expect(lesson).toHaveAttribute('data-approach', 'worked_example');
      const [[choice]] = await db().query('SELECT rule, reason FROM approach_choices WHERE user_id = ? ORDER BY id DESC LIMIT 1', [u.id]);
      expect(choice.rule).toBe('beginner');
      await page.goto('/subjects'); await expect(page).toHaveURL(/\/subjects$/);
      await page.goto('/progress'); // with the ML service off and nothing saved yet: the same words as for any new student before Phase 1C
      await expect(page.locator('main')).toContainText(ml ? 'Not assessed' : 'Your knowledge report is temporarily unavailable'); await clean(page, width);
    });
  });

  test(`G11, D09, D10: a beginner's open retake, topic test and accepted evaluation, ${where}`, async ({ browser }) => {
    const u = await beginner();
    await walk(browser, setup, u, async (page) => {
      const lesson = page.getByTestId('scene-lesson'); const notice = page.getByTestId('beginner-dashboard');
      const topic = 42; // one with an interactive test
      // D09: a retake that is still open closes nothing.
      await page.goto('/dashboard'); await page.getByTestId('beginner-evaluation').click();
      await start(page); await answer(page);
      await page.goto(`/topics/${topic}`); await expect(lesson).toBeVisible();

      // A topic test counts at once, on its topic only.
      await page.goto(`/assessments/topic/${topic}`); await page.getByTestId('start-test').click();
      await takeTest(page); await closePopups(page);
      const mastery = async () => (await db().query('SELECT topic_id, best_topic_test_score, last_topic_test_score FROM topic_mastery WHERE user_id = ? AND best_topic_test_score IS NOT NULL', [u.id]))[0].map((r) => ({ ...r }));
      await expect.poll(async () => (await mastery()).length).toBe(1);
      const earned = await mastery(); expect(earned[0].topic_id).toBe(topic);
      await page.goto('/dashboard'); await expect(notice).toBeVisible();

      // D10, B12: the evaluation, accepted. The beginner's words go, what was earned stays.
      await page.goto('/assessments/evaluation'); await start(page);
      await takeTest(page); await closePopups(page);
      await page.getByTestId('eval-to-dashboard').click(); await expect(page).toHaveURL(/\/dashboard$/);
      await expect(page.locator('section[aria-labelledby="today-a"]').or(page.getByText(/topic is strong/)).first()).toBeVisible();
      await expect(notice).toHaveCount(0);
      expect(await mastery()).toEqual(earned);
      expect((await ok('GET', '/assessments/evaluation/status', { token: u.token })).reason).toBe('done');
    });
  });
}

test('a beginner\u2019s first visit: the dashboard\u2019s videos, the lesson and the video panel all name one approach', async ({ browser }) => {
  const u = await beginner();
  await walk(browser, { width: 390, ml: true }, u, async (page) => {
    const chips = page.getByTestId('video-approach-chip');
    const all = async () => [...new Set(await chips.evaluateAll((els) => els.map((e) => e.dataset.approach)))];
    // "Video for you" on the dashboard names no approach: what it was chosen by is in the answer.
    const picked = page.waitForResponse((r) => r.url().includes('/students/me/videos?') && r.ok());
    await page.goto('/dashboard'); expect.soft((await (await picked).json()).data.approach, 'dashboard').toBe('worked_example');
    await expect(page.locator('#next-video').first()).toBeVisible();
    await page.goto('/topics/40'); // one of the three where another video came first
    await expect(page.getByTestId('approach-bar')).toHaveAttribute('data-approach', 'worked_example');
    await expect(page.getByTestId('scene-lesson')).toHaveAttribute('data-approach', 'worked_example');
    await expect(page.getByTestId('videos-for-you')).toHaveAttribute('data-approach', /./);
    await expect(page.getByTestId('videos-for-you')).toHaveAttribute('data-approach', 'worked_example');
    await expect(chips.first()).toBeVisible();
    expect(await all()).toEqual(['worked_example']);
    await expect(page.getByTestId('videos-for-you')).not.toContainText('Discovery');
  });
});

test('the teacher sees "Beginner access · Evaluation pending" on both student pages, and it goes with the evaluation', async ({ browser }) => {
  const u = await student({ cleared: false }); const teacher = await admin();
  for (let i = 0; i < 2; i += 1) {
    const at = await ok('POST', '/assessments/evaluation/start', { token: u.token });
    await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: at.questions.map((q) => ({ question_id: q.question_id, response: null, self_report: 'unsure' })) } });
  }
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage(); await signInAs(page, teacher);
  await page.goto('/admin/students');
  const row = page.locator('tr', { has: page.locator(`[data-testid="student-device"][data-student="${u.id}"]`) });
  await expect(row.getByTestId('beginner-label')).toHaveText('Beginner access · Evaluation pending');
  await page.goto(`/admin/monitor/students/${u.id}`);
  await expect(page.getByTestId('beginner-label')).toBeVisible();
  await db().query("UPDATE users SET evaluation_cleared_at = NOW(), evaluation_cleared_by = 'evaluation' WHERE id = ?", [u.id]);
  await page.reload(); await expect(page.getByRole('link', { name: 'All students' })).toBeVisible();
  await expect(page.getByTestId('beginner-label')).toHaveCount(0);
  await page.context().close();
});

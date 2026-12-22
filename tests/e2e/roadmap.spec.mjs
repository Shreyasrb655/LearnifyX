// Phase 1B: the dashboard opens on a measured weak topic, not on a topic nobody has assessed, with the
// recommender answering and with it unavailable.
import { test, expect } from '@playwright/test';
import { admin, answersFor, closeDb, db, student } from '../lib/users.mjs';
import { ok } from '../lib/client.mjs';
import { signInAs } from './lib.mjs';

test.afterAll(closeDb);

/** Evaluation handed in with everything wrong in SQL (42) and Normalization (43), the rest right. */
async function weakInDbms() {
  const u = await student({ cleared: false });
  const at = await ok('POST', '/assessments/evaluation/start', { token: u.token });
  await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(at.questions, (i) => ![42, 43].includes(at.questions[i].topic_id)) } });
  return u;
}
const RANK = { Weak: 0, Developing: 1, 'Not assessed': 2 };

for (const mode of ['online', 'offline']) {
  test(`today's lesson is a weak topic and Up next keeps weak, developing, not assessed (${mode})`, async ({ page }) => {
    const u = await weakInDbms();
    if (mode === 'offline') await page.route('**/api/ml/reco/me**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"success":false,"message":"ML service unavailable"}' }));
    await signInAs(page, u);
    await page.goto('/dashboard');
    const today = page.locator('section[aria-labelledby="today-a"]');
    await expect(today).toContainText('Weak');
    const first = await today.getByRole('link', { name: 'Start lesson' }).getAttribute('href');
    expect(['/topics/42', '/topics/43']).toContain(first);
    const more = page.getByRole('button', { name: /See full roadmap/ });
    if (await more.isVisible()) await more.click();
    const rows = await page.locator('#up-next-list > li').allTextContents();
    const levels = rows.map((t) => Object.keys(RANK).find((l) => t.includes(`(${l})`) || t.includes(l)));
    expect(levels.length).toBeGreaterThan(1);
    expect(levels.map((l) => RANK[l]), levels.join(', ')).toEqual(levels.map((l) => RANK[l]).sort());
    if (mode === 'offline') expect(rows.join(' ')).not.toMatch(/similar learners/i);
    await page.reload();
    await expect(today.getByRole('link', { name: 'Start lesson' })).toHaveAttribute('href', first);
  });
}

// Phase 1 corrections: a student whose class changed keeps the old topics in the history only.
const move = (u, branch, semester) => db().execute('UPDATE users SET branch = ?, semester = ? WHERE id = ?', [branch, semester, u.id]);
const topicsOf = async (branch, semester) => (await db().execute('SELECT t.id FROM topics t JOIN subjects s ON s.id = t.subject_id WHERE s.branch = ? AND s.semester = ?', [branch, semester]))[0].map((r) => `/topics/${r.id}`);
const lessonLinks = (page) => page.locator('main a[href^="/topics/"]').evaluateAll((l) => [...new Set(l.map((x) => x.getAttribute('href').match(/^\/topics\/\d+/)[0]))]);
const down = (page) => page.route('**/api/ml/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"success":false,"message":"ML service unavailable"}' }));

for (const mode of ['online', 'offline']) {
  test(`after a semester change the dashboard links only to current topics (${mode})`, async ({ page }, info) => {
    const u = await weakInDbms();
    await move(u, 'CV', 3);
    const now = await topicsOf('CV', 3);
    if (mode === 'offline') await down(page);
    await signInAs(page, u);
    await page.goto('/dashboard');
    const start = page.locator('section[aria-labelledby="today-a"]').getByRole('link', { name: 'Start lesson' });
    await expect(start).toBeVisible();
    expect(now).toContain(await start.getAttribute('href'));
    const more = page.getByRole('button', { name: /See full roadmap/ });
    if (await more.isVisible()) await more.click();
    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveCount(2); // the two current subjects, not the old DBMS and AI
    for (let i = 0; i < 2; i += 1) {
      await tabs.nth(i).click();
      const links = await lessonLinks(page);
      expect(links.length).toBeGreaterThan(1);
      expect(links.filter((h) => !now.includes(h)), 'old topics on the dashboard').toEqual([]);
    }
    await info.attach('dashboard', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
    await page.unrouteAll({ behavior: 'wait' }); // the progress page itself needs the knowledge service
    await page.goto('/progress'); // the history stays
    await expect(page.getByText('SQL and Relational Algebra').first()).toBeVisible();
  });
}

test('no topics for the new semester: no lesson and a clear line, not an old topic; the teacher reads the same', async ({ page, browser }) => {
  const u = await weakInDbms();
  await move(u, 'ISE', 5);
  await signInAs(page, u);
  await page.goto('/dashboard');
  await expect(page.getByText('No lessons for your semester yet')).toBeVisible();
  expect(await lessonLinks(page)).toEqual([]);
  const ctx = await browser.newContext(); const t = await ctx.newPage();
  await signInAs(t, await admin());
  await t.goto(`/admin/monitor/students/${u.id}`);
  await expect(t.getByTestId('reco-state')).toHaveText('No topics are set up for this student’s branch and semester, so there is nothing to recommend.');
  // a failed lookup reads as unavailable, not as "no recommendations"
  await t.route('**/api/ml/reco/student/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"success":false,"message":"Recommendations are unavailable right now. Try again in a minute."}' }));
  await t.reload();
  await expect(t.getByTestId('reco-state')).toHaveText('Recommendations are unavailable right now. Try again in a minute.');
  await ctx.close();
});

test('a dashboard answer without the current-topic list offers a retry, never an old topic', async ({ page }) => {
  const u = await weakInDbms();
  let broken = true;
  await page.route('**/api/assessments/mastery', async (r) => {
    const res = await r.fetch(); const body = await res.json();
    if (broken) delete body.data.current_topic_ids;
    await r.fulfill({ response: res, json: body });
  });
  await signInAs(page, u);
  await page.goto('/dashboard');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  expect(await lessonLinks(page)).toEqual([]);
  broken = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('link', { name: 'Start lesson' })).toBeVisible();
});

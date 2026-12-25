// The dashboard while the ML service is slow or hangs: its requests start together, the lesson from the saved
// knowledge shows at once, and the model's later answer adds reasons without swapping that lesson.
import { test, expect } from '@playwright/test';
import { answersFor, closeDb, student } from '../lib/users.mjs';
import { ok } from '../lib/client.mjs';
import { signInAs, todaysTopic } from './lib.mjs';

test.afterAll(closeDb);

/** Everything wrong in SQL (42) and Normalization (43), so both are Weak; the rest right. */
async function weakInDbms() {
  const u = await student({ cleared: false });
  const at = await ok('POST', '/assessments/evaluation/start', { token: u.token });
  await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(at.questions, (i) => ![42, 43].includes(at.questions[i].topic_id)) } });
  return u;
}
const lesson = (page) => page.locator('section[aria-labelledby="today-a"]');
const link = (page) => lesson(page).getByRole('link', { name: 'Start lesson' });
const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };

test('knowledge, recommendations and mastery are asked for together, mastery once', async ({ page }) => {
  const u = await weakInDbms();
  const held = gate(); const asked = [];
  page.on('request', (r) => { const p = new URL(r.url()).pathname; if (/kt\/me\/state|reco\/me|assessments\/mastery/.test(p)) asked.push(p.split('/api')[1]); });
  await page.route('**/api/ml/kt/me/state', async (r) => { await held.p; await r.continue(); });
  await signInAs(page, u);
  await page.goto('/dashboard');
  await expect.poll(() => asked.includes('/ml/reco/me'), { message: 'recommendations wait for the knowledge' }).toBe(true);
  held.open();
  await expect(link(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(asked.sort()).toEqual(['/assessments/mastery', '/ml/kt/me/state', '/ml/reco/me']);
});

test('saved knowledge shows the lesson at once; the late answer adds reasons and keeps that lesson until the next load', async ({ page }) => {
  const u = await weakInDbms();
  const late = gate(); let stale = true; let first = null;
  await page.route('**/api/ml/kt/me/state', async (r) => { const res = await r.fetch(); const body = await res.json(); if (stale) body.data.stale = true; await r.fulfill({ response: res, json: body }); });
  await page.route('**/api/ml/reco/me**', async (r) => {
    if (stale) await late.p;
    const res = await r.fetch(); const body = await res.json();
    // the model prefers the other weak topic, with a similar-learner reason for both
    const other = first === 42 ? 43 : 42;
    const list = body.data.recommendations.filter((x) => [42, 43].includes(x.topic_id)).sort((x) => (x.topic_id === other ? -1 : 1));
    const rest = body.data.recommendations.filter((x) => ![42, 43].includes(x.topic_id));
    body.data = { ...body.data, status: 'ok', fallback: false, recommendations: [...list, ...rest].map((x, i) => ({ ...x, source: 'knn', rank: i + 1, knn_rank: i + 1, practised_by: 7, k: 12, mean_gain: 5 })) };
    await r.fulfill({ response: res, json: body });
  });
  await signInAs(page, u);
  await page.goto('/dashboard');
  await expect(link(page), 'the lesson waits for the recommendations').toBeVisible({ timeout: 8000 });
  await expect(page.getByTestId('knowledge-updating')).toBeVisible();
  const href = await todaysTopic(page); first = Number(href.split('/').at(-1));
  expect([42, 43]).toContain(first);
  await expect(lesson(page)).not.toContainText('similar learners');
  const seen = await page.evaluateHandle(() => { // every lesson that is ever on screen from now on
    const all = new Set(); const look = () => { const a = document.querySelector('section[aria-labelledby="today-a"] a[href^="/topics/"]'); all.add(a ? a.getAttribute('href').split('?')[0] : 'none'); };
    look(); new MutationObserver(look).observe(document.body, { childList: true, subtree: true, attributes: true }); return all;
  });
  late.open();
  await expect(lesson(page)).toContainText('7 of 12 similar learners');
  expect(await seen.evaluate((s) => [...s])).toEqual([href]);
  await expect(page.locator('#up-next-list > li').first()).toContainText('7 of 12 similar learners');
  stale = false; // the next load follows the model
  await page.reload();
  await expect(link(page)).toBeVisible(); await expect.poll(() => todaysTopic(page)).toBe(`/topics/${first === 42 ? 43 : 42}`);
});

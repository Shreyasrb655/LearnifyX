// Phase 1B: the dashboard opens on a measured weak topic, not on a topic nobody has assessed, with the
// recommender answering and with it unavailable.
import { test, expect } from '@playwright/test';
import { answersFor, closeDb, student } from '../lib/users.mjs';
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

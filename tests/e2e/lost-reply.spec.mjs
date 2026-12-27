// The server took the hand-in, but its reply never reached the page (the phone lost its connection): the student is
// told to try again, and trying again shows the saved result. Nothing is scored twice, and nothing looks lost.
import { test, expect } from '@playwright/test';
import { ok } from '../lib/client.mjs';
import { classTest, closeSockets } from '../lib/live.mjs';
import { admin, closeDb, db, student } from '../lib/users.mjs';
import { answer } from './steps.mjs';
import { signInAs } from './lib.mjs';

test.afterAll(async () => { closeSockets(); await closeDb(); });

const KINDS = {
  'topic test': { open: async (page) => { await page.goto('/assessments/topic/43'); await page.getByTestId('start-test').click(); }, cleared: true },
  evaluation: { open: async (page) => { await page.goto('/assessments/evaluation'); await page.getByTestId('start-test').click(); }, cleared: false },
  'class test': { open: async (page) => { const ct = await classTest(await admin()); await page.goto(`/class-tests/${ct.id}`); await page.getByRole('button', { name: /Join/ }).first().click(); }, cleared: true },
};
for (const [kind, { open, cleared }] of Object.entries(KINDS)) {
  test(`${kind}: the reply to the hand-in is lost; pressing it again shows the saved result`, async ({ browser }) => {
    test.setTimeout(150000);
    const u = await student({ cleared });
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
    let sent = 0;
    await page.route('**/api/assessments/*/submit', async (r) => { sent += 1; if (sent === 1) { await r.fetch(); await r.abort('connectionreset'); } else await r.continue(); });
    await signInAs(page, u); await open(page);
    const dots = page.locator(kind === 'evaluation' ? '[data-q-dot]' : 'button[aria-label^="Question "]');
    await expect(dots.first()).toBeVisible();
    const total = await dots.count();
    for (let i = 0; i < total; i += 1) { await dots.nth(i).click(); await answer(page); }
    const press = async () => {
      await page.getByRole('button', { name: /^Submit test|Finish and submit now/ }).first().click();
      const sure = page.getByRole('button', { name: /Submit anyway/ });
      if (await sure.isVisible().catch(() => false)) await sure.click();
    };
    await press();
    await expect(page.getByRole('alert')).toContainText('Could not submit. Check your connection and try again.');
    const saved = async () => (await db().query('SELECT id, status, score_pct, completed_at FROM assessment_attempts WHERE user_id = ?', [u.id]))[0];
    const [was] = await saved();
    expect(was.status).toBe('completed');
    const paid = async () => (await db().query('SELECT total_xp FROM user_rewards WHERE user_id = ?', [u.id]))[0].map((r) => Number(r.total_xp));
    const xp = await paid();

    await press();
    await expect(page.getByRole('button', { name: /^Submit test/ })).toHaveCount(0);
    expect(sent).toBe(2);
    if (kind === 'class test') await expect(page.locator('main')).toContainText(/submitted|handed in|result/i);
    else await expect(page.locator('main')).toContainText(`${Math.round(Number(was.score_pct) * 10) / 10}%`);
    expect(await saved()).toEqual([was]); expect(await paid()).toEqual(xp);
    if (kind === 'class test') { // its score is the teacher's until the results open, then the student's as well
      const [[{ id }]] = await db().query('SELECT class_test_id AS id FROM assessment_attempts WHERE id = ?', [was.id]);
      const { rows } = await ok('GET', `/admin/class-tests/${id}/results`, { token: (await admin()).token }); expect(rows.find((r) => r.attempt_id === was.id).score_pct).toBe(Number(was.score_pct));
      await db().query('UPDATE class_tests SET starts_at = starts_at - INTERVAL 1 DAY WHERE id = ?', [id]);
    }
    const { overall_pct: shown } = await ok('GET', `/assessments/${was.id}`, { token: u.token });
    expect(shown).toBe(Number(was.score_pct));
    await page.context().close();
  });
}

test('the time runs out while the server cannot be reached: the answers stay, and the button hands them in', async ({ browser }) => {
  const u = await student();
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  let reachable = false; let tried = 0;
  await page.route('**/api/assessments/*/submit', async (r) => { tried += 1; if (reachable) await r.continue(); else await r.abort('internetdisconnected'); });
  await signInAs(page, u); await KINDS['topic test'].open(page);
  const dots = page.locator('button[aria-label^="Question "]');
  await dots.first().click(); await answer(page);
  const draft = () => page.evaluate(() => Object.entries(localStorage).filter(([k]) => /^learnifyx\.assessment\.\d+$/.test(k)).map(([, v]) => v).join());
  await expect.poll(draft).toContain('normalise');
  await db().query('UPDATE assessment_attempts SET started_at = started_at - INTERVAL time_limit_seconds - 5 SECOND WHERE user_id = ?', [u.id]);
  await page.reload(); await page.getByTestId('start-test').click();
  await expect(page.getByRole('alert')).toContainText('Could not submit. Check your connection and try again.', { timeout: 30000 });
  expect(tried).toBe(1);
  expect((await db().query('SELECT status FROM assessment_attempts WHERE user_id = ?', [u.id]))[0][0].status).toBe('in_progress');
  reachable = true;
  await dots.last().click();
  await page.getByRole('button', { name: /^Submit test/ }).first().click();
  const sure = page.getByRole('button', { name: /Submit anyway/ });
  if (await sure.isVisible().catch(() => false)) await sure.click();
  await expect.poll(async () => (await db().query('SELECT status FROM assessment_attempts WHERE user_id = ?', [u.id]))[0][0].status).toBe('completed');
  const [[n]] = await db().query('SELECT COUNT(*) AS n FROM assessment_answers a JOIN assessment_attempts t ON t.id = a.attempt_id WHERE t.user_id = ? AND a.response IS NOT NULL', [u.id]);
  expect(n.n).toBe(1);
  await page.context().close();
});

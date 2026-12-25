// "What to do next", "Check yourself", and what a student finds in a lesson: on the page, for a student.
// The rules are in tests/unit/next-idea.test.mjs, what the database holds in tests/db/next-idea.test.mjs.
import { test, expect } from '@playwright/test';
import { ok } from '../lib/client.mjs';
import { answersFor, closeDb, db, student } from '../lib/users.mjs';
import { cutOff, looksRight, signInAs, watch } from './lib.mjs';
test.afterAll(closeDb); test.setTimeout(150000);

const open = async (browser, u, width = 1366) => { const ctx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 768 }); const page = await ctx.newPage(); const w = watch(page, { allow: [/ERR_TUNNEL/] }); await signInAs(page, u); return { ctx, page, w }; };
const keyOf = async (id) => (await db().query('SELECT task_key FROM assessment_questions WHERE id = ?', [id]))[0][0].task_key;
/** An SQL topic test handed in, with every task right but this one. */
async function sqlTest(u, wrong) {
  const at = await ok('POST', '/assessments/topic/42/start', { token: u.token, body: { pool: 'visual' } });
  const keys = await Promise.all(at.questions.map((q) => keyOf(q.question_id)));
  return ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(at.questions, (i) => keys[i] !== wrong) } });
}
const fits = async (page, width) => { expect(await cutOff(page)).toEqual([]); expect(await looksRight(page, { touch: width < 768 })).toEqual([]); };
const lesson = (page) => page.getByTestId('scene-lesson');

for (const width of [390, 1366]) test(`after a topic test the page names the next idea, and the button opens the lesson there, ${width} px`, async ({ browser }) => {
  const u = await student(); const { ctx, page, w } = await open(browser, u, width);
  await page.goto('/assessments/topic/42'); await page.getByTestId('start-test').click();
  for (let i = 0; ; i += 1) { // an answer that runs and is wrong
    await page.getByTestId('sql-input').fill('SELECT name FROM employees WHERE id = 1'); await page.waitForTimeout(900);
    const next = page.getByRole('button', { name: /^Next/ }); if (!(await next.count()) || !(await next.isEnabled()) || i > 5) break; await next.click();
  }
  await page.getByTestId('submit-test').or(page.getByRole('button', { name: /Submit|Hand in|Finish/ })).first().click();
  const sure = page.getByTestId('submit-anyway'); if (await sure.isVisible().catch(() => false)) await sure.click();
  const box = page.getByTestId('next-steps'); await expect(box).toBeVisible({ timeout: 40000 });
  await expect(box).toHaveAttribute('data-idea', 'ch-filter'); await expect(page.getByTestId('idea-ch-tables')).toHaveAttribute('data-state', 'new');
  await fits(page, width);
  await page.getByTestId('next-go').click();
  await expect(page).toHaveURL(/\/topics\/42\?chapter=ch-filter$/); await expect(lesson(page)).toHaveAttribute('data-chapter', /(^|-)(ch-|sql-)filter$/);
  w.check(); await ctx.close();
});

test('two students, the same score, opposite mistakes: two different next ideas, on the page', async ({ browser }) => {
  for (const [wrong, idea] of [['sql-1', 'ch-filter'], ['sql-2', 'ch-join']]) {
    const u = await student(); expect((await sqlTest(u, wrong)).correct_count).toBe(2);
    const got = await ok('GET', '/personalise/topics/42/next', { token: u.token }); expect([got.next.kind, got.next.idea]).toEqual(['practise', idea]);
    const { ctx, page } = await open(browser, u); await page.goto(`/topics/42?chapter=${got.next.idea}`);
    await expect(page.getByTestId('chapter-menu')).toContainText(idea === 'ch-join' ? 'Ch 3/6' : 'Ch 2/6'); await ctx.close();
  }
});

for (const width of [390, 1366]) test(`a topic without a topic test: "Check yourself" is answered, saved, and names the idea that was missed, ${width} px`, async ({ browser }) => {
  const u = await student(); const { ctx, page, w } = await open(browser, u, width); await page.goto('/topics/44?check=1');
  await expect(page.getByTestId('check-bar')).toBeVisible(); await fits(page, width);
  const right = {};
  const [[{ approaches }]] = await db().query('SELECT approaches FROM lessons WHERE topic_id = 44'); const all = (typeof approaches === 'string' ? JSON.parse(approaches) : approaches).approaches.recap_drill.chapters.flatMap((c) => c.missions).flatMap((m) => m.questions ?? []);
  for (const q of all) right[q.id] = q.answer;
  const missed = all.find((q) => q.id === 'i1'); let done = false;
  await expect.poll(async () => {
    if (await page.getByTestId('topic-end').count()) return 'end';
    const go = page.getByTestId('drill-finish').or(page.getByTestId('next-chapter')).first(); if (await go.isVisible().catch(() => false)) { await go.click().catch(() => {}); return 'on'; }
    const id = await page.getByTestId('drill-card').getAttribute('data-question', { timeout: 500 }).catch(() => null);
    if (right[id]) {
      const wrong = id === 'i1' && !done; const chip = wrong ? missed.chips.find((c) => c.id !== missed.answer).id : right[id];
      const b = page.locator(`[data-question="${id}"] [data-testid="drill-chip-${chip}"]:enabled`); if (await b.count()) { if (await b.click({ timeout: 800 }).then(() => true, () => false)) done ||= wrong; }
    }
    return 'on';
  }, { timeout: 120000, intervals: [250] }).toBe('end');
  const box = page.getByTestId('next-steps'); await expect(box).toHaveAttribute('data-idea', 'ch-interleave'); await expect(page.getByTestId('idea-ch-acid')).toHaveAttribute('data-state', 'shown');
  await expect(page.getByTestId('next-reason')).toContainText('You missed a question on'); await fits(page, width);
  await page.getByTestId('recap-replay').click(); await expect(page.getByTestId('drill-card')).toHaveAttribute('data-question', all[0].id); await expect(page.getByTestId('drill-progress')).toContainText('0 of'); // "Check again" asks everything again
  await page.goto('/topics/44?chapter=ch-interleave'); await expect(page.getByTestId('check-bar')).toHaveCount(0); await expect(page.getByTestId('chapter-menu')).toContainText('Ch 2/3');
  w.check(); await ctx.close();
});

test('two students on one computer: each has a place of their own in the lesson', async ({ browser }) => {
  const [a, b] = [await student(), await student()]; const { ctx, page } = await open(browser, a);
  const xp = () => page.getByTestId('lesson-xp').innerText(); const as = (u) => page.evaluate(([t, d]) => { localStorage.setItem('token', t); if (d) localStorage.setItem('lx_device_id', d); }, [u.token, u.device_id ?? null]);
  await page.goto('/topics/42'); await page.locator('[data-scene-id="emp-row-1"]').click(); await expect.poll(xp).toBe('10'); // the first mission: tap a row
  await as(b); await page.goto('/topics/42'); await expect(lesson(page)).toBeVisible(); expect(await xp()).toBe('0');
  await as(a); await page.goto('/topics/42'); await expect.poll(xp).toBe('10'); await ctx.close();
});

test('a worked example: "Next step" pressed to the end leads to "Your turn", and the scene has every step of it', async ({ browser }) => {
  const u = await student(); const { ctx, page, w } = await open(browser, u); await page.goto('/topics/42');
  await page.getByTestId('approach-switch').click(); await page.getByTestId('approach-item-worked_example').click();
  const box = page.getByTestId('worked-player'); await expect(box).toBeVisible(); const n = Number(await box.getAttribute('data-beats'));
  await expect(box).toHaveAttribute('data-beat', '0');
  for (let i = 0; i < n; i += 1) await page.getByTestId('worked-next').click(); // faster than Steve
  await expect(page.getByTestId('worked-your-turn')).toBeVisible({ timeout: 3000 }); await expect(box).toHaveAttribute('data-done', 'true');
  await expect(page.locator('[data-scene-id="scene"], [data-testid="scene-area"]').first()).toContainText('points at'); // the last step: a foreign key followed
  await page.getByTestId('worked-your-turn').click(); await expect(lesson(page)).toHaveAttribute('data-step-kind', 'mission'); w.check(); await ctx.close();
});

test('a link to one idea in a topic the student is recapping shows that idea, and the recap is still there after it', async ({ browser }) => {
  const u = await student(); await ok('PUT', '/personalise/topics/42/approach', { token: u.token, body: { approach: 'recap_drill' } });
  const { ctx, page, w } = await open(browser, u); await page.goto('/topics/42?chapter=ch-join');
  await expect(lesson(page)).toHaveAttribute('data-approach', 'worked_example'); await expect(page.getByTestId('chapter-menu')).toContainText('Ch 3/6');
  await page.getByTestId('approach-switch').click(); const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/personalise/topics/42/approach')); await page.getByTestId('approach-item-recap_drill').click(); await saved;
  await expect(lesson(page)).toHaveAttribute('data-approach', 'recap_drill'); await expect(page).toHaveURL(/\/topics\/42$/);
  // Exam-revision mode is a recap too: turned on in a lesson that was opened at one idea, it must not stay there.
  await ok('PUT', '/personalise/topics/42/approach', { token: u.token, body: { approach: 'discovery' } }); await page.goto('/topics/42?chapter=ch-join'); await expect(lesson(page)).toHaveAttribute('data-approach', 'discovery');
  await page.getByTestId('approach-switch').click(); await page.getByTestId('revision-toggle').click();
  await expect(lesson(page)).toHaveAttribute('data-approach', 'recap_drill'); w.check(); await ctx.close();
});

test('no page offers a topic test for a topic that has none', async ({ browser }) => {
  const u = await student({ cleared: false }); const at = await ok('POST', '/assessments/evaluation/start', { token: u.token });
  await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(at.questions, () => false) } });
  const [rows] = await db().query("SELECT DISTINCT topic_id FROM assessment_questions WHERE qtype = 'task' AND is_active = 1 AND is_evaluation = 0 AND task_verified = 1"); const has = new Set(rows.map((r) => String(r.topic_id)));
  const res = await ok('GET', `/assessments/attempts/${at.attempt_id}`, { token: u.token }).catch(() => null);
  if (res) expect(res.topics_with_test.every((t) => has.has(String(t)))).toBe(true);
  const { ctx, page } = await open(browser, u);
  for (const t of [40, 42, 44, 50]) {
    await page.goto(`/topics/${t}?view=classic`); await page.waitForLoadState('networkidle');
    const n = await page.locator(`a[href="/assessments/topic/${t}"]`).count(); expect(n > 0, `topic ${t}`).toBe(has.has(String(t)));
  }
  await ctx.close();
});

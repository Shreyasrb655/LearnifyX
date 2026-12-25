// PHASE1C_HAND_IN.md in a real browser: a teacher adds time at the moment the time runs out on the student's page,
// and the page has not heard of it. The test goes on with the new time, nothing is lost, and it is handed in once at the end.
import { test, expect } from '@playwright/test';
import { ok } from '../lib/client.mjs';
import { admin, closeDb, db, student } from '../lib/users.mjs';
import { signInAs } from './lib.mjs';
import { classTest, closeSockets } from '../lib/live.mjs';
test.afterAll(async () => { closeSockets(); await closeDb(); }); test.setTimeout(120000);

const seconds = (t) => t.trim().split(':').map(Number).reduce((a, b) => a * 60 + b, 0);
for (const kind of ['evaluation', 'class test']) for (const paused of [false, true]) test(`${kind}: time added as it runs out${paused ? ' on a paused page' : ''}: the timer goes on, and the test is handed in once when that is over too`, async ({ browser }) => {
  const t = await admin(); const u = await student({ cleared: kind !== 'evaluation' }); const ct = kind === 'evaluation' ? null : await classTest(t, { topic_ids: [42], task_count: 3 });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } }); const page = await ctx.newPage(); let dead = false;
  await page.routeWebSocket(/\/socket\.io\//, (ws) => { const s = ws.connectToServer(); ws.onMessage((m) => { if (!dead) s.send(m); }); s.onMessage((m) => { if (!dead) ws.send(m); }); });
  const sent = []; page.on('response', (r) => { if (/\/assessments\/\d+\/submit$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST') sent.push(r.status()); });
  await signInAs(page, u); await page.goto(ct ? `/class-tests/${ct.id}` : '/assessments/evaluation'); await page.getByTestId(ct ? 'class-test-join' : 'start-test').click(); await expect(page.getByTestId('test-header')).toBeVisible(); await page.waitForTimeout(1200);
  const [[{ id, time_limit_seconds: limit }]] = await db().query('SELECT id, time_limit_seconds FROM assessment_attempts WHERE user_id = ?', [u.id]); const status = async () => (await db().query('SELECT status FROM assessment_attempts WHERE id = ?', [id]))[0][0].status;
  /** So many seconds pass, for the server and for this page. */
  let passed = 0; const pass = async (s) => { passed += s; await db().query('UPDATE assessment_attempts SET started_at = TIMESTAMPADD(SECOND, ?, started_at) WHERE id = ?', [-s, id]); await page.clock.setSystemTime(Date.now() + passed * 1000); };
  if (paused) { const url = ct ? `/class-tests/${ct.id}/join` : '/assessments/evaluation/start'; await ok('POST', url, { token: u.token, body: { page: 'otherdevice1' } }); await expect(page.getByTestId('test-moved')).toBeVisible(); }
  dead = true; await ok('POST', `/admin/live-tests/${id}/add-time`, { token: t.token, body: { minutes: 5 } }); await pass(limit + 1);
  await expect.poll(() => sent, { timeout: 60000 }).toEqual([409]); expect(await status()).toBe('in_progress');
  const clock = paused ? page.getByTestId('test-moved') : page.getByTestId('test-timer'); await expect(clock).toContainText(/0[34]:\d\d/); if (!paused) { expect(seconds(await clock.textContent())).toBeGreaterThan(200); await expect(page.getByRole('alert')).toHaveCount(0); }
  await page.waitForTimeout(2500); expect(sent).toEqual([409]); expect(await status()).toBe('in_progress');
  await pass(301); await expect.poll(status, { timeout: 60000 }).not.toBe('in_progress'); await page.waitForTimeout(1500);
  // A class test is also handed in by the server itself, half a minute after its time: then the paused page has nothing left to do.
  if (paused && ct && sent.length === 1) expect((await db().query('SELECT ended_reason FROM assessment_attempts WHERE id = ?', [id]))[0][0].ended_reason).toBe('time_up'); else expect(sent).toEqual([409, 200]); await ctx.close();
});

test('evaluation: the clock of the device jumps past the time a teacher added: the page hands in by itself all the same', async ({ browser }) => {
  const t = await admin(); const u = await student({ cleared: false }); const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } }); const page = await ctx.newPage(); let dead = false;
  await page.routeWebSocket(/\/socket\.io\//, (ws) => { const s = ws.connectToServer(); ws.onMessage((m) => { if (!dead) s.send(m); }); s.onMessage((m) => { if (!dead) ws.send(m); }); });
  const sent = []; page.on('response', (r) => { if (/\/assessments\/\d+\/submit$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST') sent.push(r.status()); });
  await signInAs(page, u); await page.goto('/assessments/evaluation'); await page.getByTestId('start-test').click(); await expect(page.getByTestId('test-header')).toBeVisible(); await page.waitForTimeout(1200); dead = true;
  const [[{ id, time_limit_seconds: limit }]] = await db().query('SELECT id, time_limit_seconds FROM assessment_attempts WHERE user_id = ?', [u.id]); await ok('POST', `/admin/live-tests/${id}/add-time`, { token: t.token, body: { minutes: 1 } });
  await page.clock.setSystemTime(Date.now() + (limit + 120) * 1000); // for the page both times are over, for the server neither
  await expect.poll(() => sent, { timeout: 20000 }).toEqual([409, 200]); await page.waitForTimeout(1500); expect(sent).toEqual([409, 200]); await ctx.close();
});

test('the close button of a pop-up notification is big enough for a finger', { tag: '@phone' }, async ({ browser }) => {
  const u = await student(); const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } }); const page = await ctx.newPage(); await signInAs(page, u); await page.goto('/dashboard'); await page.waitForTimeout(1500);
  await classTest(await admin()); const close = page.getByTestId('toast-close').first(); await expect(close).toBeVisible({ timeout: 20000 }); await page.waitForTimeout(500); const box = await close.boundingBox(); expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44); await ctx.close();
});

// The connection drops during a class test and what the page sent meanwhile never arrives: once it is back, the
// server gets the answers the page shows, also one that was cleared, without the student touching anything.
import { test, expect } from '@playwright/test';
import { classTest } from '../lib/live.mjs';
import { admin, closeDb, db, fromJson, student } from '../lib/users.mjs';
import { signInAs } from './lib.mjs';

test.afterAll(closeDb);

test('answers sent into a dead connection arrive after the reconnect', async ({ page }) => {
  const u = await student(); const ct = await classTest(await admin(), { topic_ids: [42], task_count: 3 });
  let lost = false; let last; let connections = 0;
  await page.routeWebSocket(/\/socket\.io\//, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => { if (!lost) server.send(m); });
    last = ws; connections += 1;
  });
  await signInAs(page, u);
  await page.goto(`/class-tests/${ct.id}`);
  await page.getByTestId('class-test-join').click();
  const [[{ id }]] = await expect.poll(async () => (await db().query('SELECT id FROM assessment_attempts WHERE user_id = ?', [u.id]))[0].length).toBe(1)
    .then(() => db().query('SELECT id FROM assessment_attempts WHERE user_id = ?', [u.id]));
  const held = async () => Object.fromEntries((await db().query('SELECT question_index AS i, response FROM test_live_answers WHERE attempt_id = ? ORDER BY i', [id]))[0].map((r) => [r.i + 1, fromJson(r.response)?.sql ?? null]));
  const write = async (n, sql) => { await page.getByRole('button', { name: new RegExp(`^Question ${n}\\b`) }).click(); await page.getByTestId('sql-input').fill(sql); };
  await write(1, 'SELECT 1'); await write(2, 'SELECT 2');
  await expect.poll(held).toEqual({ 1: 'SELECT 1', 2: 'SELECT 2' });

  lost = true;
  await write(1, 'SELECT 11'); await write(2, ''); await write(3, 'SELECT 3');
  await page.waitForTimeout(1500); // longer than the page waits before it sends an answer
  expect(await held()).toEqual({ 1: 'SELECT 1', 2: 'SELECT 2' });

  const before = connections; lost = false;
  await last.close();
  await expect.poll(() => connections).toBeGreaterThan(before);
  await expect.poll(held).toEqual({ 1: 'SELECT 11', 2: null, 3: 'SELECT 3' });
  await expect(page.getByTestId('test-header')).toContainText('2 of 3 answered');
});

// The teacher's side, end to end in the browser: a class test (schedule -> two students take it ->
// live monitor -> results), an announcement reaching the students' bell, Ask Steve (mocked model),
// and the "waking the server" banner when the API does not answer.
import { test, expect } from '@playwright/test';
import { admin, answersFor, closeDb, db, student, unique } from '../lib/users.mjs';
import { closePopups, takeTest } from './steps.mjs';
import { signInAs, visited, watch } from './lib.mjs';

test.afterAll(closeDb);

async function as(browser, user, { touch = false } = {}) {
  const ctx = await browser.newContext(touch ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  await signInAs(page, user);
  return { ctx, page, w: watch(page) };
}

test('class test: teacher schedules, two students take it, monitor and results', async ({ browser }) => {
  test.setTimeout(240000);
  const a = await admin();
  const s1 = await student(); const s2 = await student();
  const t = await as(browser, a);
  const title = `E2E check ${unique('ct')}`;
  await t.page.goto('/admin/class-tests');
  await t.page.getByTestId('new-class-test').click();
  const form = t.page.getByTestId('class-test-form');
  await form.locator('[data-field=title]').fill(title);
  await form.locator('[data-field=subject]').selectOption('410');
  await form.locator('[data-topic="42"]').click();
  await form.locator('[data-field=task-count]').fill('2');
  await form.locator('[data-field=audience]').selectOption('ISE|4');
  await form.locator('[data-action=save]').click();
  await expect(t.page.getByRole('heading', { name: title })).toBeVisible();
  const [[row]] = await db().query('SELECT id FROM class_tests WHERE title = ?', [title]);
  // The clock: the test was scheduled minutes ahead; open it now instead of waiting.
  await db().execute('UPDATE class_tests SET starts_at = ? WHERE id = ?', [new Date(Date.now() - 5000), row.id]);

  await t.page.goto(`/admin/live-tests?classTest=${row.id}`);
  const students = [];
  for (const s of [s1, s2]) {
    const p = await as(browser, s, { touch: true });
    await p.page.goto(`/class-tests/${row.id}`);
    await p.page.getByTestId('class-test-join').click();
    await expect(p.page.getByTestId('test-header')).toBeVisible(); // joined: the test is on screen
    students.push(p);
  }
  // Both show on the monitor while they work.
  await expect(t.page.locator(`[data-testid=live-card]`)).toHaveCount(2, { timeout: 20000 });
  for (const p of students) { await takeTest(p.page); await expect(p.page.getByTestId('class-test-result')).toBeVisible(); }
  await expect(t.page.locator('[data-testid=live-card][data-status=submitted]')).toHaveCount(2, { timeout: 20000 });

  await t.page.goto(`/admin/class-tests/${row.id}`);
  const rows = t.page.getByTestId('results-table').locator('tbody tr');
  for (const s of [s1, s2]) {
    const r = rows.filter({ hasText: s.email });
    await expect(r).toHaveCount(1);
    await expect(r).toContainText('Submitted');
    await expect(r).toContainText('2 / 2');
  }
  await expect(rows.filter({ hasText: 'Submitted' })).toHaveCount(2); // everyone else in the class: did not join
  for (const p of students) { p.w.check(); await p.ctx.close(); }
  t.w.check(); await t.ctx.close();
  visited('/admin/class-tests', 'admin', 1366); visited('/admin/live-tests', 'admin', 1366); visited('/class-tests/:id', 'student', 390);
});

test('announcement: sent by the teacher, shown in the student bell, marked read', async ({ browser }) => {
  const a = await admin(); const s = await student();
  const t = await as(browser, a);
  const title = `Lab moved ${unique('an')}`;
  await t.page.goto('/admin/announcements');
  const form = t.page.getByTestId('announcement-form');
  await form.locator('[data-field=title]').fill(title);
  await form.locator('[data-field=body]').fill('<img src=x onerror=alert(1)> Friday, room 4.');
  // One class, not "Everyone": other specs measure pages at the same time (everyone: tests/api/student.test.mjs).
  await form.locator('[data-field=audience]').selectOption('ISE|4');
  await form.locator('[data-action=send]').click();
  await t.page.getByRole('dialog').getByRole('button', { name: 'Send' }).click();
  await expect(t.page.getByText(title).first()).toBeVisible();

  const p = await as(browser, s, { touch: true });
  let dialogs = 0; p.page.on('dialog', (d) => { dialogs += 1; d.dismiss(); });
  await p.page.goto('/dashboard');
  const bell = p.page.getByTestId('notification-bell');
  await expect(bell.getByTestId('bell-count')).toBeVisible();
  await bell.getByRole('button', { name: /Notifications/ }).click();
  await expect(bell.getByText(title)).toBeVisible();
  await expect(bell.getByText('<img src=x onerror=alert(1)> Friday, room 4.')).toBeVisible(); // shown as text
  await bell.getByTestId('mark-all-read').click();
  await expect(bell.getByTestId('bell-count')).toHaveCount(0);
  expect(dialogs).toBe(0);
  p.w.check(); t.w.check();
  await p.ctx.close(); await t.ctx.close();
});

test('Ask Steve opens and answers (mocked model)', async ({ browser }) => {
  const s = await student();
  const p = await as(browser, s, { touch: true });
  await p.page.goto('/topics/42');
  await expect(p.page.getByTestId('scene-lesson')).toBeVisible();
  await p.page.getByRole('button', { name: /^(Chat with Steve|Ask Steve)$/ }).first().click();
  const panel = p.page.getByRole('region', { name: 'Chat with Steve' }).or(p.page.locator('section[aria-label="Chat with Steve"]')).first();
  await panel.getByLabel('Message Steve').fill('What is a tuple?');
  await panel.getByRole('button', { name: 'Send' }).click();
  await expect(panel.getByText(/Mock Steve here \(lesson open\)\. You said: What is a tuple\?/)).toBeVisible({ timeout: 15000 });
  p.w.check(); await p.ctx.close();
});

test('sleeping server: the waking banner shows, then the page loads', async ({ browser }) => {
  const s = await student();
  const p = await as(browser, s);
  let held = 2; // the first two calls of /api/subjects get a bare 503, as from a sleeping host
  await p.page.route('**/api/subjects**', (r) => (held-- > 0 ? r.fulfill({ status: 503, body: 'Service Unavailable' }) : r.continue()));
  const w = watch(p.page, { allow: [/503/, /Service Unavailable/, /status of 503/] });
  await p.page.goto('/subjects');
  await expect(p.page.getByTestId('waking-banner')).toBeVisible();
  await expect(p.page.getByTestId('waking-banner')).toBeHidden({ timeout: 30000 });
  await expect(p.page.getByText('Database Management Systems').first()).toBeVisible();
  w.check(); await p.ctx.close();
});

// The race behind "1 of 2 students" under load: the monitor's first REST list is slow, two students
// join while it is in flight, and the stale list then arrives. Forced here by holding that answer.
test('monitor: a slow first list does not wipe students who joined meanwhile', async ({ browser }) => {
  const { ok } = await import('../lib/client.mjs');
  const { classTest, connect, ask, closeSockets } = await import('../lib/live.mjs');
  const a = await admin();
  const ct = (await classTest(a, { title: `Race ${unique('ct')}` }));
  const t = await as(browser, a);
  let release; const held = new Promise((r) => { release = r; });
  let stale = null;
  await t.page.route('**/api/admin/live-tests', async (route) => {
    const res = await route.fetch(); // taken now, before anyone joins
    stale = { status: res.status(), body: await res.text(), headers: res.headers() };
    await held;
    await route.fulfill(stale);
  });
  await t.page.goto(`/admin/live-tests?classTest=${ct.id}`);
  await expect.poll(() => stale !== null).toBe(true);
  for (const s of [await student(), await student()]) {
    const at = await ok('POST', `/class-tests/${ct.id}/join`, { token: s.token });
    const sock = await connect(s.token);
    await ask(sock, 'test:join', { attemptId: at.attempt_id });
  }
  await expect(t.page.locator('[data-testid=live-card]')).toHaveCount(2, { timeout: 15000 });
  const answered = t.page.waitForResponse('**/api/admin/live-tests');
  release();
  await answered;
  await t.page.waitForTimeout(500); // let React apply the stale list
  await expect(t.page.locator('[data-testid=live-card]')).toHaveCount(2);
  closeSockets();
  await t.ctx.close();
});

// GitHub run 13: an evaluation with too few attempts has no score, and the page said "score undefined%".
test('monitor: an evaluation that is not accepted says so, live and after a reload, with no broken score', async ({ browser }) => {
  const { ok } = await import('../lib/client.mjs');
  const { ask, closeSockets, connect } = await import('../lib/live.mjs');
  const a = await admin();
  const t = await as(browser, a);
  await t.page.goto('/admin/live-tests');
  await expect(t.page.getByTestId('live-status')).toHaveText('Live');
  const start = async () => {
    const s = await student({ cleared: false });
    const at = await ok('POST', '/assessments/evaluation/start', { token: s.token });
    const sock = await connect(s.token);
    expect((await ask(sock, 'test:join', { attemptId: at.attempt_id })).ok).toBe(true);
    const [one] = await answersFor(at.questions, (i) => (i === 0 ? true : null));
    expect((await ask(sock, 'test:answer', { attemptId: at.attempt_id, questionId: one.question_id, index: 0, response: one.response })).ok).toBe(true);
    return { s, at, one, card: t.page.locator(`[data-testid=live-card][data-attempt="${at.attempt_id}"]`) };
  };
  const ended = await start(); const handedIn = await start();
  await expect(ended.card).toContainText('Answered Q1');
  await ended.card.getByTestId('end-test').click();
  await t.page.getByRole('dialog').getByRole('button', { name: 'End test' }).click();
  await ok('POST', `/assessments/${handedIn.at.attempt_id}/submit`, { token: handedIn.s.token, body: { answers: [handedIn.one] } });
  const why = 'not accepted: too few questions attempted';
  const reads = async () => {
    await expect(ended.card.getByTestId('live-events')).toContainText(`Ended by an admin (${a.email}), ${why}`);
    await expect(handedIn.card.getByTestId('live-events')).toContainText(`Submitted, ${why}`);
    for (const x of [ended, handedIn]) expect(await x.card.innerText()).not.toMatch(/undefined|null|NaN|-%/);
  };
  await reads();
  await t.page.reload(); // now from the events saved in the database
  await reads();
  closeSockets();
  t.w.check(); await t.ctx.close();
});

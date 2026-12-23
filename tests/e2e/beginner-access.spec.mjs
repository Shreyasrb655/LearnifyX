// Phase 1C in the browser: "I don't know this yet" on every kind of evaluation question, what the server holds of it, what
// survives a reload, a lost connection, a second device, a broken SQL engine and the teacher's "End test", and the way of
// an honest beginner into the lessons. Numbers in names: PHASE1C_PROMPT.md B14, A9.
import { test, expect } from '@playwright/test';
import { ok } from '../lib/client.mjs';
import { admin, answersFor, closeDb, db, fromJson, student } from '../lib/users.mjs';
import { dbTarget } from '../lib/env.mjs';
import { freePort, services, startApi, stop } from '../lib/services.mjs';
import { fault, faultEnv } from '../lib/sql-faults.mjs';
import { answer } from './steps.mjs';
import { looksRight, signInAs, watch } from './lib.mjs';

test.afterAll(closeDb);
test.setTimeout(180000);

const dot = (page, i) => page.locator(`[data-q-dot="${i}"]`);
const toggle = (page) => page.getByTestId('unsure-toggle');
const counts = (page) => page.getByTestId('eval-counts');
const go = async (page, i) => { await dot(page, i).click(); await expect(page.getByTestId('eval-runner')).toHaveAttribute('data-index', String(i)); };
const kindOf = async (page, i) => { await go(page, i); return (await page.getByTestId('eval-question').getAttribute('data-eval-kind')).replace(/^(task|scene)_/, ''); };
const press = async (page) => { await toggle(page).click(); await page.waitForTimeout(450); }; // longer than the guard against a double press
const attemptOf = async (u) => (await db().query("SELECT * FROM assessment_attempts WHERE user_id = ? AND kind = 'evaluation' ORDER BY id DESC LIMIT 1", [u.id]))[0][0];
const liveRow = async (id, i) => { const [[r]] = await db().query('SELECT response, self_report FROM test_live_answers WHERE attempt_id = ? AND question_index = ?', [id, i]); return r ? [fromJson(r.response) === null ? 'none' : 'answer', r.self_report] : null; };
const open = async (page) => { await page.goto('/assessments/evaluation'); await page.getByTestId('start-test').click(); await expect(page.getByTestId('eval-runner')).toBeVisible(); };
const handIn = async (page) => {
  await page.getByTestId('finish-now').or(page.getByTestId('submit-test')).first().click();
  const anyway = page.getByTestId('submit-anyway');
  if (await anyway.isVisible({ timeout: 1500 }).catch(() => false)) await anyway.click();
};
const newPage = async (browser, u, over = {}) => { const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 }, ...over })).newPage(); await signInAs(page, u); return page; };
/** One evaluation handed in through the API with every question "unsure". */
const honest = async (u) => {
  const at = await ok('POST', '/assessments/evaluation/start', { token: u.token });
  return ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: at.questions.map((q) => ({ question_id: q.question_id, response: null, self_report: 'unsure' })) } });
};

test('B01-B08, C01: every format: untouched, started and answered questions become unsure and come back; a reload keeps it; only the choice is sent', async ({ page }) => {
  const u = await student({ cleared: false });
  await signInAs(page, u); await open(page);
  const { id } = await attemptOf(u);
  const total = await page.locator('[data-q-dot]').count();
  const seen = new Set();
  for (let i = 0; i < total; i += 1) {
    const kind = await kindOf(page, i);
    if (seen.has(kind)) continue;
    seen.add(kind);
    await expect(dot(page, i)).toHaveAttribute('data-state', 'untouched');
    await press(page);
    await expect(dot(page, i)).toHaveAttribute('data-state', 'unsure');
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('unsure-note')).toContainText("That's okay. This won't be marked as a wrong answer.");
    await expect.poll(() => liveRow(id, i), `${kind}: untouched`).toEqual(['none', 'unsure']);
    await press(page);
    await expect(dot(page, i)).toHaveAttribute('data-state', 'untouched');
    if (['agent_run', 'search_order', 'sql_query', 'normalise'].includes(kind)) {
      await answer(page, { fragment: true });
      await expect(dot(page, i)).toHaveAttribute('data-state', 'in_progress');
      await press(page); await expect(dot(page, i)).toHaveAttribute('data-state', 'unsure');
      await press(page); await expect(dot(page, i)).toHaveAttribute('data-state', 'in_progress');
    }
    await press(page); // working on the question again takes the choice back by itself
    await answer(page);
    await expect(dot(page, i)).toHaveAttribute('data-state', /counted|in_progress/);
    if (await dot(page, i).getAttribute('data-state') !== 'counted') await answer(page);
    await expect(dot(page, i), kind).toHaveAttribute('data-state', 'counted');
    await expect.poll(() => liveRow(id, i), `${kind}: answered`).toEqual(['answer', null]);
    await press(page);
    await expect.poll(() => liveRow(id, i), `${kind}: answered, then unsure`).toEqual(['none', 'unsure']);
    await press(page);
    await expect(dot(page, i), `${kind}: the answer is back`).toHaveAttribute('data-state', 'counted');
    await expect.poll(() => liveRow(id, i)).toEqual(['answer', null]);
    await press(page);
  }
  expect([...seen].sort()).toEqual(['agent_run', 'having_slider', 'join_pick', 'normalise', 'search_order', 'sql_query', 'tap_rows'].filter((k) => seen.has(k)));
  expect(seen.size).toBeGreaterThanOrEqual(5);
  const n = seen.size;
  await expect(counts(page)).toHaveText(`0 attempted · ${n} unsure · ${total - n} remaining`);
  // a double press is one press
  const i = total - 1; await go(page, i); const was = await dot(page, i).getAttribute('data-state');
  await toggle(page).dblclick(); await page.waitForTimeout(450);
  expect(await dot(page, i).getAttribute('data-state')).toBe(was === 'unsure' ? 'counted' : 'unsure');
  if (was !== 'unsure') await press(page); else await press(page);
  expect(await dot(page, i).getAttribute('data-state')).toBe(was);
  // keyboard: the same button with Enter
  await toggle(page).focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(450); await page.keyboard.press('Enter'); await page.waitForTimeout(450);
  expect(await dot(page, i).getAttribute('data-state')).toBe(was);

  await page.reload();
  await page.getByTestId('start-test').click();
  await expect(page.locator('[data-state="unsure"]')).toHaveCount(n);
  const body = page.waitForRequest(/\/submit$/);
  await handIn(page);
  const sent = JSON.parse((await body).postData()).answers;
  expect(sent.length).toBe(n);
  for (const a of sent) expect(a).toEqual({ question_id: a.question_id, response: null, self_report: 'unsure' });
  await expect(page.getByTestId('eval-attempted')).toContainText(`0 of 11 questions attempted, ${n} marked "I don't know this yet"`);
});

test('G02, C03, C06: answered, connection lost, "I don\'t know", connected again, the teacher ends the test: unsure, and it says it does not count', async ({ page }) => {
  const u = await student({ cleared: false }); const t = await admin();
  let lost = false; let last; let connections = 0;
  await page.routeWebSocket(/\/socket\.io\//, (ws) => { const server = ws.connectToServer(); ws.onMessage((m) => { if (!lost) server.send(m); }); last = ws; connections += 1; });
  await signInAs(page, u); await open(page);
  const { id } = await attemptOf(u);
  await go(page, 0); await answer(page); await expect(dot(page, 0)).toHaveAttribute('data-state', 'counted');
  await expect.poll(() => liveRow(id, 0)).toEqual(['answer', null]);
  lost = true;
  await press(page); await page.waitForTimeout(1200);
  await go(page, 1); await press(page); await page.waitForTimeout(1200); // never touched, chosen while offline
  expect([await liveRow(id, 0), await liveRow(id, 1)]).toEqual([['answer', null], null]);
  const before = connections; lost = false; await last.close();
  await expect.poll(() => connections).toBeGreaterThan(before);
  await expect.poll(() => liveRow(id, 0)).toEqual(['none', 'unsure']);
  await expect.poll(() => liveRow(id, 1)).toEqual(['none', 'unsure']);
  await ok('POST', `/admin/live-tests/${id}/end`, { token: t.token });
  await expect(page.getByTestId('eval-not-accepted')).toContainText('Your teacher ended this test.');
  await expect(page.getByTestId('eval-next-step')).toContainText('does not count for or against you');
  await expect(page.getByTestId('eval-attempted')).toContainText('0 of 11 questions attempted, 2 marked');
  await expect(page.getByTestId('eval-not-accepted')).not.toContainText(/once more|one more/i);
  await expect(page.getByTestId('start-learning')).toHaveCount(0);
});

test('G02, C02: what a second device answered stays when the first one, still showing "I don\'t know", comes back', async ({ browser }) => {
  const u = await student({ cleared: false });
  const a = await newPage(browser, u); let last; let dead = false; let connections = 0; // while it is dead, nothing this page sends arrives
  await a.routeWebSocket(/\/socket\.io\//, (ws) => { const server = ws.connectToServer(); ws.onMessage((m) => { if (!dead) server.send(m); }); last = ws; connections += 1; });
  await open(a); const { id } = await attemptOf(u);
  await go(a, 0); await answer(a); await expect.poll(() => liveRow(id, 0)).toEqual(['answer', null]);
  await press(a); await expect.poll(() => liveRow(id, 0)).toEqual(['none', 'unsure']);
  dead = true;

  const b = await newPage(browser, u); await open(b);
  await expect(dot(b, 0)).toHaveAttribute('data-state', 'unsure');
  await go(b, 0); await answer(b); await expect(dot(b, 0)).toHaveAttribute('data-state', 'counted');
  await expect.poll(() => liveRow(id, 0)).toEqual(['answer', null]);
  const n = connections; dead = false; await last.close();
  await expect.poll(() => connections).toBeGreaterThan(n); await a.waitForTimeout(2500);
  expect(await liveRow(id, 0)).toEqual(['answer', null]);
  // Opened again, the first device shows that answer too.
  await a.reload(); await a.getByTestId('start-test').click();
  await expect(dot(a, 0)).toHaveAttribute('data-state', 'counted');
  await a.context().close(); await b.context().close();
});

test('G03, C09: the server cannot check SQL: the "unsure" and the answers stay, also after closing the page, and the same button hands in once', async ({ browser }) => {
  const s = services(); const u = await student({ cleared: false });
  const api = await startApi({ db: dbTarget(), port: await freePort(), mlUrl: s.ml, webUrl: s.web, smtpPort: s.smtpPort, name: 'api-beginner-fault', env: faultEnv() });
  try {
    const page = await newPage(browser, u);
    await page.route('**/api/assessments/*/submit', (r) => r.continue({ url: `${api.url}${new URL(r.request().url()).pathname}` }));
    await open(page); const { id } = await attemptOf(u);
    let sql = -1; for (let i = 0; i < 11 && sql < 0; i += 1) if (await kindOf(page, i) === 'sql_query') sql = i;
    await answer(page);
    const others = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter((i) => i !== sql).slice(0, 6);
    for (const i of others) { await go(page, i); await toggle(page).click(); }
    fault({ crash: 'start' });
    await handIn(page);
    await expect(page.getByRole('alert')).toHaveText("We couldn't finish checking your answer. Your answers are saved. Please try again.");
    await expect(counts(page)).toHaveText('1 attempted · 6 unsure · 4 remaining');
    for (const i of others) expect(await liveRow(id, i)).toEqual(['none', 'unsure']);
    await page.context().close();
    const again = await newPage(browser, u); await open(again);
    await expect(counts(again)).toHaveText('1 attempted · 6 unsure · 4 remaining');
    fault(); await handIn(again);
    await expect(again.getByTestId('eval-rejected-title')).toContainText('Your answers are saved.');
    const row = await attemptOf(u); expect([row.id, row.status, row.addressed_count]).toEqual([id, 'abandoned', 7]);
    await again.context().close();
  } finally { fault(); stop(api.child); }
});

test('C04, A6: a lost reply shows the same rejection; when the gate cannot be asked, the page offers to check again and claims nothing', async ({ page }) => {
  const u = await student({ cleared: false }); await honest(u);
  await signInAs(page, u); await page.goto('/assessments/evaluation');
  await expect(page.getByTestId('gate-once-more')).toContainText("use \"I don't know this yet\" wherever you need to");
  await page.getByTestId('start-test').click();
  for (let i = 0; i < 7; i += 1) { await go(page, i); await toggle(page).click(); }
  await page.route('**/submit', async (r) => { await r.fetch(); await r.abort('connectionreset'); }, { times: 1 });
  await handIn(page);
  await expect(page.getByRole('alert')).toContainText('Could not submit');
  await page.route('**/assessments/evaluation/status', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"success":false,"message":"down"}' }));
  await page.getByTestId('finish-now').or(page.getByTestId('submit-test')).first().click();
  await page.getByTestId('submit-anyway').click();
  await expect(page.getByTestId('eval-attempted')).toContainText('0 of 11 questions attempted, 7 marked');
  await expect(page.getByTestId('gate-unknown')).toBeVisible();
  await expect(page.getByTestId('start-learning')).toHaveCount(0);
  await expect(page.getByTestId('eval-not-accepted')).not.toContainText(/locked|once more/i);
  await page.unroute('**/assessments/evaluation/status');
  await page.getByTestId('gate-check-again').click();
  await expect(page.getByTestId('start-learning')).toBeVisible();
  await expect(page.getByTestId('eval-rejected-title')).toContainText("Let's start from the basics.");
  const [[n]] = await db().query('SELECT COUNT(*) AS n FROM assessment_attempts WHERE user_id = ?', [u.id]); expect(n.n).toBe(2);
});

test('G08: the results of an accepted evaluation say "You said you didn\'t know this yet", neutral, and the topic is not assessed', async ({ page }) => {
  const u = await student({ cleared: false });
  await signInAs(page, u); await open(page);
  const at = await attemptOf(u); const again = await ok('POST', '/assessments/evaluation/start', { token: u.token });
  const lastTopic = again.questions.at(-1).topic_id;
  const right = new Map((await answersFor(again.questions, () => true)).map((a) => [a.question_id, a.response]));
  await page.evaluate(([key, d]) => localStorage.setItem(key, JSON.stringify(d)), [`learnifyx.assessment.${at.id}`, // a draft from before the deploy: no "unsure" in it (G07)
    { index: 0, times: {}, answers: Object.fromEntries(again.questions.filter((q) => q.topic_id !== lastTopic).map((q) => [q.question_id, right.get(q.question_id)])) }]);
  await page.reload(); await page.getByTestId('start-test').click();
  for (const [i, q] of again.questions.entries()) if (q.topic_id === lastTopic) { await go(page, i); await toggle(page).click(); }
  await handIn(page);
  const review = page.getByTestId('evaluation-review');
  await expect(review).toBeVisible({ timeout: 60000 });
  const said = review.locator('[data-review-correct="unsure"]');
  await expect(said).toHaveCount(again.questions.filter((q) => q.topic_id === lastTopic).length);
  await said.first().getByRole('button').evaluate((b) => b.click());
  await expect(said.first()).toContainText("You said you didn't know this yet");
  await expect(said.first()).not.toContainText(/Not quite|Skipped|Correct/);
  expect(await said.first().locator('span').first().getAttribute('class')).not.toMatch(/red|positive/);
  await expect(page.locator('main')).toContainText('not assessed yet');
});

test('the teacher\'s live card counts "I don\'t know" apart from answers', async ({ browser }) => {
  const u = await student({ cleared: false }); const t = await admin();
  const teacher = await newPage(browser, t); await teacher.goto('/admin/live-tests');
  const page = await newPage(browser, u); await open(page); const { id } = await attemptOf(u);
  await go(page, 0); await press(page); await go(page, 1); await press(page);
  const card = teacher.locator(`[data-attempt="${id}"]`).or(teacher.locator('article, li, section').filter({ hasText: u.email })).first();
  await expect(card.getByTestId('live-unsure')).toHaveText('2 "I don\'t know yet"');
  await expect(card.getByTestId('live-answered')).toContainText('0 / 11');
  await expect(card).not.toContainText(/2 answered|wrong/i);
  await teacher.context().close(); await page.context().close();
});

for (const width of [360, 390, 1366]) {
  test(`the question and the rejection page at ${width} px: nothing cut off, buttons of 44 px`, async ({ browser }) => {
    const u = await student({ cleared: false });
    const page = await newPage(browser, u, width < 700 ? { viewport: { width, height: 800 }, hasTouch: true, isMobile: true } : {});
    const w = watch(page); await open(page);
    await press(page);
    expect((await toggle(page).boundingBox()).height).toBeGreaterThanOrEqual(44);
    await looksRight(page, { touch: width < 700 });
    for (let i = 1; i < 7; i += 1) { await go(page, i); await toggle(page).click(); }
    await handIn(page);
    await expect(page.getByTestId('eval-next-step')).toContainText("You're still getting familiar with these topics.");
    await looksRight(page, { touch: width < 700 });
    expect((await page.getByTestId('eval-retake').boundingBox()).height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: `test-results/beginner-first-${width}.png`, fullPage: true });
    w.check(); await page.context().close();
  });
}

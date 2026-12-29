// Phase 6, step 3.2: what a student keeps when something fails. A lesson step whose save fails or whose reply is lost, the lesson without
// Steve's chat, his voice or the ML service, a deep link before the evaluation, and a class test whose results are not open yet.
// Hand-ins with a lost reply: lost-reply.spec.mjs. The rules behind the next idea and class tests: tests/db/next-idea.test.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { api, ok } from '../lib/client.mjs';
import { BACKEND, dbTarget } from '../lib/env.mjs';
import { classTest, closeSockets } from '../lib/live.mjs';
import { freePort, services, startApi, stop } from '../lib/services.mjs';
import { admin, answersFor, closeDb, db, student } from '../lib/users.mjs';
import { signInAs, watch } from './lib.mjs';

test.afterAll(async () => { closeSockets(); await closeDb(); });
test.setTimeout(150000);

const SQL = 42;
const content = (name) => JSON.parse(fs.readFileSync(path.join(BACKEND, 'scripts/content', `ise4_${name}.json`), 'utf8')).topics[0];
const lesson = (page) => page.getByTestId('scene-lesson');
const part = (page, id) => page.locator(`[data-scene-id="${id}"]`).first();
const at = (page, mission, phase = 'mission') => expect.poll(() => lesson(page).evaluate((e) => `${e.dataset.mission} ${e.dataset.phase}`), { timeout: 30000 }).toBe(`${mission} ${phase}`);
const discovery = (u) => ok('PUT', `/personalise/topics/${SQL}/approach`, { token: u.token, body: { approach: 'discovery' } });
const saved = async (u) => (await db().query("SELECT mission_id, COUNT(*) AS n FROM mission_events WHERE user_id = ? AND outcome = 'completed' GROUP BY mission_id", [u.id]))[0].map((r) => `${r.mission_id}:${r.n}`).sort();
const record = (page, u) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), `learnifyx.scene.u${u.id}.${SQL}`);
async function open(browser, u, allow = []) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 844 } }); const page = await ctx.newPage();
  const w = watch(page, { allow }); await signInAs(page, u); return { ctx, page, w };
}

// ---------- a lesson step that is not saved, or whose reply is lost ----------
/** The first two steps of the SQL lesson, where the first step's save meets `fail`. */
async function twoSteps(browser, fail) {
  const u = await student(); await discovery(u);
  const { ctx, page } = await open(browser, u);
  const sent = [];
  await page.route(`**/api/personalise/topics/${SQL}/missions`, async (r) => { sent.push(r.request().postDataJSON().mission_id); if (sent.length === 1) await fail(r); else await r.continue(); });
  await page.goto(`/topics/${SQL}`); await at(page, 'tables-1'); await part(page, 'emp-row-1').click();
  await at(page, 'tables-2'); await expect(page.getByTestId('lesson-xp')).toHaveText('10'); // the student goes on
  await part(page, 'emp-col-salary').click(); await at(page, 'tables-3'); // the next step, saved as usual
  await expect.poll(() => saved(u), { timeout: 15000 }).toContain('tables-2:1');
  return { u, ctx, page };
}
const noConnection = (r) => r.abort('internetdisconnected');
for (const [what, fail] of [['the save fails (no connection)', noConnection], ['the save succeeds, and its reply is lost', async (r) => { await r.fetch(); await r.abort('connectionreset'); }]]) {
  test(`a lesson step, ${what}: the student goes on, nothing is saved or paid twice`, async ({ browser }) => {
    const { u, ctx, page } = await twoSteps(browser, fail);
    // Opened again: the same place in the record, nothing paid or saved twice.
    await page.reload(); await expect(page.getByTestId('lesson-xp')).toHaveText('20');
    expect((await record(page, u)).done).toEqual(['tables-1', 'tables-2']);
    await page.waitForTimeout(3000); const rows = await saved(u); expect(rows.filter((x) => !x.endsWith(':1'))).toEqual([]);
    expect(rows).toEqual(['tables-1:1', 'tables-2:1']);
    const { ideas } = await ok('GET', `/personalise/topics/${SQL}/next`, { token: u.token }); expect(ideas.find((x) => x.id === 'ch-tables').state).toBe('practised');
    await ctx.close();
  });
}
// ---------- a step that is not saved waits in the browser and is sent again (frontend/src/services/stepQueue.js); @phone: also in WebKit ----------
const order = async (u) => (await db().query('SELECT mission_id FROM mission_events WHERE user_id = ? ORDER BY id', [u.id]))[0].map((r) => r.mission_id);
const keptId = (page) => page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('learnifyx.steps.')))).step.event_id);
const kept = (page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('learnifyx.steps.')).length);
const firstTwo = async (page) => {
  await at(page, 'tables-1'); await part(page, 'emp-row-1').click();
  await at(page, 'tables-2'); await part(page, 'emp-col-salary').click(); await at(page, 'tables-3');
};
/** What this browser context sends to save a step: mission, the id of this play, and whose login it used. */
const listen = (ctx) => {
  const sent = [];
  ctx.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/missions')) { const b = r.postDataJSON(); sent.push({ id: b.mission_id, event: b.event_id, login: JSON.parse(Buffer.from(r.headers().authorization.split('.')[1], 'base64url')).id }); } });
  return sent;
};
/** Signs in on the page, as a student does. */
const signInOn = async (page, u) => { await page.goto('/login'); await page.getByLabel('Email').fill(u.email); await page.getByLabel('Password', { exact: true }).fill(u.password); await page.getByRole('button', { name: /^Sign in/i }).click(); await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible({ timeout: 20000 }); };
test('a lesson step whose save failed goes out before the next step, and both arrive in order @phone', async ({ browser }) => {
  const { u, ctx, page } = await twoSteps(browser, noConnection);
  await expect.poll(() => order(u), { timeout: 10000 }).toEqual(['tables-1', 'tables-2']); await expect.poll(() => kept(page)).toBe(0);
  await ctx.close();
});
test('two steps without a connection: both arrive in order as soon as it is back, without a tap @phone', async ({ browser }) => {
  const u = await student(); await discovery(u); const { ctx, page } = await open(browser, u);
  await page.goto(`/topics/${SQL}`); await at(page, 'tables-1'); await page.waitForLoadState('networkidle');
  await ctx.setOffline(true); await firstTwo(page); await expect(page.getByTestId('lesson-xp')).toHaveText('20'); expect(await order(u)).toEqual([]);
  await ctx.setOffline(false);
  await expect.poll(() => order(u), { timeout: 10000 }).toEqual(['tables-1', 'tables-2']);
  await page.waitForTimeout(1500); expect(await order(u)).toEqual(['tables-1', 'tables-2']); expect(await kept(page)).toBe(0);
  await ctx.close();
});
test('a step that was saved while its reply got lost is sent again, and there is one of it @phone', async ({ browser }) => {
  const u = await student(); await discovery(u); const { ctx, page } = await open(browser, u); const sent = listen(ctx); let first = true;
  await page.route(`**/api/personalise/topics/${SQL}/missions`, async (r) => { if (!first) return r.continue(); first = false; await r.fetch(); return r.abort('connectionreset'); });
  await page.goto(`/topics/${SQL}`); await firstTwo(page);
  await expect.poll(() => sent.map((x) => x.id), { timeout: 10000 }).toEqual(['tables-1', 'tables-1', 'tables-2']); expect(sent[0].event).toMatch(/^[\w.-]{8,64}$/); expect(sent[1].event).toBe(sent[0].event); expect(sent[2].event).not.toBe(sent[0].event);
  await expect.poll(() => order(u)).toEqual(['tables-1', 'tables-2']); await ctx.close();
});
test('P6-02: the first request is still under way when its second try is saved, and arrives after it: one step @phone', async ({ browser }) => {
  const u = await student(); await discovery(u); const { ctx, page } = await open(browser, u); let late = null;
  await page.route(`**/api/personalise/topics/${SQL}/missions`, (r) => { if (late) return r.continue(); late = r.request().postDataJSON(); return r.abort('timedout'); }); // the page gives up on it
  await page.goto(`/topics/${SQL}`); await firstTwo(page); await expect.poll(() => order(u), { timeout: 10000 }).toEqual(['tables-1', 'tables-2']);
  await ok('POST', `/personalise/topics/${SQL}/missions`, { token: u.token, body: late }); expect(await order(u)).toEqual(['tables-1', 'tables-2']); await ctx.close();
});
test('the same step played twice without a connection counts twice @phone', async ({ browser }) => {
  const u = await student(); await discovery(u); const { ctx, page } = await open(browser, u); let lost = true;
  await page.route(`**/api/personalise/topics/${SQL}/missions`, (r) => (lost ? noConnection(r) : r.continue()));
  for (let i = 0; i < 2; i += 1) { await page.goto(`/topics/${SQL}?chapter=ch-tables`); await at(page, 'tables-1'); await part(page, 'emp-row-1').click(); await at(page, 'tables-2'); }
  expect(await order(u)).toEqual([]); lost = false;
  await part(page, 'emp-col-salary').click(); await at(page, 'tables-3');
  await expect.poll(() => order(u), { timeout: 10000 }).toEqual(['tables-1', 'tables-1', 'tables-2']); await ctx.close();
});
test('two tabs come back online together: every step is sent by one of them, once @phone', async ({ browser }) => {
  const u = await student(); await discovery(u); const { ctx, page } = await open(browser, u); const sent = listen(ctx);
  const other = await ctx.newPage(); await signInAs(other, u);
  await page.goto(`/topics/${SQL}`); await at(page, 'tables-1'); await other.goto(`/topics/${SQL}?chapter=ch-join`); await at(other, 'join-1');
  await page.bringToFront(); await page.waitForLoadState('networkidle'); await other.waitForLoadState('networkidle');
  await ctx.setOffline(true); await firstTwo(page); await expect(page.getByTestId('lesson-xp')).toHaveText('20'); sent.length = 0;
  await ctx.setOffline(false);
  await expect.poll(() => order(u), { timeout: 10000 }).toEqual(['tables-1', 'tables-2']);
  await page.waitForTimeout(2000); expect(await order(u)).toEqual(['tables-1', 'tables-2']); expect(sent.map((x) => x.id)).toEqual(['tables-1', 'tables-2']); await ctx.close();
});
test('a student\'s waiting step never goes out with another student\'s login, and arrives when that student signs in again @phone', async ({ browser }) => {
  const a = await student(); const b = await student({ device_id: a.device_id }); await discovery(a); await discovery(b); // one computer, two students
  const { ctx, page } = await open(browser, a); const sent = listen(ctx);
  await page.goto(`/topics/${SQL}`); await at(page, 'tables-1'); await page.waitForLoadState('networkidle');
  const old = await ctx.newPage(); await old.goto('/login'); // a second tab, used below while this one still shows the first student
  await ctx.setOffline(true); await part(page, 'emp-row-1').click(); await at(page, 'tables-2');
  const signIn = (u) => signInOn(page, u);
  await page.getByRole('button', { name: 'Sign Out' }).click(); await expect.poll(() => old.evaluate(() => localStorage.getItem('token'))).toBe(null);
  const made = await keptId(old); sent.length = 0; await ctx.setOffline(false); await old.close();
  await signIn(b); await page.goto(`/topics/${SQL}`); await at(page, 'tables-1'); await part(page, 'emp-row-1').click(); await at(page, 'tables-2'); await part(page, 'emp-col-salary').click(); await at(page, 'tables-3');
  await expect.poll(() => order(b)).toEqual(['tables-1', 'tables-2']); await page.waitForTimeout(1500);
  expect([await order(a), await order(b), await kept(page)]).toEqual([[], ['tables-1', 'tables-2'], 1]); expect(sent.every((x) => x.login === b.id)).toBe(true);
  await page.getByRole('button', { name: 'Sign Out' }).click(); await expect(page).toHaveURL(/\/login$/); await signIn(a);
  await expect.poll(() => order(a), { timeout: 10000 }).toEqual(['tables-1']); await expect.poll(() => kept(page)).toBe(0); expect(await order(b)).toEqual(['tables-1', 'tables-2']);
  expect(sent.at(-1)).toEqual({ id: 'tables-1', event: made, login: a.id }); await ctx.close();
});
test('another student signed in in a second tab: the lesson still open in the first tab sends nothing with that login @phone', async ({ browser }) => {
  const a = await student(); const b = await student({ device_id: a.device_id }); await discovery(a);
  const { ctx, page } = await open(browser, a); const sent = listen(ctx);
  await page.goto(`/topics/${SQL}`); await at(page, 'tables-1'); await page.waitForLoadState('networkidle');
  await page.evaluate((t) => localStorage.setItem('token', t), b.token); // what the sign-in in the other tab leaves
  await part(page, 'emp-row-1').click(); await at(page, 'tables-2'); await page.waitForTimeout(1500);
  expect([sent, await order(a), await order(b), await kept(page)]).toEqual([[], [], [], 1]); await ctx.close();
});
/** What the server holds of a student's lessons: rows per table. */
const has = async (u) => Object.fromEntries(await Promise.all(['mission_events', 'misconception_events', 'approach_choices', 'learner_profiles'].map(async (t) => [t, (await db().query(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`, [u.id]))[0][0].n])));
/** What this tab sends about lessons (not what it reads). */
const writes = (page) => { const sent = []; page.on('request', (r) => { if (r.method() !== 'GET' && r.url().includes('/api/personalise/')) sent.push(`${r.method()} ${new URL(r.url()).pathname.split('/').at(-1)}`); }); return sent; };
test('another student signs in in a second tab, then a mistake, a finished step and the first tab is closed: nothing of it is theirs, and the finished step waits for its own student @phone', async ({ browser, browserName }) => {
  const a = await student(); const b = await student({ device_id: a.device_id }); await discovery(a);
  const { ctx, page } = await open(browser, a);
  // The first student plays up to a guess whose wrong answer is a known misconception.
  await page.goto(`/topics/${SQL}?chapter=ch-agg`); await at(page, 'agg-1'); await part(page, 'group-btn').click();
  await at(page, 'agg-2'); await page.getByTestId('predict-chip-research').first().click(); await part(page, 'agg-avg').click(); await at(page, 'agg-3');
  const bar = part(page, 'htick-50000'); await bar.scrollIntoViewIfNeeded(); const box = await bar.boundingBox(); await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await at(page, 'agg-4'); await expect.poll(() => order(a)).toEqual(['agg-1', 'agg-2', 'agg-3']); await page.waitForLoadState('networkidle');
  const second = await ctx.newPage(); await second.goto('/dashboard'); await second.getByRole('button', { name: 'Sign Out' }).click(); await expect(second).toHaveURL(/\/login$/);
  await signInOn(second, b); await second.waitForLoadState('networkidle'); const before = [await has(a), await has(b)];

  await page.bringToFront(); const sent = writes(page);
  await page.getByTestId('predict-chip-yes').first().click(); // the mistake
  await part(page, 'where-avg-btn').click(); await at(page, 'agg-5'); // the finished step
  await page.getByTestId('predict-chip-research').first().click(); await page.waitForTimeout(1000); // the next one is begun, and left:
  const webkit = browserName === 'webkit'; if (webkit) await page.goto('about:blank'); // Playwright's WebKit hangs on closing a tab with its handlers: there the tab leaves the page first
  const closed = page.waitForEvent('close'); await page.close({ runBeforeUnload: !webkit }); await closed; await second.waitForTimeout(1500);
  expect({ sent, a: await has(a), b: await has(b) }).toEqual({ sent: [], a: before[0], b: before[1] }); expect(await kept(second)).toBe(1);

  await second.getByRole('button', { name: 'Sign Out' }).click(); await expect(second).toHaveURL(/\/login$/); await signInOn(second, a);
  const all = ['agg-1', 'agg-2', 'agg-3', 'agg-4']; await expect.poll(() => order(a), { timeout: 10000 }).toEqual(all); await expect.poll(() => kept(second), { timeout: 10000 }).toBe(0); await second.waitForTimeout(1500); // the row is there before the page has its reply
  expect({ a: await order(a), waits: await kept(second), b: await has(b) }).toEqual({ a: all, waits: 0, b: before[1] }); await ctx.close();
});
test('another student is signed in now: the old lesson tab asks for no new start and changes no approach of theirs, and the lesson itself goes on @phone', async ({ browser }) => {
  const a = await student(); const b = await student({ device_id: a.device_id }); await discovery(a); await ok('PUT', `/personalise/topics/${SQL}/approach`, { token: b.token, body: { approach: 'story' } });
  const { ctx, page } = await open(browser, a);
  await page.goto(`/topics/${SQL}`); await at(page, 'tables-1'); await page.waitForLoadState('networkidle');
  await page.evaluate((t) => localStorage.setItem('token', t), b.token); const before = await has(b); const sent = writes(page);
  await part(page, 'emp-col-salary').click(); // a step is begun, and left by the change of approach
  await page.getByTestId('approach-switch').click(); await page.getByTestId('approach-item-worked_example').click(); await expect(lesson(page)).toHaveAttribute('data-approach', 'worked_example');
  await page.getByTestId('approach-switch').click(); await page.getByTestId('revision-toggle').click(); await expect(page.getByTestId('approach-switch')).toBeEnabled(); // exam revision asks the server for a new start
  await page.waitForTimeout(1500); expect({ sent, b: await has(b) }).toEqual({ sent: [], b: before }); await expect(lesson(page)).toHaveAttribute('data-approach', 'worked_example');
  const [rows] = await db().query('SELECT approach FROM approach_choices WHERE user_id = ? AND topic_id = ? ORDER BY id DESC LIMIT 1', [b.id, SQL]); expect(rows[0].approach).toBe('story'); await ctx.close();
});
test('"What to do next" knows a step that arrived late @phone', async ({ browser }) => {
  const u = await student(); await discovery(u); const { ctx, page } = await open(browser, u); let lost = true;
  const state = async () => (await ok('GET', `/personalise/topics/${SQL}/next`, { token: u.token })).ideas.find((x) => x.id === 'ch-tables').state;
  await page.route(`**/api/personalise/topics/${SQL}/missions`, async (r) => { if (lost) return noConnection(r); await new Promise((x) => setTimeout(x, 1500)); return r.continue(); }); // slow: the page must ask after it, not beside it
  await page.goto(`/topics/${SQL}`); await at(page, 'tables-1'); await part(page, 'emp-row-1').click(); await at(page, 'tables-2'); expect(await state()).toBe('new');
  // The lesson as finished on this browser: opened again, it ends with "What to do next".
  const all = content('dbms_sql_scene').scene.chapters; const done = all.flatMap((c) => c.missions.map((m) => m.id));
  await page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), ...v })), [`learnifyx.scene.u${u.id}.${SQL}`, { done, chapters: all.map((c) => c.id), chapter: all.length - 1, maxChapter: all.length - 1, mission: 0, finished: true }]);
  lost = false; await page.reload();
  await expect(page.getByTestId('next-steps')).toBeVisible({ timeout: 20000 }); await expect(page.getByTestId('idea-ch-tables')).toHaveAttribute('data-state', 'practised'); expect(await state()).toBe('practised');
  await ctx.close();
});

// ---------- the lesson without its helpers ----------
test('Steve\'s chat does not answer: the lesson says so and stays usable', async ({ browser }) => {
  const u = await student(); await discovery(u);
  const { ctx, page, w } = await open(browser, u, [/503/]);
  await page.route('**/api/steve/chat', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Steve is resting right now.' }) }));
  await page.goto(`/topics/${SQL}`); await at(page, 'tables-1');
  await page.getByTestId('ask-steve').click(); const box = page.getByLabel('Message Steve'); await box.fill('Who invented tables, and why in California?'); await box.press('Enter');
  const chat = page.getByRole('dialog', { name: 'Ask Steve' }); await expect(chat).toContainText('Steve is resting right now.', { timeout: 20000 }); await expect(chat.getByRole('button', { name: /again|retry/i })).toBeVisible();
  await chat.getByRole('button', { name: 'Close chat' }).click(); await expect(chat).toHaveCount(0);
  await part(page, 'emp-row-1').click(); await at(page, 'tables-2'); await expect(page.getByTestId('lesson-xp')).toHaveText('10');
  w.check(); await ctx.close();
});

for (const [what, broken] of [['reports an error for every line', 'error'], ['never starts to speak', 'silent'], ['does not exist in the browser', 'none']]) test(`the voice ${what}: captions still come and the lesson goes on`, async ({ browser }) => {
  const u = await student(); await discovery(u);
  const { ctx, page, w } = await open(browser, u);
  await page.addInitScript(([id, how]) => {
    localStorage.setItem(`learnifyx.steveVoice.${id}`, JSON.stringify({ muted: false, talk: 'normal' })); // the voice is on
    const fake = { getVoices: () => [], cancel() {}, addEventListener() {}, removeEventListener() {}, speak(line) { window.__lines = (window.__lines ?? 0) + 1; if (how === 'error') setTimeout(() => line.onerror?.({ error: 'synthesis-failed' }), 0); } };
    if (how === 'none') { delete Window.prototype.speechSynthesis; delete window.speechSynthesis; } else Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: fake });
  }, [u.id, broken]);
  await page.goto(`/topics/${SQL}`); await at(page, 'tables-1');
  await expect(page.getByTestId('steve-caption').first()).toBeAttached({ timeout: 15000 });
  await part(page, 'emp-row-1').click(); await at(page, 'tables-2');
  await part(page, 'emp-col-salary').click(); await at(page, 'tables-3');
  if (broken === 'none') expect(await page.evaluate(() => 'speechSynthesis' in window)).toBe(false); else expect(await page.evaluate(() => window.__lines ?? 0)).toBeGreaterThan(0);
  w.check(); await ctx.close();
});

test('the ML service is off: the lesson opens on the evidence there is, its steps are saved and the next idea still comes', async ({ browser }) => {
  const u = await student(); const s = services();
  await db().query("INSERT INTO topic_mastery (user_id, topic_id, state, mastery_score) VALUES (?, ?, 'weak', 30)", [u.id, SQL]); // a topic test of 30%
  const own = await startApi({ db: dbTarget(), port: await freePort(), mlUrl: `http://127.0.0.1:${await freePort()}`, webUrl: s.web, smtpPort: s.smtpPort, name: `api-recovery-ml-off-${u.id}` });
  try {
    const { ctx, page, w } = await open(browser, u, [/503/]);
    await page.route('**/api/**', (r) => { const to = new URL(r.request().url()); return r.continue({ url: `${own.url}${to.pathname}${to.search}` }); });
    await page.goto(`/topics/${SQL}`); await expect(lesson(page)).toHaveAttribute('data-approach', 'worked_example', { timeout: 40000 }); await expect(lesson(page)).toHaveAttribute('data-support', 'full');
    await page.getByTestId('approach-switch').click(); await page.getByTestId('approach-item-discovery').click(); await expect(lesson(page)).toHaveAttribute('data-approach', 'discovery');
    await at(page, 'tables-1'); await part(page, 'emp-row-1').click(); await at(page, 'tables-2');
    await expect.poll(() => saved(u)).toEqual(['tables-1:1']);
    expect((await ok('GET', `/personalise/topics/${SQL}/next`, { token: u.token, base: own.url })).ideas.find((x) => x.id === 'ch-tables').state).toBe('practised');
    w.check(); await ctx.close();
  } finally { await stop(own.child); }
});

// ---------- the evaluation gate ----------
test('a deep link does not pass the evaluation gate: not to a chapter, a help visit, a check or a topic test, and nothing is saved', async ({ browser }) => {
  const u = await student({ cleared: false });
  const { ctx, page } = await open(browser, u);
  for (const link of [`/topics/${SQL}?chapter=ch-join`, `/topics/${SQL}?chapter=ch-join&help=worked_example`, `/topics/44?check=1`, `/assessments/topic/${SQL}`, '/progress']) {
    await page.goto(link); await expect(page, link).toHaveURL(/\/assessments\/evaluation$/); await expect(page.getByTestId('start-test')).toBeVisible();
    await expect(lesson(page)).toHaveCount(0);
  }
  const step = { approach: 'discovery', chapter_id: 'ch-join', mission_id: 'join-1', outcome: 'completed', duration_ms: 1000 };
  for (const [method, path, body] of [['POST', `/personalise/topics/${SQL}/start`, {}], ['GET', `/personalise/topics/${SQL}/next`], ['POST', `/personalise/topics/${SQL}/missions`, step], ['POST', `/assessments/topic/${SQL}/start`, { pool: 'visual' }]]) {
    const r = await api(method, path, { token: u.token, body }); expect([r.status, r.json?.code], `${method} ${path}`).toEqual([403, 'EVALUATION_REQUIRED']);
  }
  expect(await saved(u)).toEqual([]); await ctx.close();
});

// ---------- a class test before and after its results are open ----------
/** A student who hands in a class test early, with the join wrong. */
async function handedInEarly(u) {
  const ct = await classTest(await admin(), { topic_ids: [SQL], task_count: 3 });
  const mine = await ok('POST', `/class-tests/${ct.id}/join`, { token: u.token });
  const [keys] = await db().query('SELECT id, task_key FROM assessment_questions WHERE id IN (?)', [mine.questions.map((q) => q.question_id)]); const key = new Map(keys.map((k) => [k.id, k.task_key]));
  const reply = await ok('POST', `/assessments/${mine.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(mine.questions, (i, q) => key.get(q.question_id) !== 'sql-2') } });
  return { ct, mine, reply };
}
test('a class test handed in early: the dashboard, the next idea and the links stay as they were until its results are open', async ({ browser }) => {
  const u = await student({ cleared: false });
  const evaluation = await ok('POST', '/assessments/evaluation/start', { token: u.token });
  await ok('POST', `/assessments/${evaluation.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(evaluation.questions, (i, q) => q.topic_id !== SQL) } }); // SQL is what the dashboard names
  const own = await ok('POST', `/assessments/topic/${SQL}/start`, { token: u.token, body: { pool: 'visual' } });
  await ok('POST', `/assessments/${own.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(own.questions) } }); // SQL: every task right
  await db().query('UPDATE assessment_attempts SET completed_at = completed_at - INTERVAL 1 HOUR WHERE user_id = ?', [u.id]);
  const { ctx, page, w } = await open(browser, u);
  /** What the student is told about SQL: the advice, the dashboard, the lesson behind the link, the progress page. */
  const told = async () => {
    const { next, ideas } = await ok('GET', `/personalise/topics/${SQL}/next`, { token: u.token });
    await page.goto('/dashboard'); const today = page.locator('section[aria-labelledby="today-a"]'); await expect(today).toBeVisible(); await page.waitForLoadState('networkidle');
    const dashboard = [await today.innerText(), await today.getByRole('link', { name: /Start lesson/ }).getAttribute('href')];
    await page.goto('/progress'); await page.waitForLoadState('networkidle'); await expect(page.locator('main')).toContainText('SQL and Relational Algebra');
    const progress = (await page.locator('main').innerText()).split('\n').filter((x) => /SQL and Relational|%|XP/.test(x));
    return { next, ideas, dashboard, progress };
  };
  const before = await told(); expect(before.ideas.find((x) => x.id === 'ch-join').state).toBe('shown');

  const { ct } = await handedInEarly(u);
  expect(await told()).toEqual(before);
  await page.goto(`/class-tests/${ct.id}`); await expect(page.getByTestId('result-pending')).toBeVisible(); await expect(page.getByTestId('result-score')).toHaveCount(0); await expect(page.locator('main')).not.toContainText('%');
  await db().query('UPDATE class_tests SET starts_at = ? WHERE id = ?', [new Date(Date.now() - 11 * 60000), ct.id]); // the test is over
  const after = await ok('GET', `/personalise/topics/${SQL}/next`, { token: u.token }); expect([after.next.kind, after.next.idea]).toEqual(['practise', 'ch-join']); expect(after.next.reason).toContain('In your class test');
  await page.goto(`/class-tests/${ct.id}`); await expect(page.getByTestId('result-score')).toHaveText('67%');
  w.check(); await ctx.close();
});
test('a class test handed in early: the server does not give the score away either, in the reply to the hand-in or at the attempt\u2019s own address', async () => {
  const u = await student(); const { mine, reply } = await handedInEarly(u);
  const direct = await ok('GET', `/assessments/${mine.attempt_id}`, { token: u.token });
  for (const x of [reply, direct]) expect(Object.keys(x)).not.toEqual(expect.arrayContaining(['overall_pct']));
});

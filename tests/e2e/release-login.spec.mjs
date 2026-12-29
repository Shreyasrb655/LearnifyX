// Phase 6, P6-03: an answer of the server counts for the login it was asked with. An old request, an old tab or a late reply never signs out
// the student who is signed in now, never sends somebody anywhere, and never goes out with another login than the one that was looked at.
// Requests are held and let go by the test; nothing depends on how fast something is. @phone: also in WebKit.
import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { api, ok } from '../lib/client.mjs';
import { closeDb, db, signIn, student } from '../lib/users.mjs';
import { signInAs } from './lib.mjs';

test.afterAll(closeDb);
test.setTimeout(120000);
const SQL = 42;
const at = (page, mission) => expect.poll(() => page.getByTestId('scene-lesson').evaluate((e) => `${e.dataset.mission} ${e.dataset.phase}`), { timeout: 30000 }).toBe(`${mission} mission`);
const part = (page, id) => page.locator(`[data-scene-id="${id}"]`).first();
const firstStep = async (page) => { await part(page, 'emp-row-1').click(); await at(page, 'tables-2'); };
const steps = async (u) => (await db().query('SELECT mission_id FROM mission_events WHERE user_id = ? ORDER BY id', [u.id]))[0].map((r) => r.mission_id);
const token = (page) => page.evaluate(() => localStorage.getItem('token'));
const mark = (t) => (t ? `${idOf(t)}-${createHash('sha256').update(t).digest('hex').slice(0, 8)}` : null); // a login in a message, without the login itself
const login = async (page) => mark(await token(page));
const waits = (page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('learnifyx.steps.')).length);
const idOf = (t) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url')).id;
const works = async (t) => (await api('GET', '/auth/me', { token: t })).status;
const signOut = async (page) => { await page.getByRole('button', { name: 'Sign Out' }).click(); await expect(page).toHaveURL(/\/login$/); };
const signInOn = async (page, u) => { await page.goto('/login'); await page.getByLabel('Email').fill(u.email); await page.getByLabel('Password', { exact: true }).fill(u.password); await page.getByRole('button', { name: /^Sign in/i }).click(); await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible({ timeout: 20000 }); return token(page); };
/** Holds the first request to `url` of this page. came: it is there; go(answer): lets it go on to the server, or answers it. */
async function hold(page, url, method = 'POST') {
  let route; let arrived; const came = new Promise((r) => { arrived = r; }); let done;
  await page.route(url, (r) => { if (route || r.request().method() !== method) return r.fallback(); route = r; arrived(); return new Promise((x) => { done = x; }); });
  return { came, async go(answer) {
    const over = page.waitForEvent(answer === 'cut' ? 'requestfailed' : 'requestfinished', { predicate: (r) => r === route.request() });
    if (typeof answer === 'number') await route.fulfill({ status: answer, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Refused', ...(answer === 403 ? { code: 'EVALUATION_REQUIRED' } : {}) }) }); else await route.continue();
    done(); await over; await page.evaluate(() => new Promise((r) => { setTimeout(r, 0); })).catch(() => {}); // the page has had its turn
  } };
}
/** One computer: a's SQL lesson is open in the first tab; b uses the same browser. */
async function oneComputer(browser) {
  const a = await student(); const b = await student({ device_id: a.device_id });
  await ok('PUT', `/personalise/topics/${SQL}/approach`, { token: a.token, body: { approach: 'discovery' } });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 844 } }); const page = await ctx.newPage(); await signInAs(page, a); // Sign Out is in view at this width
  return { a, b, ctx, page };
}
const lesson = async (page) => { await page.goto(`/topics/${SQL}`); await at(page, 'tables-1'); await page.waitForLoadState('networkidle'); };
const MISSIONS = `**/api/personalise/topics/${SQL}/missions`;

test('A01, A05, A06, P6-03 as reported: a step of A is on its way, A signs out and B signs in in a second tab, then A\'s request is refused with 401: B stays signed in, and A\'s step arrives when A is back @phone', async ({ browser }) => {
  const { a, b, ctx, page } = await oneComputer(browser); await lesson(page); const held = await hold(page, MISSIONS); await firstStep(page); await held.came;
  const second = await ctx.newPage(); await second.goto('/dashboard'); await signOut(second); const mine = await signInOn(second, b); expect(idOf(mine)).toBe(b.id);
  const refused = page.waitForResponse(MISSIONS); await held.go(); expect((await refused).status()).toBe(401); // the server's own answer: A's session has ended
  expect(await login(second)).toBe(mark(mine)); await expect(page).toHaveURL(new RegExp(`/topics/${SQL}$`)); await at(page, 'tables-2');
  await second.reload(); await expect(second.getByRole('button', { name: 'Sign Out' })).toBeVisible(); expect([await login(second), await works(mine), await steps(a), await steps(b), await waits(second)]).toEqual([mark(mine), 200, [], [], 1]);
  await signOut(second); await signInOn(second, a); await expect.poll(() => steps(a)).toEqual(['tables-1']); await expect.poll(() => waits(second)).toBe(0); expect(await steps(b)).toEqual([]); await ctx.close();
});

test('A02: the session of the student who is signed in has ended: signed out and to the sign-in page as always, and the step waits', async ({ browser }) => {
  const { a, ctx, page } = await oneComputer(browser); await lesson(page); await ok('POST', '/auth/logout', { token: a.token });
  await part(page, 'emp-row-1').click(); await expect(page).toHaveURL(/\/login$/); expect([await login(page), await waits(page), await steps(a)]).toEqual([null, 1, []]);
  await signInOn(page, a); await expect.poll(() => steps(a)).toEqual(['tables-1']); await ctx.close();
});

test('A03: the same student has signed in again before the old request is refused: the new login stays', async ({ browser }) => {
  const { a, ctx, page } = await oneComputer(browser); await lesson(page); const held = await hold(page, MISSIONS); await firstStep(page); await held.came;
  const second = await ctx.newPage(); await second.goto('/dashboard'); await signOut(second); const mine = await signInOn(second, a); expect(mark(mine)).not.toBe(mark(a.token));
  const refused = page.waitForResponse(MISSIONS); await held.go(); expect((await refused).status()).toBe(401);
  expect([await login(second), await works(mine)]).toEqual([mark(mine), 200]); await expect(page).toHaveURL(new RegExp(`/topics/${SQL}$`)); await second.reload(); await expect.poll(() => steps(a)).toEqual(['tables-1']); await ctx.close();
});

test('A04: "Log out all other devices" gave this browser a new login while a request was out with the old one: a 401 for the old one leaves the new one', async ({ browser }) => {
  const { a, ctx, page } = await oneComputer(browser); await lesson(page); const held = await hold(page, MISSIONS); await firstStep(page); await held.came;
  await new Promise((r) => { setTimeout(r, 1100); }); // the new token differs from the old one in its second of issue
  const { token: fresh } = await ok('POST', '/auth/sessions/logout-others', { token: a.token }); expect(mark(fresh)).not.toBe(mark(a.token)); await page.evaluate((t) => localStorage.setItem('token', t), fresh);
  await held.go(401); expect(await login(page)).toBe(mark(fresh)); await expect(page).toHaveURL(new RegExp(`/topics/${SQL}$`));
  await part(page, 'emp-col-salary').click(); await at(page, 'tables-3'); await expect.poll(() => steps(a)).toEqual(['tables-1', 'tables-2']); await ctx.close();
});

test('an old request answered with "the evaluation comes first" moves nobody who is signed in now', async ({ browser }) => {
  const { b, ctx, page } = await oneComputer(browser); await lesson(page); const held = await hold(page, MISSIONS); await firstStep(page); await held.came;
  await page.evaluate((t) => localStorage.setItem('token', t), b.token); let left = false; page.on('framenavigated', () => { left = true; });
  await held.go(403); await page.waitForLoadState('networkidle'); await expect(page).toHaveURL(new RegExp(`/topics/${SQL}$`)); expect(left).toBe(false); await ctx.close();
});

/** From now on, right after the page has looked at the login once more, B has signed in: as if it happened in another tab at that moment. */
const switchAfterLook = (page, next) => page.evaluate((t) => { const get = Storage.prototype.getItem; Storage.prototype.getItem = function look(k) { const v = get.call(this, k); if (k === 'token') { Storage.prototype.getItem = get; this.setItem('token', t); } return v; }; }, next);
for (const [what, url, method, act] of [
  ['a finished step', MISSIONS, 'POST', firstStep],
  ['a mistake', `**/api/personalise/topics/${SQL}/misconceptions`, 'POST', async (page) => { await page.getByTestId('predict-chip-yes').first().click(); }],
  ['a change of approach', `**/api/personalise/topics/${SQL}/approach`, 'PUT', async (page) => { await page.getByTestId('approach-item-worked_example').click(); }],
]) test(`A07: B signs in exactly between the look at the login and the request, ${what}: it is A's or it is not sent, never B's @phone`, async ({ browser }) => {
  const { a, b, ctx, page } = await oneComputer(browser); const logins = [];
  if (what === 'a mistake') { // played up to a guess whose wrong answer is a known misconception
    await page.goto(`/topics/${SQL}?chapter=ch-agg`); await at(page, 'agg-1'); await part(page, 'group-btn').click(); await at(page, 'agg-2'); await page.getByTestId('predict-chip-research').first().click(); await part(page, 'agg-avg').click(); await at(page, 'agg-3');
    const bar = part(page, 'htick-50000'); await bar.scrollIntoViewIfNeeded(); const box = await bar.boundingBox(); await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await at(page, 'agg-4'); await page.waitForLoadState('networkidle');
  } else await lesson(page);
  if (what === 'a change of approach') await page.getByTestId('approach-switch').click();
  await page.route(url, (r) => { if (r.request().method() === method) logins.push(idOf(r.request().headers().authorization)); return r.continue(); });
  await switchAfterLook(page, b.token); await act(page); await expect.poll(() => logins.length).toBeGreaterThan(0); await page.waitForLoadState('networkidle');
  expect(new Set(logins)).toEqual(new Set([a.id])); for (const t of ['mission_events', 'misconception_events', 'approach_choices']) expect((await db().query(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`, [b.id]))[0][0].n, t).toBe(0); await ctx.close();
});

test('A08: a read that got no answer is repeated after a pause: with B signed in by then, it is not sent again', async ({ browser }) => {
  const { a, b, ctx, page } = await oneComputer(browser); const url = /\/api\/ml\/kt\/me\/trajectory/; const asked = [];
  await page.addInitScript(() => { window.addEventListener('learnifyx:waking', (e) => { window.__waking = [...(window.__waking ?? []), e.detail]; }); });
  await page.route(url, async (r) => { asked.push(idOf(r.request().headers().authorization)); if (asked.length > 1) return r.continue(); await page.evaluate((t) => localStorage.setItem('token', t), b.token); return r.fulfill({ status: 502, contentType: 'text/html', body: 'Bad gateway' }); });
  await page.goto('/progress'); await expect.poll(() => page.evaluate(() => window.__waking?.at(-1)), { timeout: 20000 }).toBe(false); // the page is done with it
  expect(asked).toEqual([a.id]); expect(await login(page)).toBe(mark(b.token)); await ctx.close();
});

for (const status of [401, 404]) test(`the app opens and asks who is signed in; B signs in before the answer, a ${status}: B stays, and the tab shows B`, async ({ browser }) => {
  const { b, ctx, page } = await oneComputer(browser); const held = await hold(page, '**/api/auth/me', 'GET'); await page.goto('/dashboard'); await held.came;
  await page.evaluate((t) => localStorage.setItem('token', t), b.token); await held.go(status);
  await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible(); expect([await login(page), await works(b.token)]).toEqual([mark(b.token), 200]); await expect(page).not.toHaveURL(/login/); await ctx.close();
});
test('the app opens and asks who is signed in; B signs in before A\'s data comes: nothing of A is shown', async ({ browser }) => {
  const { a, b, ctx, page } = await oneComputer(browser); for (const [u, n] of [[a, 'Annabel'], [b, 'Berta']]) await db().query('UPDATE users SET name = ?, first_name = ? WHERE id = ?', [`${n} Student`, n, u.id]);
  const held = await hold(page, '**/api/auth/me', 'GET'); await page.goto('/dashboard'); await held.came; await page.evaluate((t) => localStorage.setItem('token', t), b.token); await held.go();
  await expect(page.getByText('Berta').first()).toBeVisible(); await expect(page.getByText('Annabel')).toHaveCount(0); expect(await login(page)).toBe(mark(b.token)); await ctx.close();
});

test('Sign Out in an old tab of A while B is signed in: A\'s session ends, B stays signed in @phone', async ({ browser }) => {
  const { a, b, ctx, page } = await oneComputer(browser); await page.goto('/dashboard'); await page.waitForLoadState('networkidle');
  const second = await ctx.newPage(); await second.goto('/login'); await second.evaluate((t) => localStorage.setItem('token', t), b.token);
  const said = page.waitForRequest('**/api/auth/logout'); await page.getByRole('button', { name: 'Sign Out' }).click(); expect(idOf((await said).headers().authorization)).toBe(a.id);
  await expect.poll(() => works(a.token)).toBe(401); await page.waitForLoadState('networkidle');
  expect([await login(second), await works(b.token)]).toEqual([mark(b.token), 200]); await second.goto('/dashboard'); await expect(second.getByRole('button', { name: 'Sign Out' })).toBeVisible(); await ctx.close();
});
test('B signs in in a second tab while A\'s Sign Out is still on its way: B stays signed in', async ({ browser }) => {
  const { a, b, ctx, page } = await oneComputer(browser); await page.goto('/dashboard'); await page.waitForLoadState('networkidle'); const held = await hold(page, '**/api/auth/logout');
  await page.getByRole('button', { name: 'Sign Out' }).click(); await held.came; await page.evaluate((t) => localStorage.setItem('token', t), b.token);
  await held.go(); await expect.poll(() => works(a.token)).toBe(401); await page.waitForLoadState('networkidle'); expect([await login(page), await works(b.token)]).toEqual([mark(b.token), 200]); await ctx.close();
});
test('Sign Out in an old tab, after the same student has signed in again in another one: that student is signed out', async ({ browser }) => {
  const { a, ctx, page } = await oneComputer(browser); await page.goto('/dashboard'); await page.waitForLoadState('networkidle');
  const fresh = (await signIn(a)).json.data.token; await page.evaluate((t) => localStorage.setItem('token', t), fresh);
  await signOut(page); expect([await login(page), await works(fresh)]).toEqual([null, 401]); await ctx.close();
});

test('A10: Sign Out while a step is on its way: signed out as always, the step waits and arrives once when the student is back @phone', async ({ browser }) => {
  const { a, b, ctx, page } = await oneComputer(browser); await lesson(page); const held = await hold(page, MISSIONS); await firstStep(page); await held.came;
  await signOut(page); expect([await login(page), await waits(page), await steps(a), await works(a.token)]).toEqual([null, 1, [], 401]);
  await signInOn(page, b); await page.waitForLoadState('networkidle'); expect([await steps(a), await steps(b), await waits(page)]).toEqual([[], [], 1]);
  await signOut(page); await signInOn(page, a); await expect.poll(() => steps(a)).toEqual(['tables-1']); await expect.poll(() => waits(page)).toBe(0); expect(await steps(b)).toEqual([]); await ctx.close();
});

test('A09: a wrong password: the form says so and stays, and nothing is signed in', async ({ browser }) => {
  const { b, ctx, page } = await oneComputer(browser); await page.goto('/dashboard'); await page.waitForLoadState('networkidle'); await signOut(page);
  await page.getByLabel('Email').fill(b.email); await page.getByLabel('Password', { exact: true }).fill('Not-the-password-1'); await page.getByRole('button', { name: /^Sign in/i }).click();
  await expect(page.getByText('Invalid email or password')).toBeVisible(); await expect(page).toHaveURL(/\/login$/); expect(await page.getByLabel('Email').inputValue()).toBe(b.email); expect(await login(page)).toBe(null); await ctx.close();
});

test('the live connection of A\'s tab breaks while B is signed in: it does not come back as B', async ({ browser }) => {
  const { a, b, ctx, page } = await oneComputer(browser); const logins = []; const open = [];
  await page.routeWebSocket(/\/socket\.io\//, (ws) => { const server = ws.connectToServer(); open.push(ws); ws.onMessage((m) => { const t = /^40.*"token":"([^"]+)"/.exec(String(m)); if (/^40/.test(String(m))) logins.push(t ? idOf(t[1]) : null); server.send(m); }); });
  await page.goto('/dashboard'); await expect.poll(() => logins.length).toBeGreaterThan(0); expect(new Set(logins)).toEqual(new Set([a.id])); const before = logins.length;
  await page.evaluate((t) => localStorage.setItem('token', t), b.token); for (const ws of open) await ws.close();
  await expect.poll(() => logins.length).toBeGreaterThan(before); expect(logins.slice(before)).not.toContain(b.id); await ctx.close();
});

// P6-04, P6-05 and P6-06: the sign-in whose button was pressed last counts, whichever answer comes last; a page about an account acts
// for the sign-in it was opened with, or not at all; and no tab asks or sends anything for another account than the one it shows. The server has done its work before an answer is held; the test decides when it arrives.
// Who is signed in: the user id and session in the browser's login, what the server says of it, and the name on the page. @phone: also in WebKit.
import { createHash, randomBytes } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { api, ok } from '../lib/client.mjs';
import { admin, closeDb, db, PASSWORD, signIn, student, unique } from '../lib/users.mjs';
import { classTest } from '../lib/live.mjs';
import { signOut } from './lib.mjs';
import { answer } from './steps.mjs';

test.afterAll(closeDb);
test.setTimeout(120000);
const claims = (t) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url'));
const token = (page) => page.evaluate(() => localStorage.getItem('token'));
const mark = (t) => (t ? `${claims(t).id}-${createHash('sha256').update(t).digest('hex').slice(0, 8)}` : null); // a login in a message, without the login itself
const login = async (page) => mark(await token(page));
const works = async (t) => { const r = await api('GET', '/auth/me', { token: t }); return r.status === 200 ? r.json.data.id : r.status; };
const sessions = async (u) => (await db().query('SELECT id, revoked_at IS NULL AS open FROM user_sessions WHERE user_id = ? ORDER BY id', [u.id]))[0].map((r) => `${r.id} ${r.open}`);
const version = async (u) => (await db().query('SELECT token_version AS v FROM users WHERE id = ?', [u.id]))[0][0].v;
const state = async (u) => ({ sessions: await sessions(u), version: await version(u) });
const CHANGED = 'Your signed-in account has changed. Refresh this page to continue.';
const OVERTAKEN = /this sign-in was not used/;

const named = async (u, name) => { await db().query('UPDATE users SET name = ?, first_name = ?, last_name = ? WHERE id = ?', [`${name} Person`, name, 'Person', u.id]); return { ...u, name }; };
/** Another device of this student: a session of its own (a student has one at a time, so it is written in). */
async function otherDevice(u, label = `Phone of ${u.name}`) {
  const id = randomBytes(16).toString('hex'); await db().query("INSERT INTO user_sessions (id, user_id, device_label, device_type, ip, expires_at) VALUES (?, ?, ?, 'mobile', '10.0.0.9', NOW() + INTERVAL 1 DAY)", [id, u.id, label]); return id;
}
/** One browser, nobody signed in, that both students have used before. */
async function oneBrowser(browser, { locks = true } = {}) {
  const a = await named(await student(), 'Annabel'); const b = await named(await student({ device_id: a.device_id }), 'Berta');
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 844 } });
  await ctx.addInitScript(([id, l]) => { window.addEventListener('storage', (e) => { if (window.__deaf) e.stopImmediatePropagation(); }); if (!localStorage.getItem('lx_device_id')) localStorage.setItem('lx_device_id', id); localStorage.setItem('theme', 'light'); if (!l) Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined }); }, [a.device_id, locks]);
  return { a, b, ctx };
}
const press = async (page, u, password = u.password) => { await page.getByLabel('Email').fill(u.email); await page.getByLabel('Password', { exact: true }).fill(password); await page.getByRole('button', { name: /^Sign in$/i }).click(); };
const inside = (page) => expect(page.getByRole('button', { name: /^(Sign Out|Logout)$/i }).first()).toBeVisible({ timeout: 20000 });
async function signInOn(page, u) { if (!page.url().endsWith('/login')) await page.goto('/login'); await press(page, u); await inside(page); return token(page); }
/** The next request of this page to url: the server answers it, and the page gets the answer with go(). answered: the server is done. */
async function holdAnswer(page, url, method = 'POST') {
  let done; let free; let used = false; const answered = new Promise((r) => { done = r; }); const gate = new Promise((r) => { free = r; }); let over; const given = new Promise((r) => { over = r; });
  await page.route(url, async (r) => {
    if (used || r.request().method() !== method) return r.fallback(); used = true;
    const response = await r.fetch(); done({ status: response.status(), body: await response.json(), login: r.request().headers().authorization });
    await gate; await r.fulfill({ response }); over();
  });
  return { answered, async go() { free(); await given; await page.evaluate(() => new Promise((r) => { setTimeout(r, 0); })).catch(() => {}); await page.waitForLoadState('networkidle'); } };
}
/** This browser is signed in as u with that login: in its storage, for the server, and on every tab after a reload. */
async function isSignedIn(u, mine, pages) {
  expect(await login(pages[0])).toBe(mark(mine)); expect(await works(mine)).toBe(u.id);
  for (const p of pages) { await p.goto('/dashboard'); await inside(p); await expect(p.getByText(u.name).first()).toBeVisible(); expect(await login(p)).toBe(mark(mine)); }
}

for (const [what, swap, locks] of [['A first, then B @phone', false, true], ['B first, then A', true, true], ['A first, then B, in a browser without Web Locks', false, false]]) test(`P6-04 as reported (L03, L04, L11, L12), ${what}: the older answer arrives last and changes nothing`, async ({ browser }) => {
  const { a, b, ctx } = await oneBrowser(browser, { locks }); const [older, newer] = swap ? [b, a] : [a, b]; const one = await ctx.newPage(); const two = await ctx.newPage(); await one.goto('/login'); await two.goto('/login');
  const held = await holdAnswer(one, '**/api/auth/login'); await press(one, older); const { status, body } = await held.answered; expect(status).toBe(200);
  const mine = await signInOn(two, newer); expect(claims(mine).id).toBe(newer.id); const device = await two.evaluate(() => localStorage.getItem('lx_device_id'));
  await held.go(); expect(await login(one)).toBe(mark(mine)); await expect(one).toHaveURL(/\/login$/); await expect(one.getByText(OVERTAKEN)).toBeVisible(); expect(await two.evaluate(() => localStorage.getItem('lx_device_id'))).toBe(device);
  await expect.poll(() => works(body.data.token)).toBe(401); // nobody uses that session: it is ended, not left open in the student's list
  await two.reload(); await isSignedIn(newer, mine, [two, one]); await ctx.close();
});

test('L04: a teacher signs in while a student\'s sign-in is still on its way: the teacher stays, and the student\'s tab goes nowhere', async ({ browser }) => {
  const { a, ctx } = await oneBrowser(browser); const t = await admin(); const one = await ctx.newPage(); const two = await ctx.newPage(); await one.goto('/login');
  const held = await holdAnswer(one, '**/api/auth/login'); await press(one, a); await held.answered; const mine = await signInOn(two, t);
  await held.go(); expect(await login(one)).toBe(mark(mine)); await expect(one).toHaveURL(/\/login$/); await expect(one.getByText(OVERTAKEN)).toBeVisible(); await two.reload(); await inside(two); await expect(two).toHaveURL(/\/admin\/monitor/); expect([await login(two), await works(mine)]).toEqual([mark(mine), t.id]); await ctx.close();
});

test('L05: the same student signs in twice: the older answer arrives last, the newer session stays', async ({ browser }) => {
  const { a, ctx } = await oneBrowser(browser); const one = await ctx.newPage(); const two = await ctx.newPage(); await one.goto('/login');
  const held = await holdAnswer(one, '**/api/auth/login'); await press(one, a); await held.answered; const mine = await signInOn(two, a); await held.go(); expect(await login(one)).toBe(mark(mine)); await expect(one.getByText(OVERTAKEN)).toBeVisible(); await isSignedIn(a, mine, [two, one]); await ctx.close();
});

test('L06: two sign-ins from one tab, answered the other way round: the second one stays, and the first moves nobody', async ({ browser }) => {
  const { a, b, ctx } = await oneBrowser(browser); const page = await ctx.newPage(); await page.goto('/login'); const held = await holdAnswer(page, '**/api/auth/login'); await press(page, a); await held.answered;
  await page.getByRole('link', { name: 'Create an Account' }).click(); await page.getByRole('link', { name: 'Sign In' }).first().click(); await press(page, b); await inside(page); const mine = await token(page);
  const at = page.url(); await held.go(); expect(page.url()).toBe(at); await expect(page.getByText('Berta').first()).toBeVisible(); await expect(page.getByText('Annabel')).toHaveCount(0); await isSignedIn(b, mine, [page]); await ctx.close();
});

test('the sign-in begun last also counts when both answers come in order: the older one first, then the newer', async ({ browser }) => {
  const { a, b, ctx } = await oneBrowser(browser); const one = await ctx.newPage(); const two = await ctx.newPage(); await one.goto('/login'); await two.goto('/login');
  const first = await holdAnswer(one, '**/api/auth/login'); const second = await holdAnswer(two, '**/api/auth/login'); await press(one, a); await first.answered; await press(two, b); await second.answered;
  await first.go(); await inside(one); expect(claims(await token(one)).id).toBe(a.id); await second.go(); await inside(two); await isSignedIn(b, await token(two), [two, one]); await ctx.close();
});

test('L07: a sign-in gets no answer and waits to be sent again; B signs in before that: it is not sent, and B stays', async ({ browser }) => {
  const { a, b, ctx } = await oneBrowser(browser); const one = await ctx.newPage(); const two = await ctx.newPage(); await one.goto('/login'); let sent = 0; let lost; const cut = new Promise((r) => { lost = r; }); let signedIn; const bIsIn = new Promise((r) => { signedIn = r; });
  await one.route('**/api/auth/login', async (r) => { sent += 1; lost(); await bIsIn; return r.abort('connectionfailed'); });
  await press(one, a); await cut; const mine = await signInOn(two, b); signedIn(); await expect(one.getByText(OVERTAKEN)).toBeVisible({ timeout: 40000 }); expect(sent).toBe(1); await isSignedIn(b, mine, [two, one]); await ctx.close();
});

test('L01, a sleeping server: two sign-ins without an answer are repeated by themselves and the third one signs in, once', async ({ browser }) => {
  const { a, ctx } = await oneBrowser(browser); const page = await ctx.newPage(); await page.goto('/login'); let sent = 0;
  await page.route('**/api/auth/login', (r) => { sent += 1; return sent < 3 ? r.fulfill({ status: 502, contentType: 'text/html', body: 'Bad gateway' }) : r.continue(); });
  await press(page, a); await inside(page); expect(sent).toBe(3); await isSignedIn(a, await token(page), [page]); await ctx.close();
});

test('L08: Sign Out in another tab while a sign-in is on its way: nobody is signed in afterwards, and a new sign-in works @phone', async ({ browser }) => {
  const { a, b, ctx } = await oneBrowser(browser); const two = await ctx.newPage(); await signInOn(two, b); const one = await ctx.newPage(); await one.goto('/login');
  const held = await holdAnswer(one, '**/api/auth/login'); await press(one, a); await held.answered; await signOut(two); await held.go(); expect(await login(one)).toBe(null); await expect(one.getByText(OVERTAKEN)).toBeVisible();
  await two.goto('/dashboard'); await expect(two.getByRole('button', { name: 'Sign Out' })).toHaveCount(0); await press(one, a); await inside(one); await isSignedIn(a, await token(one), [one, two]); await ctx.close();
});

for (const who of ['another student', 'the same student']) test(`L08: an older sign-in of ${who} is answered while the server still works on a Sign Out: the Sign Out was pressed last, nobody is signed in afterwards${who === 'the same student' ? ' @phone' : ''}`, async ({ browser }) => {
  const { a, b, ctx } = await oneBrowser(browser); const two = await ctx.newPage(); await signInOn(two, b); const one = await ctx.newPage(); await one.goto('/login');
  const held = await holdAnswer(one, '**/api/auth/login'); const out = await holdAnswer(two, '**/api/auth/logout'); const loaded = two.waitForEvent('load');
  await two.waitForLoadState('networkidle'); await press(one, who === 'another student' ? a : b); await held.answered; await two.getByRole('button', { name: 'Sign Out' }).click(); await out.answered;
  await held.go(); await expect(one.getByText(OVERTAKEN)).toBeVisible(); await out.go(); await loaded; expect(await login(two)).toBe(null); await two.goto('/dashboard'); await expect(two).toHaveURL(/\/login$/); await expect(two.getByRole('button', { name: 'Sign Out' })).toHaveCount(0);
  await press(two, b); await inside(two); await isSignedIn(b, await token(two), [two, one]); await ctx.close();
});

/** The change that counts in this browser: its number and id. */
const counts = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('learnifyx.signin')));
/** This page's bell is answered here: in the moment when nobody is signed in, a class test of another test file would ring it, and the page would go to the sign-in page. */
const quietBell = (page) => page.route('**/api/notifications*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"data":{"unread":0,"items":[]}}' }));
/** From now on this page's requests, except Sign Out, get no answer: one from the background (a class test of another test file) would be refused after a Sign Out elsewhere, and send the page to the sign-in page before its turn. */
const quiet = async (page) => { await page.waitForLoadState('networkidle'); await page.route('**/api/**', (r) => (r.request().url().endsWith('/auth/logout') ? r.fallback() : r.abort('connectionfailed'))); };
for (const [how, { locks = true, close = false } = {}] of [['200 @phone'], ['401'], ['no answer at all'], ['200', { locks: false }], ['200', { close: true }]]) test(`P6-07 as reported: Sign Out in A's first tab is slow, B's sign-in begins, Sign Out in A's second tab is done; then the first one gets ${how}${locks ? '' : ', in a browser without Web Locks'}${close ? ', with the second tab closed' : ''}, and B's answer comes last: nobody is signed in`, async ({ browser }) => {
  const { a, b, ctx } = await oneBrowser(browser, { locks }); const [one, two, three] = [await ctx.newPage(), await ctx.newPage(), await ctx.newPage()]; await signInOn(one, a); await two.goto('/dashboard'); await inside(two); await three.goto('/login'); for (const p of [one, two]) await quiet(p);
  let pressed; const out = new Promise((r) => { pressed = r; }); let free; const gate = new Promise((r) => { free = r; });
  await one.route('**/api/auth/logout', async (r) => { if (how.startsWith('200')) { const response = await r.fetch(); expect(response.status()).toBe(200); pressed(); await gate; return r.fulfill({ response }); } pressed(); await gate; return how === '401' ? r.continue() : r.abort('connectionfailed'); });
  await one.getByRole('button', { name: 'Sign Out' }).click(); await out; const first = await counts(three); // N1
  const held = await holdAnswer(three, '**/api/auth/login'); await press(three, b); const { status, body } = await held.answered; expect(status).toBe(200); // N2
  await signOut(two); expect(await login(three)).toBe(null); const newest = await counts(three); expect(newest.n).toBeGreaterThan(first.n + 1); if (close) await two.close(); // N3
  const said = how === '401' ? one.waitForResponse('**/api/auth/logout') : null; const loaded = one.waitForEvent('load'); free(); if (said) expect((await said).status()).toBe(401); await loaded; await expect(one).toHaveURL(/\/login$/); expect(await counts(three)).toEqual(newest); expect(await login(three)).toBe(null);
  await held.go(); await expect(three.getByText(OVERTAKEN)).toBeVisible(); await expect(three).toHaveURL(/\/login$/); expect(await login(three)).toBe(null); expect(await counts(three)).toEqual(newest); await expect.poll(() => works(body.data.token)).toBe(401);
  for (const p of ctx.pages()) { await p.unroute('**/api/**'); await p.reload(); expect(await login(p)).toBe(null); await p.goto('/dashboard'); await expect(p).toHaveURL(/\/login$/); await expect(p.getByRole('button', { name: 'Sign Out' })).toHaveCount(0); }
  await three.unroute('**/api/auth/login'); const mine = await signInOn(three, b); await isSignedIn(b, mine, ctx.pages().filter((p) => p !== one)); await ctx.close();
});

test('two Sign Outs of A are on their way, and the tab of the newer one is closed: the older one gets no answer from the server, and still signs this browser out', async ({ browser }) => {
  const { a, ctx } = await oneBrowser(browser); const [one, two] = [await ctx.newPage(), await ctx.newPage()]; await signInOn(one, a); await two.goto('/dashboard'); await inside(two); for (const p of [one, two]) await quiet(p); let free; const gate = new Promise((r) => { free = r; });
  for (const p of [one, two]) await p.route('**/api/auth/logout', async (r) => { await gate; return r.abort('connectionfailed').catch(() => {}); }); const asked = [one, two].map((p) => p.waitForRequest('**/api/auth/logout'));
  await one.getByRole('button', { name: 'Sign Out' }).click(); await asked[0]; await two.getByRole('button', { name: 'Sign Out' }).click(); await asked[1]; const newest = await counts(one); await two.close(); expect(await login(one)).not.toBe(null);
  const loaded = one.waitForEvent('load'); free(); await loaded; expect(await login(one)).toBe(null); expect(await counts(one)).toEqual(newest); await one.unroute('**/api/**'); await one.goto('/dashboard'); await expect(one).toHaveURL(/\/login$/); await isSignedIn(a, await signInOn(one, a), [one]); await ctx.close();
});

test('L09: the answer to a registration arrives after B has signed in: B stays, the page says the account exists, and it can be used', async ({ browser }) => {
  const { b, ctx } = await oneBrowser(browser); const id = unique('r'); const page = await ctx.newPage(); await page.goto('/register'); await page.getByRole('button', { name: /^Student/ }).click();
  for (const [label, value] of [['First name', 'Rita'], ['Last name', 'Register'], ['Email', `${id}@test.local`], ['Age', '19'], ['USN', id.toUpperCase().slice(0, 20)]]) await page.getByLabel(label).fill(value);
  await page.getByLabel('Branch').selectOption('ISE'); await page.getByLabel('Semester').selectOption('4'); await page.getByLabel('Password', { exact: true }).fill(PASSWORD); await page.getByLabel('Confirm password').fill(PASSWORD); await page.getByRole('button', { name: 'Continue' }).click();
  const held = await holdAnswer(page, '**/api/auth/register'); await page.getByRole('button', { name: 'Create Account' }).click(); expect((await held.answered).status).toBe(201);
  const two = await ctx.newPage(); const mine = await signInOn(two, b); await held.go(); expect(await login(page)).toBe(mark(mine)); await expect(page.getByText(/Your account was created\. But somebody signed in or out/)).toBeVisible(); await two.reload(); await isSignedIn(b, mine, [two]);
  await signOut(two); await press(two, { email: `${id}@test.local`, password: PASSWORD }); await expect(two).toHaveURL(/assessments\/evaluation|dashboard/); await expect.poll(async () => claims(await token(two)).email).toBe(`${id}@test.local`); await ctx.close();
});

test('L02, L10: a wrong password in a second tab says so and leaves the student who is signed in alone', async ({ browser }) => {
  const { a, b, ctx } = await oneBrowser(browser); const one = await ctx.newPage(); const mine = await signInOn(one, a); const two = await ctx.newPage(); await two.goto('/login'); await press(two, b, 'Not-the-password-1');
  await expect(two.getByText('Invalid email or password')).toBeVisible(); expect(await login(two)).toBe(mark(mine)); await isSignedIn(a, mine, [one, two]); await ctx.close();
});

test('the sign-in page finds an old login that has ended, and the server is slow to say so: the form keeps what is typed, and the sign-in on its way counts', async ({ browser }) => {
  const { a, b, ctx } = await oneBrowser(browser); await ok('POST', '/auth/logout', { token: a.token }); const page = await ctx.newPage(); await page.goto('/login'); await page.evaluate((t) => localStorage.setItem('token', t), a.token);
  const me = await holdAnswer(page, '**/api/auth/me', 'GET'); const held = await holdAnswer(page, '**/api/auth/login'); await page.reload(); expect((await me.answered).status).toBe(401); await press(page, b); await held.answered; let loaded = false; page.on('load', () => { loaded = true; });
  await me.go(); expect(await login(page)).toBe(null); expect(await page.getByLabel('Email').inputValue()).toBe(b.email); await held.go(); await inside(page); expect(loaded).toBe(false); await isSignedIn(b, await token(page), [page]); await ctx.close();
});

test('two students sign in for the first time, at once, in a browser that has no device id yet: both can sign in here again', async ({ browser }) => {
  const a = await named(await student(), 'Annabel'); const b = await named(await student(), 'Berta'); await db().query('UPDATE users SET device_hash = NULL, device_label = NULL, device_registered_at = NULL WHERE id IN (?, ?)', [a.id, b.id]);
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 844 } }); const one = await ctx.newPage(); const two = await ctx.newPage(); await one.goto('/login');
  const held = await holdAnswer(one, '**/api/auth/login'); await press(one, a); const { body } = await held.answered; await signInOn(two, b); await held.go(); await expect(one.getByText(OVERTAKEN)).toBeVisible();
  expect(await two.evaluate(() => localStorage.getItem('lx_device_id'))).toBe(body.data.device_id); // one id for both
  for (const u of [a, b, a]) { await ctx.clearCookies(); await signOut(two); await signInOn(two, u); } await ctx.close();
});

// ---------- Your devices ----------
const devices = (page) => page.getByTestId('your-devices'); const all = (page) => devices(page).getByRole('button', { name: 'Log out all other devices' });
/** A signed in on the Profile page, with a second device. */
async function profile(browser, who = null) {
  const { a, b, ctx } = await oneBrowser(browser); const u = who ? await who() : a; const page = await ctx.newPage(); const mine = await signInOn(page, u); if (!who) await otherDevice(u);
  await page.goto(who ? '/admin/profile' : '/profile'); await expect(devices(page).locator('[data-session]')).toHaveCount(2); await expect(all(page)).toBeEnabled(); await page.waitForLoadState('networkidle'); return { a: u, b, ctx, page, mine };
}

test('T01, T02: Log out all other devices, as always: the others are out, this one goes on with a new login that is this student\'s @phone', async ({ browser }) => {
  const { a, ctx, page, mine } = await profile(browser); await all(page).click(); await expect(devices(page).getByText('Logged out 1 other device.')).toBeVisible(); await expect(devices(page).locator('[data-session]')).toHaveCount(1); await expect(devices(page).getByText(CHANGED)).toHaveCount(0);
  const now = await token(page); expect([await works(now), await works(mine), claims(now).sid]).toEqual([a.id, 401, claims(mine).sid]); await isSignedIn(a, now, [page]); await ctx.close();
});

for (const what of ['B signs in (T03, P6-05 as reported) @phone', 'the same student signs in again (T04)', 'Sign Out (T05)']) test(`the new login of "Log out all other devices" arrives after this: ${what}. It is not used`, async ({ browser }) => {
  const { a, b, ctx, page } = await profile(browser); const two = await ctx.newPage(); await two.goto('/dashboard'); await inside(two); await two.waitForLoadState('networkidle'); const held = await holdAnswer(page, '**/api/auth/sessions/logout-others');
  await all(page).click(); const { status, body } = await held.answered; expect([status, body.data.revoked]).toEqual([200, 1]); const by = /^B/.test(what) ? b : a;
  // The server has ended A's old login, so A's other tab may be signed out by itself; the sign-in page is where both go on.
  let mine = null; if (/Sign Out/.test(what)) { await two.getByRole('button', { name: 'Sign Out' }).click().catch(() => {}); await expect(two).toHaveURL(/\/login$/); await expect.poll(() => login(two)).toBe(null); } else { await two.goto('/login'); mine = await signInOn(two, by); }
  const before = await state(b); await held.go(); expect(await login(two)).toBe(mark(mine)); await expect(devices(page).getByText(/Logged out/)).toHaveCount(0); await expect(devices(page).getByText(CHANGED)).toBeVisible(); await expect(devices(page).locator('[data-session]')).toHaveCount(0); await expect(all(page)).toBeDisabled();
  expect(await state(b)).toEqual(before); if (mine) await isSignedIn(by, mine, [two, page]); else { await two.goto('/dashboard'); await expect(two.getByRole('button', { name: 'Sign Out' })).toHaveCount(0); } await ctx.close();
});

test('T06: "Log out all other devices" in two tabs at once, answered in either order: the browser keeps the login that is valid', async ({ browser }) => {
  for (const swap of [false, true]) {
    const { a, ctx, page } = await profile(browser); const two = await ctx.newPage(); await two.goto('/profile'); await expect(all(two)).toBeEnabled();
    // As if the server had let both requests in before either was done: two new logins of the same sign-in, and only the second one is valid.
    // The pages ask nothing else until then: a check in the background with the old login would be refused, and sign this browser out.
    for (const p of [page, two]) { await p.waitForLoadState('networkidle'); await p.route('**/api/**', (r) => r.abort()); }
    const fresh = [await ok('POST', '/auth/sessions/logout-others', { token: await token(page) })]; fresh.push(await ok('POST', '/auth/sessions/logout-others', { token: fresh[0].token })); expect([await works(fresh[0].token), await works(fresh[1].token)]).toEqual([401, a.id]);
    const gates = []; for (const [i, p] of [page, two].entries()) { let free; const gate = new Promise((r) => { free = r; }); gates.push(free); await p.route('**/api/auth/sessions/logout-others', async (r) => { await gate; await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: fresh[i], message: 'Other devices logged out' }) }); }); }
    await all(page).click(); await all(two).click(); const order = swap ? [1, 0] : [0, 1]; const pages = [page, two];
    for (const i of order) { const got = pages[i].waitForResponse('**/api/auth/sessions/logout-others'); gates[i](); await got; if (i === 1) await expect.poll(() => login(page)).toBe(mark(fresh[1].token)); }
    await expect.poll(() => login(page)).toBe(mark(fresh[1].token)); for (const p of pages) await p.unroute('**/api/**'); await isSignedIn(a, fresh[1].token, [page, two]); await ctx.close();
  }
});

test('T07: the server refuses "Log out all other devices": it says so, and every session is as it was', async ({ browser }) => {
  const { a, b, ctx, page, mine } = await profile(browser); const before = [await state(a), await state(b)]; await page.route('**/api/auth/sessions/logout-others', (r) => r.fulfill({ status: 403, contentType: 'application/json', body: '{"success":false,"message":"No"}' }));
  await all(page).click(); await expect(devices(page).getByText("Couldn't log out the other devices.")).toBeVisible(); expect([await state(a), await state(b)]).toEqual(before); await isSignedIn(a, mine, [page]); await ctx.close();
});

test('T08: a 401 for the old login arrives after the new one is in use: it stays in use', async ({ browser }) => {
  const { a, ctx, page } = await profile(browser); const held = await holdAnswer(page, '**/api/rewards', 'GET'); const old = await token(page); await page.evaluate((t) => { window.__late = fetch('/api/rewards', { headers: { Authorization: `Bearer ${t}` } }).catch(() => {}); }, old); await held.answered;
  await all(page).click(); await expect(devices(page).getByText('Logged out 1 other device.')).toBeVisible(); const now = await token(page); await held.go(); expect(await login(page)).toBe(mark(now)); expect(await works(old)).toBe(401); await isSignedIn(a, now, [page]); await ctx.close();
});

/** Every request of this page about devices or the profile, and whose login it had. */
const asked = (page) => { const list = []; page.on('request', (r) => { if (/\/api\/(auth\/sessions|students\/profile)/.test(r.url())) list.push(`${r.method()} ${claims(r.headers().authorization ?? 'x.e30.y').id}`); }); return list; };
/** Somebody signs in in a second tab, but the old one does not hear of it (as a tab that slept): what it does then is its own look at the login. */
const deaf = (page) => page.evaluate(() => { window.__deaf = true; });

for (const [what, act] of [
  ['D01, P6-06 as reported: Log out all other devices @phone', async (page) => { await all(page).click(); }],
  ['D02: Log out one device', async (page) => { await devices(page).locator('[data-session=other]').getByRole('button', { name: 'Log out' }).click(); }],
]) test(`A's old Profile tab while B is signed in. ${what}: nothing is sent, nothing of B changes, and the page says why`, async ({ browser }) => {
  const { a, b, ctx, page } = await profile(browser); await deaf(page); const two = await ctx.newPage(); await two.goto('/login'); const mine = await signInOn(two, b); await otherDevice(b); const before = [await state(a), await state(b)]; const list = asked(page);
  await act(page); await expect(devices(page).getByText(/signed-in account has changed|logged out|Couldn't/i)).toBeVisible(); expect(list).toEqual([]); await expect(devices(page).getByText(CHANGED)).toBeVisible(); await expect(devices(page).locator('[data-session]')).toHaveCount(0); await expect(devices(page).getByText('Berta')).toHaveCount(0); await expect(all(page)).toBeDisabled();
  expect([await state(a), await state(b)]).toEqual(before); await isSignedIn(b, mine, [two]); await ctx.close();
});

test('the old Profile tab hears at once that somebody else is signed in: the devices are gone and the button is off, before anything is pressed', async ({ browser }) => {
  const { b, ctx, page } = await profile(browser); const two = await ctx.newPage(); await two.goto('/login'); await signInOn(two, b); await expect(devices(page).getByText(CHANGED)).toBeVisible(); await expect(all(page)).toBeDisabled(); await expect(devices(page).locator('[data-session]')).toHaveCount(0);
  await page.reload(); await expect(devices(page).locator('[data-session]')).toHaveCount(1); await expect(page.locator('#profile-firstName')).toHaveValue('Berta'); await ctx.close(); // refreshed, it is B's page
});

test('D03, D04, D09, D12: A\'s list of devices is asked for, B signs in, then the answer arrives: it is not shown, and no list of B is asked for', async ({ browser }) => {
  const { a, b, ctx } = await oneBrowser(browser); await otherDevice(b, 'Phone of Berta'); const page = await ctx.newPage(); await signInOn(page, a); await otherDevice(a); const held = await holdAnswer(page, '**/api/auth/sessions', 'GET'); const list = asked(page);
  await page.goto('/profile'); expect(claims((await held.answered).login).id).toBe(a.id); const two = await ctx.newPage(); await two.goto('/login'); const mine = await signInOn(two, b); await otherDevice(b, 'Tablet of Berta'); await held.go();
  await expect(devices(page).getByText(CHANGED)).toBeVisible(); await expect(devices(page).locator('[data-session]')).toHaveCount(0); expect(list.filter((x) => x !== `GET ${a.id}`)).toEqual([]); expect(await page.content()).not.toContain('of Berta'); await isSignedIn(b, mine, [two]); await ctx.close();
});

test('D08: B signs in exactly between the look at the login and the request: it goes out as A\'s, and B\'s devices stay', async ({ browser }) => {
  const { a, b, ctx, page } = await profile(browser); const other = (await signIn(b)).json.data.token; await otherDevice(b); const before = await state(b); const list = asked(page);
  await page.evaluate((t) => { const get = Storage.prototype.getItem; Storage.prototype.getItem = function look(k) { const v = get.call(this, k); if (k === 'token') { Storage.prototype.getItem = get; this.setItem('token', t); } return v; }; }, other);
  await all(page).click(); await expect(devices(page).getByText(CHANGED)).toBeVisible(); expect(list).toEqual([`POST ${a.id}`]); expect(await state(b)).toEqual(before); expect(await login(page)).toBe(mark(other)); await isSignedIn(b, other, [page]); await ctx.close();
});

for (const [what, teacherFirst] of [['D06: a student\'s old tab, a teacher signs in', false], ['D07: a teacher\'s old tab, a student signs in', true]]) test(`${what}: the old tab changes nothing of the new account`, async ({ browser }) => {
  const { ctx, page, a, b } = await profile(browser, teacherFirst ? admin : null); const next = teacherFirst ? b : await admin(); await deaf(page);
  const two = await ctx.newPage(); await two.goto('/login'); const mine = await signInOn(two, next); if (teacherFirst) await otherDevice(next); const before = [await state(a), await state(next)]; const list = asked(page);
  await all(page).click(); await expect(devices(page).getByText(CHANGED)).toBeVisible(); expect(list).toEqual([]); expect([await state(a), await state(next)]).toEqual(before); expect([await login(two), await works(mine)]).toEqual([mark(mine), next.id]); await ctx.close();
});

test('D05: "Log out this device" in A\'s old tab while B is signed in: A\'s session ends, B stays', async ({ browser }) => {
  const { a, b, ctx, page, mine: old } = await profile(browser); await deaf(page); const two = await ctx.newPage(); await two.goto('/login'); const mine = await signInOn(two, b); const before = await state(b); const said = page.waitForRequest('**/api/auth/logout');
  await devices(page).getByRole('button', { name: 'Log out this device' }).click(); expect(claims((await said).headers().authorization).id).toBe(a.id); await expect.poll(() => works(old)).toBe(401); expect(await state(b)).toEqual(before); await isSignedIn(b, mine, [two]); await ctx.close();
});

test('D10: the same student signed in again elsewhere: the old tab asks for a refresh, and after it everything works', async ({ browser }) => {
  const { a, ctx, page } = await profile(browser); const two = await ctx.newPage(); await two.goto('/login'); await signInOn(two, a); await otherDevice(a); await expect(devices(page).getByText(CHANGED)).toBeVisible();
  await page.reload(); await expect(devices(page).locator('[data-session]')).toHaveCount(2); await all(page).click(); await expect(devices(page).getByText('Logged out 1 other device.')).toBeVisible(); await isSignedIn(a, await token(page), [page, two]); await ctx.close();
});

test('the form on A\'s old Profile tab while B is signed in: Save changes nothing of B and does not say it did', async ({ browser }) => {
  const { a, b, ctx, page } = await profile(browser); await deaf(page); const said = []; page.on('dialog', (d) => { said.push(d.message()); return d.accept(); }); await page.locator('#profile-firstName').fill('Changed');
  const two = await ctx.newPage(); await two.goto('/login'); const mine = await signInOn(two, b); const list = asked(page); await page.getByRole('button', { name: 'Save Changes' }).click(); await expect(page.locator('form').getByText(CHANGED)).toBeVisible(); await expect(page.getByRole('button', { name: 'Save Changes' })).toBeDisabled();
  expect([list, said]).toEqual([[], []]); expect((await db().query('SELECT id, first_name, email FROM users WHERE id IN (?, ?) ORDER BY id', [a.id, b.id]))[0]).toEqual([{ id: a.id, first_name: 'Annabel', email: a.email }, { id: b.id, first_name: 'Berta', email: b.email }]); await isSignedIn(b, mine, [two]); await ctx.close();
});

test('the form on the Profile page of the student who is signed in saves as always', async ({ browser }) => {
  const { a, ctx, page } = await profile(browser); const said = []; page.on('dialog', (d) => { said.push(d.message()); return d.accept(); }); await page.locator('#profile-firstName').fill('Anna'); await page.getByRole('button', { name: 'Save Changes' }).click();
  await expect.poll(() => said).toEqual(['Profile updated successfully!']); expect((await db().query('SELECT first_name FROM users WHERE id = ?', [a.id]))[0][0].first_name).toBe('Anna'); await ctx.close();
});

// ---------- One account per tab: whatever is pressed in A's old tab while B is signed in, nothing is asked, sent or shown for B ----------
/** Whose login each request of this page had, from now on (without what the browser asks before signing in). */
const logins = (page) => { const list = []; page.on('request', (r) => { const h = r.headers().authorization; if (r.url().includes('/api/') && h) list.push(claims(h).id); }); return list; };
const attempts = async (u) => (await db().query('SELECT kind, status FROM assessment_attempts WHERE user_id = ? ORDER BY id', [u.id]))[0].map((x) => `${x.kind} ${x.status}`);
const bar = (page) => page.getByTestId('account-changed');

for (const [what, path, button] of [['a class test @phone', null, 'Join test'], ['a topic test', '/assessments/topic/42', 'Start test'], ['the evaluation, again', '/assessments/evaluation', 'Start test']]) test(`A's old tab shows ${what}, B signs in in a second tab, then the button is pressed in A's tab: no test is started for B or A, and the page says why`, async ({ browser }) => {
  const { a, b, ctx } = await oneBrowser(browser); const at = path ?? `/class-tests/${(await classTest(await admin())).id}`; const page = await ctx.newPage(); await signInOn(page, a); await page.goto(at); const start = page.getByRole('button', { name: button }); await expect(start).toBeEnabled(); await page.waitForLoadState('networkidle'); await deaf(page);
  const two = await ctx.newPage(); await two.goto('/login'); const mine = await signInOn(two, b); const list = logins(page); await start.click(); await expect(page.locator('main').getByText(CHANGED).first()).toBeVisible();
  expect(list.filter((id) => id !== a.id)).toEqual([]); expect([await attempts(a), await attempts(b)]).toEqual([[], []]); await isSignedIn(b, mine, [two]);
  await page.goto(at); await page.getByRole('button', { name: button }).click(); await expect.poll(() => attempts(b)).toHaveLength(1); await ctx.close(); // loaded anew, the tab is B's, and B can start it
});

test('A is in a topic test, B signs in in a second tab, A hands in: nothing is handed in for B, A is told why, keeps the answer, and hands it in once A is signed in again @phone', async ({ browser }) => {
  const { a, b, ctx } = await oneBrowser(browser); const page = await ctx.newPage(); await signInOn(page, a);
  await quietBell(page);
  await page.goto('/assessments/topic/42'); await page.getByTestId('start-test').click(); const dots = page.locator('button[aria-label^="Question "]'); await dots.first().click(); await answer(page); await dots.last().click();
  let loaded = false; page.on('load', () => { loaded = true; }); const two = await ctx.newPage(); await two.goto('/login'); await signInOn(two, b); await expect(bar(page)).toBeVisible(); const list = logins(page);
  const handIn = async () => { await page.getByRole('button', { name: /^Submit test/ }).first().click(); const sure = page.getByRole('button', { name: /Submit anyway/ }); await sure.click(); };
  await handIn(); await expect(page.getByRole('alert')).toContainText(CHANGED); expect(list.filter((id) => id !== a.id)).toEqual([]); expect([await attempts(a), await attempts(b)]).toEqual([['topic in_progress'], []]);
  await signOut(two); await signInOn(two, a); await expect(bar(page)).toHaveCount(0); await handIn(); await expect.poll(() => attempts(a)).toEqual(['topic completed']); expect(await attempts(b)).toEqual([]); expect(loaded).toBe(false);
  expect((await db().query('SELECT COUNT(*) AS n FROM assessment_answers x JOIN assessment_attempts t ON t.id = x.attempt_id WHERE t.user_id = ? AND x.response IS NOT NULL', [a.id]))[0][0].n).toBe(1); await ctx.close();
});

test('A walks through the old tab while B is signed in: every page says the account has changed, and nothing of B is asked for or shown', async ({ browser }) => {
  const { a, b, ctx } = await oneBrowser(browser); const page = await ctx.newPage(); await signInOn(page, a); const two = await ctx.newPage(); await two.goto('/login'); const mine = await signInOn(two, b); const list = logins(page); await expect(bar(page)).toHaveText(CHANGED);
  for (const name of ['Subjects', 'Progress Report', 'Profile', 'Home']) { await page.getByRole('link', { name, exact: true }).first().click(); await page.waitForLoadState('networkidle'); await expect(bar(page)).toBeVisible(); await expect(page.getByText('Berta')).toHaveCount(0); await expect(page.getByText(b.email)).toHaveCount(0); }
  expect(list).toEqual([]); await isSignedIn(b, mine, [two]); await page.reload(); await expect(bar(page)).toHaveCount(0); await expect(page.getByText('Berta').first()).toBeVisible(); await ctx.close();
});

test('a teacher\'s old tab while another teacher is signed in: an announcement written there is not sent under the other name, its text stays, and the live page connects as nobody else', async ({ browser }) => {
  const { ctx } = await oneBrowser(browser); const [t, u] = [await admin(), await admin()]; const page = await ctx.newPage(); const said = [];
  await page.routeWebSocket(/\/socket\.io\//, (ws) => { const server = ws.connectToServer(); ws.onMessage((m) => { if (/^40/.test(String(m))) { const x = /"token":"([^"]+)"/.exec(String(m)); said.push(x ? claims(x[1]).id : null); } server.send(m); }); });
  await signInOn(page, t); await page.getByRole('link', { name: 'Announcements', exact: true }).first().click(); const form = page.getByTestId('announcement-form'); const title = `Old tab ${unique()}`; await form.getByLabel('Title').fill(title); await form.getByLabel('Message').fill('Written before'); await page.waitForLoadState('networkidle');
  const two = await ctx.newPage(); await two.goto('/login'); await signInOn(two, u); await expect(bar(page)).toBeVisible(); const list = logins(page); expect(new Set(said)).toEqual(new Set([t.id])); const before = said.length;
  await form.locator('[data-action=send]').click(); await page.getByRole('dialog').getByRole('button', { name: 'Send' }).click(); await expect(form.getByText(CHANGED)).toBeVisible(); await expect(form.getByLabel('Title')).toHaveValue(title); expect((await db().query('SELECT COUNT(*) AS n FROM announcements WHERE title = ?', [title]))[0][0].n).toBe(0);
  await page.getByRole('link', { name: 'Live tests', exact: true }).first().click(); await expect.poll(() => said.length).toBeGreaterThan(before); expect(said).not.toContain(u.id); expect(list).toEqual([]); await ctx.close();
});

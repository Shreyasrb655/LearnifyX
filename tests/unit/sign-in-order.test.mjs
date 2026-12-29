// Which sign-in counts (frontend/src/services/session.js): the one whose button was pressed last, whatever arrives when, in every tab.
// On the page: tests/e2e/release-auth.spec.mjs.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map(); let tabs = []; let n = 0; let log = []; let by = null; // log: every write, [key, value, the tab]
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)); log.push([k, String(v), by]); }, removeItem: (k) => { store.delete(k); log.push([k, null, by]); } };
/** A tab: its own copy of session.js, and what it does when it hears of another tab's change. */
async function tab() {
  let hears; globalThis.addEventListener = (_, f) => { hears = f; };
  const t = { ...(await import(`../../frontend/src/services/session.js?tab=${n += 1}`)), hear: ([key, newValue]) => hears({ key, newValue }) };
  delete globalThis.addEventListener; tabs.push(t); return t;
}
const login = (id, sid, tv = 0) => `x.${Buffer.from(JSON.stringify({ id, sid, tv })).toString('base64url')}.y`;
const A = login(7, 'a'); const B = login(8, 'b'); const here = () => store.get('token') ?? null;
const everyoneHears = () => { for (const t of tabs) t.hear(['learnifyx.signin', store.get('learnifyx.signin') ?? null]); };
beforeEach(() => { store.clear(); tabs = []; log = []; });

test('the sign-in that was begun last counts, in whichever order the answers come', async () => {
  const one = await tab(); const two = await tab();
  let a = one.begin(); let b = two.begin(); assert.ok(two.takeLogin(b, B)); assert.equal(one.stillCounts(a), false); assert.equal(one.takeLogin(a, A), false); assert.equal(here(), B);
  store.clear(); a = one.begin(); b = two.begin(); assert.ok(one.takeLogin(a, A)); assert.ok(two.takeLogin(b, B)); assert.equal(here(), B);
  store.clear(); a = one.begin(); b = one.begin(); assert.ok(one.takeLogin(b, B)); assert.equal(one.takeLogin(a, A), false); assert.equal(here(), B, 'both in one tab');
});

test('a clock that is set back, or stands still, changes nothing about the order', async (t) => {
  const one = await tab(); const two = await tab(); t.mock.timers.enable({ apis: ['Date'], now: 5_000_000 });
  const a = one.begin(); const same = two.begin(); t.mock.timers.setTime(1000); const b = two.begin(); assert.ok(a.n < same.n && same.n < b.n);
  assert.ok(two.takeLogin(b, B)); assert.equal(one.takeLogin(a, A), false); assert.equal(two.takeLogin(same, A), false); assert.equal(here(), B);
});

test('a Sign Out is not undone by a sign-in that was begun before it, also when the browser is empty again as it was then', async () => {
  const one = await tab(); const two = await tab(); const a = one.begin();
  const b = two.begin(); two.takeLogin(b, B); two.endLogin(two.begin(), B); assert.equal(here(), null); assert.equal(one.takeLogin(a, A), false); assert.equal(here(), null);
  assert.ok(one.takeLogin(one.begin(), A), 'a new one is as good as ever'); assert.equal(here(), A);
});

test('a Sign Out counts from the moment it is pressed: a sign-in begun before it is too late, one begun after it is not, and an old tab stops nobody', async () => {
  const one = await tab(); const two = await tab(); store.set('token', B); const a = one.begin(); let out = two.begin(); two.leaveLogin(out, B); assert.equal(here(), B, 'until the server has answered');
  assert.equal(one.takeLogin(a, A), false); assert.equal(one.takeLogin(a, login(8, 'again')), false); two.endLogin(out, B); assert.equal(here(), null);
  store.set('token', B); out = two.begin(); two.leaveLogin(out, B); assert.ok(one.takeLogin(one.begin(), A)); two.endLogin(out, B); assert.equal(here(), A);
  const b = one.begin(); two.leaveLogin(two.begin(), B); assert.ok(one.takeLogin(b, B), 'B\'s old tab, while A is signed in'); assert.equal(here(), B);
});

test('a Sign Out ends its own sign-in, also under a new token, and nobody else\'s', async () => {
  const one = await tab(); const two = await tab(); const out = one.begin(); store.set('token', login(7, 'a', 3)); one.endLogin(out, A); assert.equal(here(), null);
  store.set('token', A); const late = one.begin(); two.takeLogin(two.begin(), B); one.endLogin(late, A); assert.equal(here(), B);
  store.set('token', A); const again = one.begin(); two.takeLogin(two.begin(), login(7, 'again')); one.endLogin(again, A); assert.equal(here(), login(7, 'again'));
});

test('a session that ended by itself, or got a new token, does not stop a sign-in; somebody signed in by an old page does', async () => {
  const one = await tab(); store.set('token', A); let b = one.begin(); store.delete('token'); assert.ok(one.takeLogin(b, B));
  store.clear(); store.set('token', A); b = one.begin(); store.set('token', login(7, 'a', 1)); assert.ok(one.takeLogin(b, B));
  store.clear(); store.set('token', A); b = one.begin(); store.set('token', login(9, 'c')); assert.equal(one.takeLogin(b, B), false); assert.equal(here(), login(9, 'c'));
});

test('two tabs write in the same moment, each without seeing the other, in every order their writes can arrive: the later one is there in the end', async () => {
  for (const out of [false, true]) for (const order of ['aabb', 'abab', 'abba', 'baab', 'baba', 'bbaa']) {
    store.clear(); tabs = []; const one = await tab(); const two = await tab(); if (out) store.set('token', login(9, 'c')); const a = one.begin(); const b = two.begin(); const seen = [...store];
    const wrote = async (act) => { log = []; act(); store.clear(); for (const [k, v] of seen) store.set(k, v); return log; }; // the other tab does not know it yet
    const of = { a: await wrote(() => assert.ok(one.takeLogin(a, A))), b: await wrote(() => (out ? two.endLogin(b, login(9, 'c')) : assert.ok(two.takeLogin(b, B)))) }; assert.deepEqual([of.a.length, of.b.length], [2, 2]);
    const news = []; log = news; for (const who of order) { const [k, v] = of[who].shift(); if (v === null) store.delete(k); else store.set(k, v); news.push([k, v, who === 'a' ? one : two]); }
    let i = 0; for (; i < news.length && i < 50; i += 1) for (const t of [one, two]) if (news[i][2] !== t) { by = t; t.hear(news[i]); } // each hears what the other wrote, and what comes of it
    assert.ok(i < 50, 'they never stop'); assert.equal(here(), out ? null : B, `${order}${out ? ', a Sign Out' : ''}`);
  }
});

test('a tab puts nothing back once something newer counts, or for a page without numbers', async () => {
  const one = await tab(); const two = await tab(); one.takeLogin(one.begin(), A); two.takeLogin(two.begin(), B); everyoneHears(); assert.equal(here(), B);
  store.set('token', login(9, 'c')); everyoneHears(); assert.equal(here(), login(9, 'c')); two.endLogin(two.begin(), login(9, 'c')); everyoneHears(); assert.equal(here(), null);
});

test('a new token is only for the sign-in it was asked by: not for another student, a newer sign-in, or nobody', async () => {
  const one = await tab(); const next = login(7, 'a', 1); const may = (now, from = A, token = next) => { if (now) store.set('token', now); else store.delete('token'); const r = one.renewLogin(from, token); assert.equal(here(), r ? token : now ?? null); return r; };
  assert.equal(may(A), true); assert.equal(may(B), false); assert.equal(may(login(7, 'again')), false); assert.equal(may(null), false); assert.equal(may(A, A, null), false); assert.equal(may(A, A, login(8, 'a', 1)), false);
  assert.equal(may(login(7, 'a', 2)), false, 'an older one never replaces a newer one'); assert.equal(may(next, A, login(7, 'a', 2)), true, 'two at once: the newest stays');
  assert.equal(may('old.token.', 'old.token.', next), false); const plain = `x.${Buffer.from('{"id":7}').toString('base64url')}.y`; assert.equal(may(plain, plain, next), true, 'a login from before the sessions');
});

test('nothing about a person or a login is kept beside the token', async () => {
  const one = await tab(); one.takeLogin(one.begin(), A); assert.deepEqual([...store.keys()].sort(), ['learnifyx.signin', 'learnifyx.signin.n', 'token']);
  assert.match(store.get('learnifyx.signin'), /^\{"n":\d+,"id":"\w+"\}$/); assert.match(store.get('learnifyx.signin.n'), /^\d+$/);
});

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

test('P6-07 as reported: a Sign Out that finishes after a newer one has finished lets no sign-in back in that was begun between them', async () => {
  for (const kept of [A, null]) { // null: the login was gone already when the first Sign Out was pressed
    store.clear(); const [one, two, three] = [await tab(), await tab(), await tab()]; if (kept) store.set('token', kept);
    const first = one.begin(); one.leaveLogin(first, A); const b = three.begin(); const newest = two.begin(); two.leaveLogin(newest, A); two.endLogin(newest, A); assert.equal(here(), null);
    one.endLogin(first, A); assert.equal(JSON.parse(store.get('learnifyx.signin')).id, newest.id, 'the newest one still counts'); assert.equal(three.takeLogin(b, B), false); assert.equal(here(), null);
    assert.ok(three.takeLogin(three.begin(), B), 'one begun afterwards is as good as ever'); one.endLogin(first, A); assert.equal(here(), B);
  }
});

test('two Sign Outs of one login, and the tab of the newer one is closed before it is done: the older one still signs the browser out, and the newer one still counts', async () => {
  const [one, two, three] = [await tab(), await tab(), await tab()]; store.set('token', A); const first = one.begin(); one.leaveLogin(first, A); const b = three.begin(); const newest = two.begin(); two.leaveLogin(newest, A);
  one.endLogin(first, A); assert.equal(here(), null); assert.equal(three.takeLogin(b, B), false); assert.equal(here(), null);
});

/** What should happen, in the plainest form: the highest number that has counted, and whose sign-in is there. */
function plain(start) {
  let top = 0; let now = start;
  return { get now() { return now; }, get top() { return top; },
    press(o) { if (o.out && (!now || now === o.out)) top = Math.max(top, o.n); }, // a Sign Out counts when it is pressed, unless somebody else is signed in
    done(o) { if (o.out) { if (now && now !== o.out) return; now = null; top = Math.max(top, o.n); } else if (o.enters && o.n > top) { now = whose(o.enters); top = o.n; } } };
}
const whose = (t) => { if (!t) return null; const { id, sid } = JSON.parse(Buffer.from(t.split('.')[1], 'base64url')); return `${id}.${sid}`; };
/** Every order in which `count` things can each be pressed and later be answered, the presses in the order 0, 1, 2 ... */
function* orders(count, pressed = 0, open = [], so = []) {
  if (so.length === 2 * count) { yield so; return; }
  if (pressed < count) yield* orders(count, pressed + 1, [...open, pressed], [...so, ['press', pressed]]);
  for (const i of open) yield* orders(count, pressed, open.filter((x) => x !== i), [...so, ['answer', i]]);
}
test('up to four sign-ins, Sign Outs and new tokens in four tabs, in every order they can be pressed and answered: always what the plain rule says, and the number that counts never goes down', async () => {
  const PRESS = { // what is pressed, and in which tab
    'B signs in': (i) => ({ enters: login(8, `b${i}`) }), 'A signs in again': (i) => ({ enters: login(7, `a${i}`) }), 'a refused sign-in': () => ({}),
    'Sign Out in a tab of A': () => ({ shows: A }), 'Sign Out in an old tab of B': () => ({ shows: B }), 'Log out all other devices': () => ({ renews: true }) };
  const names = Object.keys(PRESS); const t = [await tab(), await tab(), await tab(), await tab()]; let played = 0; // the numbers go on from one round to the next
  for (const count of [2, 3, 4]) for (const so of orders(count)) for (let pick = 0; pick < names.length ** count; pick += 1) for (const start of count < 4 ? [A, null] : [A]) {
    store.delete('token'); store.delete('learnifyx.signin'); if (start) store.set('token', start); log = []; const rule = plain(whose(start)); const what = []; let top = 0;
    const did = Array.from({ length: count }, (_, i) => { const name = names[Math.floor(pick / names.length ** i) % names.length]; return { name, ...PRESS[name](i) }; });
    for (const [step, i] of so) {
      const o = did[i]; what.push(`${step} ${i}: ${o.name}`);
      if (step === 'press' && o.renews) { o.from = here(); if (o.from) { const { id, sid } = JSON.parse(Buffer.from(o.from.split('.')[1], 'base64url')); o.next = login(id, sid, i + 1); } } // the same sign-in, a new token
      else if (step === 'press') {
        o.op = t[i].begin(); o.n = o.op.n;
        if (o.shows) { const ends = t[i].tokenOf(t[i].userOf(o.shows)) ?? o.shows; o.out = whose(ends); o.ends = ends; t[i].leaveLogin(o.op, ends); } // as AuthContext.logout does it
        rule.press(o);
      } else if (o.renews) { if (o.from) t[i].renewLogin(o.from, o.next); } else { if (o.out) t[i].endLogin(o.op, o.ends); else if (o.enters) t[i].takeLogin(o.op, o.enters); rule.done(o); }
      const n = JSON.parse(store.get('learnifyx.signin') ?? '{"n":0}').n; const wrong = () => assert.fail(`${what.join('; ')}. There: ${whose(here())}, ${n}. Right: ${rule.now}, ${rule.top}`);
      if (whose(here()) !== rule.now || n !== rule.top || n < top) wrong(); top = n;
      const news = log.filter(([k]) => k === 'learnifyx.signin'); log = []; for (const [k, v] of news) for (const [j, x] of t.entries()) if (j !== i) x.hear([k, v]);
      if (whose(here()) !== rule.now) wrong(); // a tab that heard of it changed something
    }
    played += 1;
  }
  assert.equal(played, 2 * 3 * 6 ** 2 + 2 * 15 * 6 ** 3 + 105 * 6 ** 4);
});

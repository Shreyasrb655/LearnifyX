// The queue of finished lesson steps (frontend/src/services/stepQueue.js): what it keeps, what it drops, the order, and who may send.
// On the page: tests/e2e/release-recovery.spec.mjs. On the server: tests/api/mission-events.test.mjs.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { someoneElse } from '../../frontend/src/services/session.js';
import { stepQueue } from '../../frontend/src/services/stepQueue.js';

const store = new Map();
const storage = { get length() { return store.size; }, key: (i) => [...store.keys()][i] ?? null, getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
/** Web Locks between the "tabs" of a test, as far as the queue uses them. */
function makeLocks() {
  let held = Promise.resolve(); let busy = 0;
  return { request(name, a, b) {
    const work = b ?? a; if (b && a.ifAvailable && busy) return Promise.resolve(work(null));
    busy += 1; const mine = held.then(() => work({ name })).finally(() => { busy -= 1; }); held = mine.catch(() => {}); return mine;
  } };
}
const browser = (locks) => Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks } });
const login = (id) => (id == null ? store.delete('token') : store.set('token', `x.${Buffer.from(JSON.stringify({ id, email: 'ä@test.local' })).toString('base64url')}.y`));
const kept = () => [...store.keys()].filter((k) => k !== 'token').sort();
const step = (id, over = {}) => ({ approach: 'discovery', chapter_id: 'c', mission_id: id, outcome: 'completed', duration_ms: 5, wrong_moves: 0, hints: 0, ...over });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const refused = (status) => Object.assign(new Error('refused'), status ? { response: { status } } : {});
/** A page: its queue, what it sent (sent: the mission, ids: the id of the step, tokens: the login). fails: the errors of its next requests, in order. hear: the wait, short here. */
function tab(fails = [], wait = 0, hear = [5]) {
  const sent = []; const ids = []; const tokens = [];
  const q = stepQueue(async (topic, s, token) => { sent.push(s.mission_id); ids.push(s.event_id); tokens.push(token); assert.ok(!('resend' in s)); if (wait) await new Promise((r) => setTimeout(r, wait)); const e = fails.shift(); if (e) throw e; }, ...hear);
  return { ...q, sent, ids, tokens };
}
beforeEach(() => { store.clear(); globalThis.localStorage = storage; browser(makeLocks()); login(7); });

test('a step that arrives is sent once, as always, and nothing is left', async () => {
  const t = tab(); await t.add(7, 42, step('a')); await t.add(7, 42, step('b')); await t.send(7); assert.deepEqual([t.sent, kept()], [['a', 'b'], []]);
});

test('no answer, a timeout, a 5xx, a 401, a 408 and a 429 keep the step, with its id; any other refusal drops it', async () => {
  for (const s of [null, 500, 502, 503, 504, 401, 408, 429]) { store.clear(); login(7); const t = tab([refused(s)]); await t.add(7, 42, step('a')); assert.equal(kept().length, 1, `${s}`); await t.send(7); assert.deepEqual([t.sent, kept()], [['a', 'a'], []], `${s}`); assert.match(t.ids[0], UUID); assert.equal(t.ids[1], t.ids[0]); }
  for (const s of [400, 403, 404, 409, 413, 422]) { store.clear(); login(7); const t = tab([refused(s)]); await t.add(7, 42, step('a')); await t.send(7); assert.deepEqual([t.sent, kept()], [['a'], []], `${s}`); }
});

test('oldest first, and never past a step that did not arrive; a refused one does not hold the others up', async () => {
  const t = tab([refused(), refused(), refused(503)]); for (const id of ['a', 'b', 'c']) await t.add(7, 42, step(id));
  assert.deepEqual([t.sent, kept().length], [['a', 'a', 'a'], 3]);
  await t.send(7); assert.deepEqual(t.sent.slice(3), ['a', 'b', 'c']);
  const u = tab([refused(400)], 5); await Promise.all(['a', 'b', 'c'].map((id) => u.add(7, 42, step(id)))); assert.deepEqual([u.sent, kept()], [['a', 'b', 'c'], []]);
});

test('only finished steps wait: an abandoned one is sent once and forgotten', async () => {
  const t = tab([refused()]); await t.add(7, 42, step('a', { outcome: 'abandoned' })); assert.deepEqual([t.sent, kept()], [['a'], []]); await t.send(7); assert.equal(t.sent.length, 1);
});

test('each student has a queue of their own, and nothing goes out with another login or none', async () => {
  const t = tab([refused(), refused()]); await t.add(7, 42, step('a')); login(71); await t.add(71, 42, step('b')); assert.deepEqual(kept().map((k) => k.split('.')[2]), ['u7', 'u71']);
  await t.send(7); assert.deepEqual(t.sent, ['a', 'b'], '71 is signed in: nothing of 7'); await t.send(71); assert.deepEqual(t.sent.at(-1), 'b'); login(null); await t.send(7); assert.equal(kept().length, 1);
  login(7); await t.send(7); assert.deepEqual([t.sent.at(-1), kept()], ['a', []]);
});

test('what is kept holds the topic and the step, no login', async () => {
  const t = tab([refused()]); await t.add(7, 42, step('a')); const [k] = kept(); assert.match(k, /^learnifyx\.steps\.u7\.\d{13}\.\w+$/); const { topicId, step: { event_id: id, ...rest } } = JSON.parse(store.get(k)); assert.deepEqual([topicId, rest, id], [42, step('a'), t.ids[0]]);
});

test('at most 50 steps, the newest; none older than 7 days', async () => {
  const day = 24 * 3600e3; const put = (user, ago, id) => store.set(`learnifyx.steps.u${user}.${Date.now() - ago}.x`, JSON.stringify({ topicId: 42, step: step(id) }));
  put(7, 7.1 * day, 'old'); put(8, 8 * day, 'someone else, old'); put(8, day, 'someone else'); put(7, 6.9 * day, 'young');
  const t = tab(); await t.send(7); assert.deepEqual([t.sent, kept().map((k) => k.split('.')[2])], [['young'], ['u8']]);
  store.clear(); login(7); const off = tab(Array.from({ length: 60 }, () => refused())); for (let i = 0; i < 53; i += 1) await off.add(7, 42, step(`s${i}`));
  const on = tab(); await on.send(7); assert.deepEqual(on.sent, Array.from({ length: 50 }, (_, i) => `s${i + 3}`));
});

test('two tabs at once: one sends, the other finds nothing left; a step made meanwhile in the other tab still goes', async () => {
  const off = tab([refused(), refused()]); await off.add(7, 42, step('a')); await off.add(7, 42, step('b'));
  const x = tab([], 5); const y = tab([], 5); await Promise.all([x.send(7), y.send(7)]); assert.deepEqual([[...x.sent, ...y.sent], kept()], [['a', 'b'], []]);
  const z = tab([], 5); await Promise.all([x.add(7, 42, step('c')), z.add(7, 42, step('d'))]); assert.deepEqual([[...x.sent.slice(2), ...z.sent].map((s) => s.slice(0, 1)).sort(), kept()], [['c', 'd'], []]);
});

// WebKit (iPhone, Safari): measured at 5 of 100 handovers, the other tab gets the lock up to 30 ms before it hears that the entry is gone.
test('another tab hears late that a step is gone: it does not send that step again, and its own step still goes', async () => {
  const late = { ...storage, get length() { return store.size; }, removeItem: (k) => { setTimeout(() => store.delete(k), 60); } }; globalThis.localStorage = late;
  const one = tab([], 20, []); const two = tab([], 0, []); /* with the app's own wait */ const sending = one.add(7, 42, step('a')); await Promise.all([sending, two.send(7)]); assert.deepEqual([one.sent, two.sent], [['a'], []], 'the second tab waited for the lock');
  await one.add(7, 42, step('b')); await two.send(7); assert.deepEqual([one.sent, two.sent], [['a', 'b'], []], 'the lock was free again');
  await one.add(7, 42, step('c')); await two.add(7, 42, step('d')); await new Promise((r) => setTimeout(r, 100)); assert.deepEqual([one.sent, two.sent.map((x) => x.split(' ')[0]), kept()], [['a', 'b', 'c'], ['d'], []]);
});

test('the connection comes back while a request is still failing: it is tried again', async () => {
  const t = tab([refused()], 5); const first = t.add(7, 42, step('a')); await t.send(7); await first; assert.deepEqual([t.sent, kept()], [['a', 'a'], []]);
});

test('somebody else is signed in: what cannot wait in the queue is not sent at all, and their own steps go as always', async () => {
  const t = tab(); login(71); assert.deepEqual([someoneElse(7), someoneElse('7'), someoneElse(71), someoneElse('71'), someoneElse(null)], [true, true, false, false, false]);
  await t.add(7, 42, step('a', { outcome: 'abandoned' })); assert.deepEqual([t.sent, kept()], [[], []]);
  const set = localStorage.setItem; localStorage.setItem = () => { throw new Error('full'); };
  try { await t.add(7, 42, step('b')); assert.deepEqual(t.sent, [], 'no room to keep it, and not their step'); await t.add(71, 42, step('c')); assert.deepEqual(t.sent, ['c']); } finally { localStorage.setItem = set; }
  login(null); assert.equal(someoneElse(7), false);
});
test('without Web Locks a step goes with its id as well; without storage it is sent once, with an id; a broken entry is dropped', async () => {
  browser(undefined); const t = tab(); await t.add(7, 42, step('a')); assert.deepEqual([t.sent, kept()], [['a'], []]);
  store.set(`learnifyx.steps.u7.${Date.now()}.x`, '{'); await t.send(7); assert.deepEqual([t.sent.length, kept()], [1, []]);
  globalThis.localStorage = { get length() { throw new Error('off'); }, key() {}, getItem() { throw new Error('off'); }, setItem() { throw new Error('off'); }, removeItem() {} };
  const s = tab([refused()]); await s.add(7, 42, step('a')); await s.send(7); assert.deepEqual(s.sent, ['a']); assert.match(s.ids[0], UUID);
});

test('the id belongs to one play: kept over a closed browser, another tab and every try, a new one for the next play, also the same in everything', async () => {
  const t = tab([refused(), refused(503), refused(), refused()]); await t.add(7, 42, step('a')); await t.add(7, 42, step('a')); const saved = new Map(store); assert.equal(new Set(t.ids).size, 1, 'the first one blocks the second');
  store.clear(); for (const [k, v] of saved) store.set(k, v); // the browser was closed and opened again
  const later = tab([refused()]); await later.send(7); const other = tab(); await other.send(7);
  assert.equal(later.ids[0], t.ids[0]); assert.equal(other.ids[0], t.ids[0]); assert.equal(other.ids.length, 2); assert.match(other.ids[1], UUID); assert.notEqual(other.ids[1], other.ids[0]); assert.deepEqual(kept(), []);
});

test('no crypto.randomUUID (a page without https): the id is made another way, as safe', async () => {
  const real = Object.getOwnPropertyDescriptor(globalThis, 'crypto'); const c = globalThis.crypto; Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { getRandomValues: (a) => c.getRandomValues(a) } });
  try { const t = tab(); for (let i = 0; i < 200; i += 1) await t.add(7, 42, step('a')); for (const x of t.ids) assert.match(x, UUID); assert.equal(new Set(t.ids).size, 200); } finally { Object.defineProperty(globalThis, 'crypto', real); }
});

test('Q16: an entry without an id gets the same one in every tab, made from its key', async () => {
  const key = `learnifyx.steps.u7.${Date.now()}.k3x9ab`; const old = JSON.stringify({ topicId: 42, step: step('a') });
  const seen = []; for (let i = 0; i < 2; i += 1) { store.set(key, old); const t = tab(); await t.send(7); seen.push(...t.ids); }
  assert.deepEqual(seen, [key.slice('learnifyx.steps.u7.'.length), key.slice('learnifyx.steps.u7.'.length)]); assert.match(seen[0], /^[A-Za-z0-9._-]{8,64}$/);
});

/** Alarms of 30 s and more go off when the test says so. */
async function withAlarms(work) {
  const [set, clear] = [globalThis.setTimeout, globalThis.clearTimeout]; const all = [];
  globalThis.setTimeout = (f, ms, ...rest) => { if (!(ms >= 30000)) return set(f, ms, ...rest); const a = { ms, on: true, ring: () => { a.on = false; f(); } }; all.push(a); return a; };
  globalThis.clearTimeout = (x) => { if (all.includes(x)) x.on = false; else clear(x); };
  try { await work({ all, on: () => all.filter((a) => a.on) }); } finally { globalThis.setTimeout = set; globalThis.clearTimeout = clear; }
}
const settled = () => new Promise((r) => { setTimeout(r, 40); });

test('while steps wait the page tries again after 30 s, 1, 2 and then every 5 minutes, with one timer, and stops when nothing waits', () => withAlarms(async ({ all, on }) => {
  const t = tab(Array.from({ length: 8 }, () => refused(429))); await t.add(7, 42, step('a')); await t.add(7, 42, step('b')); await t.send(7); assert.equal(on().length, 1, 'new steps make no second timer'); assert.deepEqual(t.sent, ['a', 'a', 'a']);
  for (let i = 0; i < 5; i += 1) { on()[0].ring(); await settled(); assert.equal(on().length, 1); } assert.deepEqual(all.map((a) => a.ms / 1000), [30, 60, 120, 300, 300, 300]);
  on()[0].ring(); await settled(); assert.deepEqual([t.sent.slice(-2), kept(), on().length], [['a', 'b'], [], 0]);
  const u = tab([refused()]); await u.add(7, 42, step('c')); assert.equal(on()[0].ms, 30000, 'from the beginning again'); await u.send(7); assert.deepEqual([kept(), on().length], [[], 0], 'it arrived another way: the timer is off');
}));

test('no timer without a waiting step, for somebody else or signed out', () => withAlarms(async ({ all, on }) => {
  const t = tab([null, refused(), refused()]); await t.add(7, 42, step('a')); assert.equal(all.length, 0); await t.add(7, 42, step('b')); assert.equal(on().length, 1);
  login(71); on()[0].ring(); await settled(); assert.deepEqual([t.sent, on().length, kept().length], [['a', 'b'], 0, 1], 'another student is signed in');
  login(7); await t.send(7); assert.equal(on().length, 1); login(null); on()[0].ring(); await settled(); assert.deepEqual([on().length, kept().length], [0, 1]);
}));

test('A07: another student signs in between the look at the login and the request: the step goes out with the login that was looked at', async () => {
  const mine = store.get('token'); const get = storage.getItem; let reads = 0;
  globalThis.localStorage = { ...storage, get length() { return store.size; }, getItem: (k) => { const v = get(k); if (k === 'token' && (reads += 1) === 1) login(71); return v; } };
  const t = tab(); await t.add(7, 42, step('a')); assert.deepEqual([t.sent, t.tokens, kept()], [['a'], [mine], []]);
  store.clear(); login(7); reads = 0; localStorage.setItem = () => { throw new Error('full'); }; const u = tab(); await u.add(7, 42, step('b')); assert.deepEqual([u.sent, u.tokens], [['b'], [mine]], 'and when there is no room to keep it');
});

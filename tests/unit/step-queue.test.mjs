// The queue of finished lesson steps (frontend/src/services/stepQueue.js): what it keeps, what it drops, the order, and who may send.
// On the page: tests/e2e/release-recovery.spec.mjs. On the server: tests/api/resend-step.test.mjs.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { someoneElse, stepQueue } from '../../frontend/src/services/stepQueue.js';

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
const refused = (status) => Object.assign(new Error('refused'), status ? { response: { status } } : {});
/** A page: its queue, and what it sent as "mission" or "mission again". fails: the errors of its next requests, in order. hear: the wait, short here. */
function tab(fails = [], wait = 0, hear = [5]) {
  const sent = [];
  const q = stepQueue(async (topic, s) => { sent.push(`${s.mission_id}${s.resend ? ' again' : ''}`); if (wait) await new Promise((r) => setTimeout(r, wait)); const e = fails.shift(); if (e) throw e; }, ...hear);
  return { ...q, sent };
}
beforeEach(() => { store.clear(); globalThis.localStorage = storage; browser(makeLocks()); login(7); });

test('a step that arrives is sent once, as always, and nothing is left', async () => {
  const t = tab(); await t.add(7, 42, step('a')); await t.add(7, 42, step('b')); await t.send(7); assert.deepEqual([t.sent, kept()], [['a', 'b'], []]);
});

test('no answer, a timeout, a 5xx and a 401 keep the step; any other refusal drops it', async () => {
  for (const s of [null, 500, 502, 503, 504, 401]) { store.clear(); login(7); const t = tab([refused(s)]); await t.add(7, 42, step('a')); assert.equal(kept().length, 1, `${s}`); await t.send(7); assert.deepEqual([t.sent, kept()], [['a', 'a again'], []], `${s}`); }
  for (const s of [400, 403, 404, 409, 413, 422, 429]) { store.clear(); login(7); const t = tab([refused(s)]); await t.add(7, 42, step('a')); await t.send(7); assert.deepEqual([t.sent, kept()], [['a'], []], `${s}`); }
});

test('oldest first, and never past a step that did not arrive; a refused one does not hold the others up', async () => {
  const t = tab([refused(), refused(), refused(503)]); for (const id of ['a', 'b', 'c']) await t.add(7, 42, step(id));
  assert.deepEqual([t.sent, kept().length], [['a', 'a again', 'a again'], 3]);
  await t.send(7); assert.deepEqual(t.sent.slice(3), ['a again', 'b again', 'c again']);
  const u = tab([refused(400)], 5); await Promise.all(['a', 'b', 'c'].map((id) => u.add(7, 42, step(id)))); assert.deepEqual([u.sent, kept()], [['a', 'b', 'c'], []]);
});

test('only finished steps wait: an abandoned one is sent once and forgotten', async () => {
  const t = tab([refused()]); await t.add(7, 42, step('a', { outcome: 'abandoned' })); assert.deepEqual([t.sent, kept()], [['a'], []]); await t.send(7); assert.equal(t.sent.length, 1);
});

test('each student has a queue of their own, and nothing goes out with another login or none', async () => {
  const t = tab([refused(), refused()]); await t.add(7, 42, step('a')); login(71); await t.add(71, 42, step('b')); assert.deepEqual(kept().map((k) => k.split('.')[2]), ['u7', 'u71']);
  await t.send(7); assert.deepEqual(t.sent, ['a', 'b'], '71 is signed in: nothing of 7'); await t.send(71); assert.deepEqual(t.sent.at(-1), 'b again'); login(null); await t.send(7); assert.equal(kept().length, 1);
  login(7); await t.send(7); assert.deepEqual([t.sent.at(-1), kept()], ['a again', []]);
});

test('what is kept holds the topic and the step, no login', async () => {
  const t = tab([refused()]); await t.add(7, 42, step('a')); const [k] = kept(); assert.match(k, /^learnifyx\.steps\.u7\.\d{13}\.\w+$/); assert.deepEqual(JSON.parse(store.get(k)), { topicId: 42, step: step('a') });
});

test('at most 50 steps, the newest; none older than 7 days', async () => {
  const day = 24 * 3600e3; const put = (user, ago, id) => store.set(`learnifyx.steps.u${user}.${Date.now() - ago}.x`, JSON.stringify({ topicId: 42, step: step(id) }));
  put(7, 7.1 * day, 'old'); put(8, 8 * day, 'someone else, old'); put(8, day, 'someone else'); put(7, 6.9 * day, 'young');
  const t = tab(); await t.send(7); assert.deepEqual([t.sent, kept().map((k) => k.split('.')[2])], [['young again'], ['u8']]);
  store.clear(); login(7); const off = tab(Array.from({ length: 60 }, () => refused())); for (let i = 0; i < 53; i += 1) await off.add(7, 42, step(`s${i}`));
  const on = tab(); await on.send(7); assert.deepEqual(on.sent, Array.from({ length: 50 }, (_, i) => `s${i + 3} again`));
});

test('two tabs at once: one sends, the other finds nothing left; a step made meanwhile in the other tab still goes, marked', async () => {
  const off = tab([refused(), refused()]); await off.add(7, 42, step('a')); await off.add(7, 42, step('b'));
  const x = tab([], 5); const y = tab([], 5); await Promise.all([x.send(7), y.send(7)]); assert.deepEqual([[...x.sent, ...y.sent], kept()], [['a again', 'b again'], []]);
  const z = tab([], 5); await Promise.all([x.add(7, 42, step('c')), z.add(7, 42, step('d'))]); assert.deepEqual([[...x.sent.slice(2), ...z.sent].map((s) => s.slice(0, 1)).sort(), kept()], [['c', 'd'], []]); assert.ok([...x.sent, ...z.sent].includes('d again'));
});

// WebKit (iPhone, Safari): measured at 5 of 100 handovers, the other tab gets the lock up to 30 ms before it hears that the entry is gone.
test('another tab hears late that a step is gone: it does not send that step again, and its own step still goes', async () => {
  const late = { ...storage, get length() { return store.size; }, removeItem: (k) => { setTimeout(() => store.delete(k), 60); } }; globalThis.localStorage = late;
  const one = tab([], 20, []); const two = tab([], 0, []); /* with the app's own wait */ const sending = one.add(7, 42, step('a')); await Promise.all([sending, two.send(7)]); assert.deepEqual([one.sent, two.sent], [['a'], []], 'the second tab waited for the lock');
  await one.add(7, 42, step('b')); await two.send(7); assert.deepEqual([one.sent, two.sent], [['a', 'b'], []], 'the lock was free again');
  await one.add(7, 42, step('c')); await two.add(7, 42, step('d')); await new Promise((r) => setTimeout(r, 100)); assert.deepEqual([one.sent, two.sent.map((x) => x.split(' ')[0]), kept()], [['a', 'b', 'c'], ['d'], []]);
});

test('the connection comes back while a request is still failing: it is tried again', async () => {
  const t = tab([refused()], 5); const first = t.add(7, 42, step('a')); await t.send(7); await first; assert.deepEqual([t.sent, kept()], [['a', 'a again'], []]);
});

test('somebody else is signed in: what cannot wait in the queue is not sent at all, and their own steps go as always', async () => {
  const t = tab(); login(71); assert.deepEqual([someoneElse(7), someoneElse('7'), someoneElse(71), someoneElse('71'), someoneElse(null)], [true, true, false, false, false]);
  await t.add(7, 42, step('a', { outcome: 'abandoned' })); assert.deepEqual([t.sent, kept()], [[], []]);
  const set = localStorage.setItem; localStorage.setItem = () => { throw new Error('full'); };
  try { await t.add(7, 42, step('b')); assert.deepEqual(t.sent, [], 'no room to keep it, and not their step'); await t.add(71, 42, step('c')); assert.deepEqual(t.sent, ['c']); } finally { localStorage.setItem = set; }
  login(null); assert.equal(someoneElse(7), false);
});
test('without Web Locks every step is marked; without storage a step is sent once, as before; a broken entry is dropped', async () => {
  browser(undefined); const t = tab(); await t.add(7, 42, step('a')); assert.deepEqual([t.sent, kept()], [['a again'], []]);
  store.set(`learnifyx.steps.u7.${Date.now()}.x`, '{'); await t.send(7); assert.deepEqual([t.sent.length, kept()], [1, []]);
  globalThis.localStorage = { get length() { throw new Error('off'); }, key() {}, getItem() { throw new Error('off'); }, setItem() { throw new Error('off'); }, removeItem() {} };
  const s = tab([refused()]); await s.add(7, 42, step('a')); await s.send(7); assert.deepEqual(s.sent, ['a']);
});

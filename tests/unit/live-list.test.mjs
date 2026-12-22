// The live monitor's list builds its cards a few at a time: never more than 4, never more than half the
// connection pool, however many teachers ask at once; in the same order; one broken card harms no other.
// (GitHub run 17: 190 cards one by one took longer than the page waits.)
import '../lib/unit-env.mjs';
import test, { after, mock } from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_CONNECTION_LIMIT = '6'; // half is 3, so the pool decides, not the 4
const { default: pool } = await import('../../backend/src/config/database.js');
const { cardsAtOnce, liveCards } = await import('../../backend/src/services/liveTestService.js');
const { slots } = await import('../../backend/src/utils/slots.js');

const N = 30;
const BROKEN = 17;
const HOUR = 3600e3;
// Newest first on the page; the database gives them oldest first. Every third one is finished.
const row = (id) => ({ id, user_id: id, kind: 'evaluation', test_pool: null, status: id % 3 ? 'in_progress' : 'completed', started_at: new Date(Date.now() - HOUR + id * 1000), completed_at: id % 3 ? null : new Date(), time_limit_seconds: null, served_question_ids: '[1]', total_questions: 1, first_name: `S${id}`, last_name: '' });
const all = Array.from({ length: N }, (_, i) => row(i + 1));
let broken = null; let working = new Map(); let most = 0;
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

// Later cards answer sooner, so an order taken from who finishes first would be wrong.
const answer = async (sql, params = []) => {
  if (/SELECT at\.id, at\.started_at/.test(sql)) return [all.filter((a) => (a.status === 'in_progress') === /= 'in_progress'/.test(sql))];
  const id = /FROM assessment_questions/.test(sql) ? null : Number(params[0]);
  const key = Symbol('query');
  working.set(key, id); most = Math.max(most, working.size);
  try {
    await wait(id ? (N - id) % 7 : 1);
    if (/FROM test_events/.test(sql) && id === broken) throw Object.assign(new Error('lost'), { code: 'ECONNRESET' });
    return [/FROM assessment_attempts/.test(sql) ? all.filter((a) => a.id === id) : []];
  } finally { working.delete(key); }
};
mock.method(pool, 'execute', answer); mock.method(pool, 'query', answer);
after(() => mock.restoreAll());
const list = async () => (await liveCards()).map((c) => c.attempt_id);
const newestFirst = all.map((a) => a.id).reverse();

test('how many cards at a time: at most 4, never more than half the pool, at least 1', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 100].map(cardsAtOnce), [1, 1, 1, 2, 2, 3, 3, 4, 4, 4, 4]);
  assert.equal(cardsAtOnce(NaN), 1);
});

test('the list: several at a time, never over the limit, newest first whoever finishes first', async () => {
  most = 0; broken = null;
  assert.deepEqual(await list(), newestFirst);
  assert.equal(most, 3); // more than one, so it is quicker; not more than half of 6
});

test('three teachers at once share the same limit, and each gets the whole list', async () => {
  most = 0; broken = null;
  for (const ids of await Promise.all([list(), list(), list()])) assert.deepEqual(ids, newestFirst);
  assert.equal(most, 3);
});

test('one card that fails is logged and left out; the others keep their order and the next list is whole', async () => {
  const spy = mock.method(console, 'error', () => {});
  broken = BROKEN; most = 0;
  assert.deepEqual(await list(), newestFirst.filter((id) => id !== BROKEN));
  const lines = spy.mock.calls.map((c) => c.arguments.join(' '));
  spy.mock.restore();
  assert.deepEqual(lines.map((l) => l.trim()), [`[live] card ${BROKEN} failed: ECONNRESET lost`]);
  broken = null;
  assert.deepEqual(await list(), newestFirst); // its place was given back
  assert.equal(most, 3);
});

test('a place is given back after an error, so failures never use the places up', async () => {
  const run = slots(2);
  for (let i = 0; i < 5; i += 1) await assert.rejects(run(async () => { throw new Error('no'); }), /no/);
  let busy = 0; let top = 0;
  const out = await Promise.all([5, 1, 3, 2].map((n) => run(async () => { busy += 1; top = Math.max(top, busy); await wait(n); busy -= 1; return n; })));
  assert.deepEqual([out, top], [[5, 1, 3, 2], 2]);
});

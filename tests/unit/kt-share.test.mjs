// Overlapping requests for one student's knowledge state share one ML call: only while it runs, never across
// students, and never across a hand-in (the state would lack the new answers).
import '../lib/unit-env.mjs';
import test, { beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';

const calls = [];
globalThis.fetch = (url) => new Promise((resolve, reject) => {
  const n = calls.length + 1;
  calls.push({ url: String(url), answer: () => resolve(new Response(JSON.stringify({ n, topics: [] }), { status: 200 })), fail: () => reject(new Error('down')) });
});
const { default: pool } = await import('../../backend/src/config/database.js');
mock.method(pool, 'execute', async () => [[]]); mock.method(pool, 'query', async () => [[]]);
const { ktState } = await import('../../backend/src/services/ktRequests.js');
const { submitAttempt } = await import('../../backend/src/services/assessmentService.js');
const { getMyKtState } = await import('../../backend/src/controllers/mlController.js');
beforeEach(() => { calls.forEach((c) => c.answer()); calls.length = 0; });

test('requests that overlap share one call; the next one asks again', async () => {
  const both = [ktState(1), ktState('1')];
  assert.equal(calls.length, 1);
  calls[0].answer();
  assert.deepEqual((await Promise.all(both)).map((s) => s.n), [1, 1]);
  const later = ktState(1);
  assert.equal(calls.length, 2, 'an answered call was reused');
  calls[1].answer(); assert.equal((await later).n, 2);
});

test('two students never share', async () => {
  const both = [ktState(1), ktState(2)];
  assert.deepEqual(calls.map((c) => new URL(c.url).pathname), ['/kt/student/1/state', '/kt/student/2/state']);
  calls[1].answer(); calls[0].answer();
  assert.deepEqual((await Promise.all(both)).map((s) => s.n), [1, 2]);
});

test('a failed call fails for those waiting and is not kept', async () => {
  const both = [ktState(1), ktState(1)];
  calls[0].fail();
  for (const r of await Promise.allSettled(both)) assert.equal(r.reason.statusCode, 503);
  const again = ktState(1); assert.equal(calls.length, 2); calls[1].answer(); await again;
});

test('a short limit ends one caller only', async () => {
  const [steve, page] = [ktState(1, { timeoutMs: 30 }), ktState(1)];
  await assert.rejects(steve, (e) => e.statusCode === 503);
  calls[0].answer();
  assert.equal((await page).n, 1); assert.equal(calls.length, 1);
});

test('a request after or during a hand-in never gets a call that began before it ended', async () => {
  const before = ktState(1);
  let release; const held = new Promise((r) => { release = r; });
  const conn = { execute: async () => { await held; return [[]]; }, query: async () => [[]], beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release() {}, destroy() {} };
  const get = mock.method(pool, 'getConnection', async () => conn);
  const handIn = submitAttempt(1, 5, []); // no such attempt: it ends with 404, as any other end
  const during = [ktState(1), ktState(1)];
  assert.equal(calls.length, 3, 'a request during the hand-in joined another call');
  release();
  await assert.rejects(handIn, (e) => e.statusCode === 404);
  const after = ktState(1);
  assert.equal(calls.length, 4, 'a request after the hand-in joined an older call');
  calls.forEach((c) => c.answer());
  assert.deepEqual((await Promise.all([before, ...during, after])).map((s) => s.n), [1, 2, 3, 4]);
  get.mock.restore();
});

test('the page’s own requests go through it: two at once make one call', async () => {
  const res = () => { const r = { json(b) { r.body = b; } }; return r; };
  const [a, b] = [res(), res()];
  const both = [getMyKtState({ user: { id: 9 } }, a), getMyKtState({ user: { id: 9 } }, b)];
  assert.equal(calls.length, 1);
  calls[0].answer(); await Promise.all(both);
  assert.deepEqual([a.body.data.n, b.body.data.n], [1, 1]);
});

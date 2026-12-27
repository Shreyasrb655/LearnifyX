// A lesson step that the page sends again (resend: true, frontend/src/services/stepQueue.js): the server adds it only when it does not
// have that step yet. A step without the mark is saved as always, and a step played again is a step of its own.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { api, ok, shape } from '../lib/client.mjs';
import { closeDb, db, student } from '../lib/users.mjs';

after(closeDb);
const STEP = { approach: 'discovery', chapter_id: 'ch-tables', mission_id: 'tables-1', outcome: 'completed', duration_ms: 21456, wrong_moves: 1, hints: 2 };
const send = (u, step, topic = 42) => ok('POST', `/personalise/topics/${topic}/missions`, { token: u.token, body: step }, 200);
const count = async (u) => (await db().query('SELECT COUNT(*) AS n FROM mission_events WHERE user_id = ?', [u.id]))[0][0].n;

test('a step sent again is there once, and the answer is the usual one', async () => {
  const u = await student(); const first = await send(u, STEP); const again = await send(u, { ...STEP, resend: true });
  shape(again, { profile: 'object' }); assert.deepEqual(Object.keys(again), Object.keys(first)); assert.equal(await count(u), 1);
});

test('a step sent again that never arrived is added, with everything it holds', async () => {
  const u = await student(); await send(u, { ...STEP, resend: true }); await send(u, { ...STEP, resend: true });
  const [rows] = await db().query('SELECT topic_id, approach, chapter_id, mission_id, outcome, duration_ms, wrong_moves, hints FROM mission_events WHERE user_id = ?', [u.id]);
  assert.deepEqual(rows.map((r) => ({ ...r })), [{ topic_id: 42, ...STEP }]);
});

test('a step that differs in anything, or is another student\'s, is another step', async () => {
  const u = await student(); const other = await student(); await send(u, STEP);
  const others = [{ approach: 'story' }, { chapter_id: 'ch-join' }, { mission_id: 'tables-2' }, { outcome: 'abandoned' }, { duration_ms: 21457 }, { wrong_moves: 0 }, { hints: 0 }];
  for (const [i, x] of others.entries()) { await send(u, { ...STEP, ...x, resend: true }); assert.equal(await count(u), i + 2, JSON.stringify(x)); }
  await send(u, { ...STEP, resend: true }, 43); assert.equal(await count(u), others.length + 2, 'another topic');
  await send(other, { ...STEP, resend: true }); assert.equal(await count(other), 1);
});

test('a time above the limit and missing numbers are compared as they are stored', async () => {
  const u = await student(); const long = { ...STEP, duration_ms: 9e9 }; await send(u, long); await send(u, { ...long, resend: true }); assert.equal(await count(u), 1);
  const bare = { approach: 'discovery', chapter_id: 'c', mission_id: 'm', outcome: 'completed' }; await send(u, bare); await send(u, { ...bare, resend: true }); assert.equal(await count(u), 2);
});

test('without the mark, or with anything but true, a step is saved as always', async () => {
  const u = await student(); for (const x of [{}, {}, { resend: false }, { resend: 'true' }, { resend: 1 }]) await send(u, { ...STEP, ...x }); assert.equal(await count(u), 5);
});

test('the same step sent again eight times at the same moment is there once', async () => {
  for (let round = 0; round < 4; round += 1) {
    const u = await student(); const all = await Promise.all(Array.from({ length: 8 }, () => api('POST', '/personalise/topics/42/missions', { token: u.token, body: { ...STEP, resend: true } })));
    assert.deepEqual(all.map((r) => r.status), Array(8).fill(200)); assert.equal(await count(u), 1);
  }
});

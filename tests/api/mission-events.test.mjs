// A finished lesson step has one id for life (event_id, made by the page: frontend/src/services/stepQueue.js). The database keeps one row
// per student and id, however often and in whatever order the step arrives; two plays have two ids and are two rows, also when everything
// measured is the same. A step without an id (a page opened before this release) is saved as on the version before.
// What happens inside the server between its statements: tests/db/mission-events.test.mjs.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { api, fails, ok, shape } from '../lib/client.mjs';
import { closeDb, db, student } from '../lib/users.mjs';

after(closeDb);
const STEP = { approach: 'discovery', chapter_id: 'ch-tables', mission_id: 'tables-1', outcome: 'completed', duration_ms: 21456, wrong_moves: 0, hints: 1 };
const id = () => crypto.randomUUID();
const raw = (u, step, topic = 42) => api('POST', `/personalise/topics/${topic}/missions`, { token: u.token, body: step });
const send = (u, step, topic = 42) => ok('POST', `/personalise/topics/${topic}/missions`, { token: u.token, body: step }, 200);
const rows = async (u) => (await db().query('SELECT * FROM mission_events WHERE user_id = ? ORDER BY id', [u.id]))[0].map((r) => ({ ...r }));
const count = async (u) => (await rows(u)).length;

test('Q01, Q02, Q04: a step arrives, and arrives again because its reply was lost: one row with everything it holds, and the usual answer both times', async () => {
  const u = await student(); const step = { ...STEP, event_id: id() }; const first = await send(u, step); const was = await rows(u); const again = await send(u, step);
  shape(again, { profile: 'object' }); assert.deepEqual(again, first, 'the profile counts it once'); assert.deepEqual(await rows(u), was, 'nothing changed, the time neither');
  const { id: _, created_at: at, user_id: user, topic_id: topic, ...kept } = was[0]; assert.equal(was.length, 1); assert.ok(at); assert.deepEqual([user, topic, kept], [u.id, 42, step]);
});

test('Q07, P6-01 as reported: played twice for more than 15 minutes, the second one arrives by a second try: two rows', async () => {
  const u = await student(); await send(u, { ...STEP, duration_ms: 960000, event_id: id() });
  await send(u, { ...STEP, duration_ms: 1020000, event_id: id(), resend: true }); // the old mark means nothing any more
  assert.deepEqual((await rows(u)).map((r) => r.duration_ms), [900000, 900000]);
});

test('Q06: two plays that are the same in everything are two rows, each of them once', async () => {
  const u = await student(); const one = { ...STEP, event_id: id() }; const two = { ...STEP, event_id: id() };
  for (const s of [one, two, two, one]) await send(u, { ...s, resend: true }); assert.deepEqual((await rows(u)).map((r) => r.event_id), [one.event_id, two.event_id]);
});

test('Q03, P6-02 as reported: the second try is saved first and the first request arrives after it: one row', async () => {
  const u = await student(); const step = { ...STEP, event_id: id() }; await send(u, { ...step, resend: true }); await send(u, step); assert.equal(await count(u), 1);
});

test('Q05: the same step eight times at the same moment: eight usual answers, one row', async () => {
  for (let round = 0; round < 5; round += 1) {
    const u = await student(); const step = { ...STEP, event_id: id() }; const all = await Promise.all(Array.from({ length: 8 }, () => raw(u, step)));
    assert.deepEqual(all.map((r) => r.status), Array(8).fill(200), all.map((r) => r.text.slice(0, 100)).join('\n')); assert.equal(await count(u), 1);
  }
});

test('Q17: the same id with any other value is refused with 409, and the row stays as it is', async () => {
  const u = await student(); const step = { ...STEP, event_id: 'Abcdefgh-1' }; await send(u, step); const was = await rows(u);
  const others = [{ approach: 'story' }, { chapter_id: 'ch-join' }, { mission_id: 'tables-2' }, { outcome: 'abandoned' }, { duration_ms: 21457 }, { wrong_moves: 1 }, { hints: 0 }, { event_id: 'aBCDEFGH-1' }];
  for (const x of others.slice(0, -1)) { await fails('POST', '/personalise/topics/42/missions', { token: u.token, body: { ...step, ...x } }, 409); assert.deepEqual(await rows(u), was, JSON.stringify(x)); }
  await fails('POST', '/personalise/topics/43/missions', { token: u.token, body: step }, 409); assert.deepEqual(await rows(u), was, 'another topic');
  // Upper and lower case may be one id for the database. Then the step is refused, never silently taken for the other one.
  const r = await raw(u, { ...step, ...others.at(-1) }); assert.ok(r.status === 409 ? (await count(u)) === 1 : r.status === 200 && (await count(u)) === 2, `${r.status}`);
});

test('Q18: the same id from two students is a step of each', async () => {
  const [a, b] = [await student(), await student()]; const step = { ...STEP, event_id: id() }; await send(a, step); await send(b, { ...step, user_id: a.id }); await send(b, step);
  assert.deepEqual([await count(a), await count(b)], [1, 1]);
});

test('an id has 8 to 64 characters of A-Z a-z 0-9 . _ -, anything else is refused and nothing is saved', async () => {
  const u = await student();
  for (const x of ['', 'short12', 'x'.repeat(65), 'has space', 'a/b/c/d/e', 'ümlaut-12', '12345678\n', 12345678, true, {}, ['12345678'], null]) { await fails('POST', '/personalise/topics/42/missions', { token: u.token, body: { ...STEP, event_id: x } }, 400); assert.equal(await count(u), 0, JSON.stringify(x)); }
  for (const x of ['12345678', 'x'.repeat(64), '1798393335187.k3x9_A-z']) await send(u, { ...STEP, event_id: x }); assert.equal(await count(u), 3);
});

test('numbers above the limit, missing ones and long names are compared as they are stored', async () => {
  const u = await student(); const odd = { approach: 'discovery', chapter_id: 'c'.repeat(80), outcome: 'completed', duration_ms: 9e9, event_id: id() };
  await send(u, odd); await send(u, odd); assert.equal(await count(u), 1);
});

test('without an id every delivery is a row, as on the version before, whatever else it says', async () => {
  const u = await student(); for (const x of [{}, {}, { resend: true }, { resend: true }]) await send(u, { ...STEP, ...x });
  assert.deepEqual((await rows(u)).map((r) => r.event_id), [null, null, null, null]);
});

// Saving a finished lesson step, looked at between the server's own statements: a request that is held back before it writes, a
// transaction the database undoes, a deadlock. The services run inside this process, so every order is made, not hoped for.
import test, { after, before, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { openServices, person } from '../lib/in-process.mjs';

const TOPIC = 42; let s; let record;
before(async () => { s = await openServices('missions'); ({ recordMission: record } = await import('../../backend/src/services/personalise/personaliseService.js')); });
after(() => s?.drop());
beforeEach(() => mock.restoreAll());

const STEP = { approach: 'discovery', chapter_id: 'ch-tables', mission_id: 'tables-1', outcome: 'completed', duration_ms: 21456, wrong_moves: 0, hints: 1 };
const step = () => ({ ...STEP, event_id: crypto.randomUUID() });
const rows = async (u) => (await s.db.query('SELECT * FROM mission_events WHERE user_id = ? ORDER BY id', [u.id]))[0];
const isInsert = (q) => /INSERT INTO mission_events/.test(q);
/** What happens to each INSERT of a step, in the order they come: at(n, run) runs it, or does something else. On a connection of the pool or on the pool. */
function onInsert(at) {
  let n = 0; const wrap = (real) => async (q, a) => (isInsert(q) ? at(n += 1, () => real(q, a)) : real(q, a));
  mock.method(s.pool, 'execute', wrap(s.pool.execute.bind(s.pool)));
  const get = s.pool.getConnection.bind(s.pool);
  mock.method(s.pool, 'getConnection', async () => { const c = await get(); c.execute = wrap(c.execute); return c; }); // c is a new object every time
  return () => n;
}
const gate = () => { let open; const shut = new Promise((r) => { open = r; }); return { shut, open }; };

test('P6-02: the first request is held just before it writes, its second try is saved, then the first goes on: one row, both answered', async () => {
  const u = await person(s.db); const x = step(); const reached = gate(); const go = gate();
  onInsert(async (n, run) => { if (n === 1) { reached.open(); await go.shut; } return run(); });
  const first = record(u.id, TOPIC, x); await reached.shut; const second = await record(u.id, TOPIC, x); assert.equal((await rows(u)).length, 1, 'the second try is saved');
  go.open(); assert.deepEqual(await first, second); assert.equal((await rows(u)).length, 1);
});

test('the other way round: the second try is held, the first is saved: one row, both answered', async () => {
  const u = await person(s.db); const x = step(); const reached = gate(); const go = gate();
  onInsert(async (n, run) => { if (n === 2) { reached.open(); await go.shut; } return run(); });
  const first = await record(u.id, TOPIC, x); const second = record(u.id, TOPIC, x); await reached.shut; go.open(); assert.deepEqual(await second, first); assert.equal((await rows(u)).length, 1);
});

test('Q13: the transaction is undone after the row was written: the page is told so, nothing is left, and the next try saves it once', async () => {
  const u = await person(s.db); const x = step(); let broken = true;
  onInsert(async (n, run) => { const r = await run(); if (broken) throw Object.assign(new Error('lost'), { code: 'PROTOCOL_CONNECTION_LOST' }); return r; });
  await assert.rejects(record(u.id, TOPIC, x), { code: 'PROTOCOL_CONNECTION_LOST' }); assert.equal((await rows(u)).length, 0);
  broken = false; await record(u.id, TOPIC, x); await record(u.id, TOPIC, x); assert.equal((await rows(u)).length, 1);
});

test('Q14: a deadlock after the row was written: the server runs it again by itself, one row', async () => {
  const u = await person(s.db); const x = step();
  const times = onInsert(async (n, run) => { const r = await run(); if (n < 3) throw Object.assign(new Error('Deadlock found when trying to get lock'), { code: 'ER_LOCK_DEADLOCK', errno: 1213 }); return r; });
  await record(u.id, TOPIC, x); assert.equal(times(), 3); assert.equal((await rows(u)).length, 1);
});

test('only a second row of the same id counts as "there already": every other database error stays an error', async () => {
  const u = await person(s.db); const other = Object.assign(new Error("Duplicate entry '7' for key 'PRIMARY'"), { code: 'ER_DUP_ENTRY', errno: 1062, sqlMessage: "Duplicate entry '7' for key 'PRIMARY'" });
  onInsert(async () => { throw other; }); await assert.rejects(record(u.id, TOPIC, step()), other);
  mock.restoreAll(); await assert.rejects(record(2147483000, TOPIC, step()), (e) => /FOREIGN|REFERENCED/i.test(`${e.code} ${e.message}`), 'a student who is gone'); assert.equal((await rows(u)).length, 0);
});

test('a step is written with one plain INSERT in a transaction: no lock on the student\'s row, no IGNORE', async () => {
  const u = await person(s.db); const seen = []; const get = s.pool.getConnection.bind(s.pool);
  mock.method(s.pool, 'getConnection', async () => { const c = await get(); const real = c.execute; c.execute = (q, a) => { seen.push(q); return real(q, a); }; return c; });
  await record(u.id, TOPIC, step()); assert.ok(seen.some(isInsert), 'inside a transaction'); assert.deepEqual(seen.filter((q) => /FOR UPDATE|IGNORE/i.test(q)), []);
});

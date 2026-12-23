// The newest learning approach of a student is read oldest first and the last row is used: the same choice as
// newest first gave, and no error 8133 on TiDB's test server (docs/PHASE1_GITHUB_DATABASE_ERROR.md).
import test, { after, before, mock } from 'node:test';
import assert from 'node:assert/strict';
import { openServices, person } from '../lib/in-process.mjs';
import { connect } from '../lib/db.mjs';
import { dbTarget } from '../lib/env.mjs';

const TOPIC = 42;
const NAMES = ['worked_example', 'discovery', 'problem_first', 'story', 'recap_drill'];
let s; let db; let personalise; let videos;
before(async () => {
  s = await openServices('approach'); db = s.db;
  personalise = await import('../../backend/src/services/personalise/personaliseService.js');
  videos = await import('../../backend/src/services/videoService.js');
});
after(() => s?.drop());

const choose = (conn, u, approach, at, rule = 'student') => conn.query(
  "INSERT INTO approach_choices (user_id, topic_id, approach, source, rule, reason, profile, created_at) VALUES (?, ?, ?, 'student', ?, ?, ?, ?)",
  [u.id, TOPIC, approach, rule, `because ${approach}`, JSON.stringify({ knowledge: { band: 'weak', tier: null } }), at]);
/** The statements the three readers run on approach_choices, as they are. */
async function statements(u) {
  const seen = []; const real = { execute: s.pool.execute.bind(s.pool), query: s.pool.query.bind(s.pool) };
  for (const how of ['execute', 'query']) mock.method(s.pool, how, (sql, args) => { if (/FROM approach_choices/.test(sql) && /topic_id = \? ORDER BY/.test(sql)) seen.push({ sql, args }); return real[how](sql, args); });
  try { await personalise.startLesson(u.id, TOPIC, { kt: null }); await personalise.currentApproach(u.id, TOPIC); await videos.learnerFor(u.id, TOPIC); } finally { mock.restoreAll(); }
  return seen;
}

test('no choice yet: discovery, and the approach the rules would pick', async () => {
  const u = await person(db);
  assert.equal(await personalise.currentApproach(u.id, TOPIC), 'discovery');
  assert.equal((await videos.learnerFor(u.id, TOPIC)).approachStored, false);
  const { choice } = await personalise.startLesson(u.id, TOPIC, { kt: null }); // logs its pick
  assert.equal(await personalise.currentApproach(u.id, TOPIC), choice.approach);
});

test('the newest choice wins, whatever order the rows were saved in; at the same moment the later row wins', async () => {
  const at = (n) => new Date(Date.UTC(2026, 11, 1, 10, 0, 0, n));
  for (const times of [[0, 1, 2, 3], [3, 2, 1, 0], [2, 2, 2, 2], [1, 3, 3, 0], [3, 0, 3, 1], [0]]) {
    const u = await person(db);
    for (const [i, t] of times.entries()) await choose(db, u, NAMES[i], at(t));
    await choose(db, await person(db), 'recap_drill', at(999)); // somebody else's
    const want = NAMES[times.lastIndexOf(Math.max(...times))];
    assert.equal(await personalise.currentApproach(u.id, TOPIC), want, `times ${times}`);
    assert.equal((await videos.learnerFor(u.id, TOPIC)).approach, want, `times ${times}`);
    const { choice, available } = await personalise.startLesson(u.id, TOPIC, { kt: null });
    if (available.some((a) => a.approach === want)) assert.deepEqual([choice.approach, choice.source, choice.reason], [want, 'student', `because ${want}`], `times ${times}`);
  }
});

test('a choice saved by someone else during a read is not seen by it, and is no error', async () => {
  const u = await person(db);
  await choose(db, u, 'story', new Date(Date.now() - 60000));
  const reads = await statements(u);
  assert.equal(reads.length, 3);
  for (const { sql } of reads) assert.doesNotMatch(sql, /ORDER BY[^)]*DESC/);
  const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM approach_choices WHERE user_id = ?', [u.id]); // the lesson start may have logged one
  const reader = await connect({ target: dbTarget(), name: s.name });
  try {
    for (const [i, { sql, args }] of reads.entries()) {
      await reader.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
      await reader.query('SELECT id FROM users WHERE id = ?', [u.id]);
      await choose(db, u, NAMES[i], new Date(Date.now() + i));
      const [rows] = await reader.query(sql, args); // TiDB's test server gave error 8133 here, read newest first
      assert.equal(rows.length, n + i, 'the read saw a choice saved after it began');
      await reader.query('COMMIT');
      assert.equal((await reader.query(sql, args))[0].at(-1).approach, NAMES[i]);
    }
  } finally { await reader.end(); }
});

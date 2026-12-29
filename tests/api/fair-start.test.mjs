// Phase 1A (fair start): the onboarding evaluation counts serious attempts, never one-click fragments,
// and keeps fragments out of every saved result and every knowledge reader. Brief tests A1, A2, A3, A5, A6.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, fails, ok } from '../lib/client.mjs';
import { admin, answersFor, closeDb, db, fromJson, student } from '../lib/users.mjs';
import { classTest, openResults } from '../lib/live.mjs';

let a;
const get = (p, u) => ok('GET', p, { token: u.token });
const post = (p, u, body) => ok('POST', p, { token: u.token, body });
const startEval = (u) => post('/assessments/evaluation/start', u);
const submit = (u, at, answers) => post(`/assessments/${at.attempt_id}/submit`, u, { answers });
const kindOf = (q) => q.presentation?.task ?? q.presentation?.kind;
before(async () => { a = await admin(); });
after(closeDb);

/** Every trace a rejected evaluation must not leave. */
async function nothingChanged(u) {
  const r = await get('/rewards', u);
  assert.equal(r.total_xp, 0, 'XP'); assert.equal(r.current_streak, 0, 'streak');
  assert.ok(r.badges.every((b) => !b.earned), 'badge'); assert.ok(r.quests.every((q) => q.progress === 0), 'quest');
  const [[{ n }]] = await db().execute('SELECT COUNT(*) AS n FROM topic_mastery WHERE user_id = ?', [u.id]);
  assert.equal(n, 0, 'mastery / starting levels');
  assert.equal((await get('/assessments/evaluation/status', u)).required, true, 'the gate opened');
  await fails('GET', '/subjects/mine', { token: u.token }, 403);
  const kt = await get('/ml/kt/me/state', u).catch(() => null);
  if (kt) assert.ok(kt.topics.every((t) => t.level === 'unassessed'), 'knowledge tracing saw the attempt');
}

/** The row a fragment or an untouched item must leave: nothing but a zero. */
function isBlankRow(r) {
  return r.response === null && r.is_correct === null && Number(r.partial_score) === 0 && r.time_taken === null && r.answered_at === null && r.rubric === null;
}

test('A1: six real attempts and a fragment are 6/11 on the server and after a reload, for every task kind', async () => {
  const probe = await startEval(await student({ cleared: false }));
  const kinds = [...new Set(probe.questions.filter((q) => q.qtype === 'task').map(kindOf))].sort();
  assert.deepEqual(kinds, ['agent_run', 'normalise', 'search_order', 'sql_query'], 'the evaluation bank changed');
  for (const kind of [...kinds, 'having_slider']) {
    const u = await student({ cleared: false });
    const at = await startEval(u);
    assert.equal(at.total_questions, 11, 'the evaluation bank changed');
    const frag = at.questions.findIndex((q) => kindOf(q) === kind);
    const others = at.questions.map((_, i) => i).filter((i) => i !== frag).slice(0, 6);
    const res = await submit(u, at, await answersFor(at.questions, (i) => (i === frag ? 'fragment' : others.includes(i) ? i % 2 === 0 : null)));
    assert.equal(res.accepted, false, `${kind}: a fragment was counted`);
    assert.deepEqual([res.answered_count, res.needed_count, res.total_questions], [6, 7, 11], kind);
    const again = await get(`/assessments/${at.attempt_id}`, u);
    assert.deepEqual([again.accepted, again.answered_count, again.needed_count], [false, 6, 7], `${kind}: after a reload`);
    const [rows] = await db().execute('SELECT question_id, response, is_correct, partial_score, time_taken, answered_at, rubric FROM assessment_answers WHERE attempt_id = ? ORDER BY position', [at.attempt_id]);
    assert.equal(rows.length, 11, 'one row per served question');
    assert.ok(isBlankRow(rows[frag]), `${kind}: the fragment was saved: ${JSON.stringify(rows[frag])}`);
    const [[att]] = await db().execute('SELECT status, ended_reason FROM assessment_attempts WHERE id = ?', [at.attempt_id]);
    assert.deepEqual({ ...att }, { status: 'abandoned', ended_reason: 'not_accepted' });
    await nothingChanged(u);
  }
});

test('A2: seven serious but wrong answers are accepted at 7/11 and graded normally', async () => {
  const u = await student({ cleared: false });
  const at = await startEval(u);
  const tasks = at.questions.map((q, i) => (q.qtype === 'task' ? i : -1)).filter((i) => i >= 0).slice(0, 7);
  assert.equal(tasks.length, 7);
  const res = await submit(u, at, await answersFor(at.questions, (i) => (tasks.includes(i) ? false : null)));
  assert.notEqual(res.accepted, false, JSON.stringify(res).slice(0, 300));
  assert.equal(res.answered_count, 7); assert.equal(res.correct_count, 0); assert.equal(res.overall_pct, 0);
  assert.equal(res.xp_awarded, 50, 'an accepted evaluation pays its first-evaluation XP');
  assert.equal((await get('/assessments/evaluation/status', u)).required, false);
  await get('/subjects/mine', u);
  const answered = res.topics.filter((t) => !t.skipped);
  assert.ok(answered.length >= 1 && answered.every((t) => t.start.knowledge === (t.answered === 1 ? 35 : 30)), JSON.stringify(answered.map((t) => t.start)));
});

test('A3: one right SQL query and a SQL fragment start SQL at 70; a topic with nothing stays Not assessed; reload and profile agree', async () => {
  const u = await student({ cleared: false });
  const at = await startEval(u);
  const sql = at.questions.map((q, i) => (kindOf(q) === 'sql_query' ? i : -1)).filter((i) => i >= 0);
  assert.equal(sql.length, 2);
  const tasks = at.questions.map((q, i) => (q.qtype === 'task' && !sql.includes(i) ? i : -1)).filter((i) => i >= 0);
  assert.equal(tasks.length, 6);
  const plan = (i) => (i === sql[0] ? true : i === sql[1] ? 'fragment' : tasks.includes(i) ? false : null);
  const res = await submit(u, at, await answersFor(at.questions, plan));
  assert.notEqual(res.accepted, false, JSON.stringify(res).slice(0, 300));
  assert.equal(res.answered_count, 7);
  const topic = (r) => Object.fromEntries(r.topics.map((t) => [t.topic_id, t]));
  const SQL = at.questions[sql[0]].topic_id;
  const untouched = [...new Set(at.questions.filter((q) => q.qtype !== 'task').map((q) => q.topic_id))];
  assert.deepEqual([topic(res)[SQL].answered, topic(res)[SQL].start.knowledge, topic(res)[SQL].start.level], [1, 70, 'developing']);
  for (const t of untouched) assert.equal(topic(res)[t].skipped, true, `topic ${t} was assessed from nothing`);
  const stored = topic(await get(`/assessments/${at.attempt_id}`, u));
  assert.deepEqual([stored[SQL].answered, stored[SQL].start.knowledge], [1, 70], 'after a reload');
  for (const t of untouched) assert.equal(stored[t].skipped, true);
  const kt = Object.fromEntries((await get('/ml/kt/me/state', u)).topics.map((t) => [t.topic_id, t]));
  assert.equal(Math.round(kt[SQL].knowledge), 70); assert.equal(kt[SQL].level, 'developing');
  for (const t of untouched) assert.equal(kt[t].level, 'unassessed', `topic ${t}`);
  const p = await get(`/personalise/topics/${SQL}/profile`, u);
  assert.equal(p.profile.knowledge.band, 'developing');
  const m = (await get('/assessments/mastery', u)).subjects.flatMap((s) => s.topics).find((t) => t.topic_id === SQL);
  assert.deepEqual([m.starting_knowledge, m.starting_level], [70, 'developing']);
  const [[{ n }]] = await db().execute('SELECT COUNT(*) AS n FROM assessment_answers WHERE attempt_id = ? AND topic_id = ? AND response IS NOT NULL', [at.attempt_id, SQL]);
  assert.equal(n, 1, 'the SQL fragment reached the knowledge readers');
});

test('A3b: a right query with its table in brackets is the seventh attempt: accepted, full marks, kept after a reload; a fragment there stays at six', async () => {
  const SQL_TEXT = 'SELECT usn, name FROM (students) WHERE cgpa >= 8.0';
  for (const seventh of [SQL_TEXT, 'SELECT']) {
    const u = await student({ cleared: false });
    const at = await startEval(u);
    const e1 = at.questions.findIndex((q) => kindOf(q) === 'sql_query' && /at least 8\.0/.test(q.question_text ?? q.prompt ?? JSON.stringify(q)));
    assert.ok(e1 >= 0, 'sql-e1 is not in the evaluation');
    const others = at.questions.map((q, i) => i).filter((i) => kindOf(at.questions[i]) !== 'sql_query').slice(0, 6);
    const answers = await answersFor(at.questions, (i) => (others.includes(i) ? false : null));
    assert.equal(answers.length, 6);
    answers.push({ question_id: at.questions[e1].question_id, response: { task: 'sql_query', sql: seventh }, time_taken: 30 });
    const res = await submit(u, at, answers);
    const [[row]] = await db().execute('SELECT response, is_correct, partial_score, time_taken, answered_at, rubric FROM assessment_answers WHERE attempt_id = ? AND question_id = ?', [at.attempt_id, at.questions[e1].question_id]);
    const again = await get(`/assessments/${at.attempt_id}`, u);
    if (seventh === SQL_TEXT) {
      assert.notEqual(res.accepted, false, 'a valid seventh answer was refused');
      assert.deepEqual([res.answered_count, res.correct_count, again.correct_count], [7, 1, 1]);
      assert.deepEqual([row.is_correct, Number(row.partial_score)], [1, 1], 'full SQL credit');
      assert.equal(fromJson(row.response).sql, SQL_TEXT);
      assert.ok(JSON.stringify(again).includes(SQL_TEXT), 'the stored answer after a reload');
      const SQL = at.questions[e1].topic_id;
      for (const r of [res, again]) {
        const t = r.topics.find((x) => x.topic_id === SQL);
        assert.deepEqual([t.answered, t.start.knowledge], [1, 70], 'one right SQL item starts at 70');
      }
      const [[{ n }]] = await db().execute('SELECT COUNT(*) AS n FROM assessment_answers WHERE attempt_id = ? AND response IS NOT NULL', [at.attempt_id]);
      assert.equal(n, 7, 'persisted answers');
      assert.equal((await get('/assessments/evaluation/status', u)).required, false);
      await get('/subjects/mine', u);
    } else {
      assert.deepEqual([res.accepted, res.answered_count, again.answered_count], [false, 6, 6]);
      assert.ok(isBlankRow(row), JSON.stringify(row));
      await nothingChanged(u);
    }
  }
});

test('A5: double submit pays once; a late hand-in still counts; a rejected attempt can be retaken and pays once', async () => {
  const u = await student({ cleared: false });
  const at = await startEval(u);
  const resumed = await startEval(u);
  assert.equal(resumed.attempt_id, at.attempt_id);
  const short = await answersFor(at.questions, (i) => (i < 6 ? false : i === 6 ? 'fragment' : null));
  const rs = await Promise.all([1, 2].map(() => api('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: short } })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409]);
  assert.equal(rs.find((r) => r.status === 200).json.data.accepted, false);
  await nothingChanged(u);
  // retake, handed in after the timer and the grace period (the runner's own expiry submit)
  const second = await startEval(u);
  assert.notEqual(second.attempt_id, at.attempt_id);
  await db().execute('UPDATE assessment_attempts SET started_at = ? WHERE id = ?', [new Date(Date.now() - (second.time_limit_seconds + 300) * 1000), second.attempt_id]);
  const full = await answersFor(second.questions, (i) => (i < 7 ? false : i === 7 ? 'fragment' : null));
  const both = await Promise.all([1, 2].map(() => api('POST', `/assessments/${second.attempt_id}/submit`, { token: u.token, body: { answers: full } })));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  const res = both.find((r) => r.status === 200).json.data;
  assert.notEqual(res.accepted, false); assert.equal(res.answered_count, 7); assert.equal(res.late, true);
  assert.equal((await get('/rewards', u)).total_xp, 50, 'XP paid more than once');
});

test('A6: topic tests keep the one-action rule and their partial marks', async () => {
  const u = await student();
  for (const id of [42, 45, 46]) {
    const at = await post(`/assessments/topic/${id}/start`, u);
    const res = await submit(u, at, await answersFor(at.questions, (i) => (i === 0 ? 'fragment' : null)));
    const [rows] = await db().execute('SELECT response, is_correct, time_taken FROM assessment_answers WHERE attempt_id = ? ORDER BY position', [at.attempt_id]);
    assert.notEqual(rows[0].response, null, `topic ${id}: a topic-test fragment is still an answer`);
    assert.equal(rows[0].is_correct, 0); assert.equal(rows[0].time_taken, 30);
    assert.ok(res.overall_pct >= 0);
  }
  // A partly right agent run still earns its partial marks in a topic test.
  const at = await post('/assessments/topic/45/start', u);
  const [[q]] = await db().execute('SELECT correct FROM assessment_questions WHERE id = ?', [at.questions[0].question_id]);
  const key = fromJson(q.correct);
  const res = await submit(u, at, [{ question_id: at.questions[0].question_id, response: { task: 'agent_run', actions: [key.actions[0]] }, time_taken: 5 }]);
  assert.ok(res.overall_pct > 0, 'partial marks for one right step');
});

test('A6: class tests keep the one-action rule and stay out of knowledge tracing', async () => {
  const u = await student();
  const ct = await classTest(a);
  const seen = async () => { const k = await get('/ml/kt/me/state', u); return { answers: k.answers, levels: k.topics.map((t) => [t.topic_id, t.level, t.knowledge]) }; };
  const before_ = await seen();
  const at = await post(`/class-tests/${ct.id}/join`, u);
  const res = await submit(u, at, await answersFor(at.questions, (i) => (i === 0 ? 'fragment' : i === 1 ? true : null)));
  assert.equal(res.answered_count, 2, 'a class-test fragment is still an answer');
  assert.equal((await get(`/admin/class-tests/${ct.id}/results`, a)).rows.find((r) => r.attempt_id === at.attempt_id).correct, 1);
  assert.equal((await openResults(ct, u, at.attempt_id)).correct_count, 1, 'the student is told the same once the results are open');
  assert.deepEqual(await seen(), before_, 'a class test changed the knowledge estimate');
});

test('A6: an evaluation accepted under the old rule keeps its result, its starting level and its access', async () => {
  const u = await student({ cleared: false });
  const at = await startEval(u);
  const sql = at.questions.map((q, i) => (kindOf(q) === 'sql_query' ? i : -1)).filter((i) => i >= 0);
  await submit(u, at, await answersFor(at.questions, (i) => i !== sql[1]));
  // The row as the old rule saved it: a one-click fragment graded as a wrong answer.
  const [r] = await db().execute('UPDATE assessment_answers SET response = ? WHERE attempt_id = ? AND question_id = ?',
    [JSON.stringify({ task: 'sql_query', sql: 'SELECT 1' }), at.attempt_id, at.questions[sql[1]].question_id]);
  assert.equal(r.affectedRows, 1);
  const SQL = at.questions[sql[0]].topic_id;
  const old = await get(`/assessments/${at.attempt_id}`, u);
  const t = old.topics.find((x) => x.topic_id === SQL);
  assert.notEqual(old.accepted, false);
  assert.deepEqual([t.answered, t.start.knowledge], [2, 55], 'a past evaluation was rescored');
  assert.equal(Math.round((await get('/ml/kt/me/state', u)).topics.find((x) => x.topic_id === SQL).knowledge), 55);
  assert.equal((await get('/assessments/evaluation/status', u)).required, false);
});

// Class tests: scheduling, the window, joining, results, and that they change nothing else.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, fails, ok, shape } from '../lib/client.mjs';
import { admin, answersFor, closeDb, db, student } from '../lib/users.mjs';
import { ask, classTest, closeSockets, connect, until } from '../lib/live.mjs';

let a; let s;
const get = (p, u) => ok('GET', p, { token: u.token });
const post = (p, u, body) => ok('POST', p, { token: u.token, body });
const join = (u, ct) => post(`/class-tests/${ct.id}/join`, u);
const setClock = (ct, startedMinutesAgo) => db().execute('UPDATE class_tests SET starts_at = ? WHERE id = ?', [new Date(Date.now() - startedMinutesAgo * 60000), ct.id]);
before(async () => { a = await admin(); s = await student(); });
after(async () => { closeSockets(); await closeDb(); });

test('a start time given in IST is stored and returned as the same moment', async () => {
  const day = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  const ct = await classTest(a, { starts_at: `${day}T10:00:00+05:30` });
  assert.equal(new Date(ct.starts_at).toISOString(), `${day}T04:30:00.000Z`);
  const [[row]] = await db().execute('SELECT UNIX_TIMESTAMP(starts_at) AS t FROM class_tests WHERE id = ?', [ct.id]);
  assert.equal(Number(row.t) * 1000, Date.parse(`${day}T04:30:00Z`), 'the database keeps another moment');
  const mine = (await get('/class-tests/mine', s)).tests.find((t) => t.id === ct.id);
  assert.equal(new Date(mine.starts_at).toISOString(), `${day}T04:30:00.000Z`); assert.equal(mine.state, 'scheduled');
  await ok('DELETE', `/admin/class-tests/${ct.id}`, { token: a.token });
});

test('the form: what can be picked, and every field checked', async () => {
  const o = await get('/admin/class-tests/options', a);
  assert.deepEqual(o.subjects.map((x) => x.id), [410, 411]);
  assert.deepEqual(o.subjects[0].topics.map((t) => t.id), [42, 43]);
  assert.ok(o.audiences.some((x) => x.branch === 'ISE' && x.semester === 4 && x.students >= 1));
  const good = { title: 'Check', subject_id: 410, topic_ids: [42], task_count: 2, duration_minutes: 10, starts_at: new Date(Date.now() + 36e5).toISOString(), branch: 'ISE', semester: 4 };
  const bad = [{ title: 'ab' }, { title: { a: 1 } }, { title: 'x'.repeat(161) }, { subject_id: 999 }, { subject_id: 'x' }, { topic_ids: [] }, { topic_ids: [40] }, { topic_ids: [45] }, { topic_ids: 'x' }, { task_count: 0 }, { task_count: 99 }, { task_count: 'x' },
    { duration_minutes: 1 }, { duration_minutes: 181 }, { duration_minutes: 'x' }, { starts_at: 'soon' }, { starts_at: undefined }, { starts_at: '2020-01-01T00:00:00Z' }, { semester: 9 }, { semester: 2.5 }, { branch: ' ' }, { branch: 'XXX' }, { max_warnings: 6 }, { max_warnings: -1 }];
  for (const over of bad) await fails('POST', '/admin/class-tests', { token: a.token, body: { ...good, ...over } }, 400);
  assert.match((await classTest(a, { ...good, task_count: 2, duration_minutes: 2 })).warning, /minutes per task/);
});

test('edit and cancel before the start; the audience is told', async () => {
  const x = await student({ branch: 'CV', semester: 3 });
  const soon = new Date(Date.now() + 36e5).toISOString();
  const ct = await classTest(a, { branch: 'CV', semester: 3, starts_at: soon });
  const put = (body, status) => (status ? fails : ok)('PUT', `/admin/class-tests/${ct.id}`, { token: a.token, body }, ...(status ? [status] : []));
  const e = await put({ title: 'Week 6 check', subject_id: 410, topic_ids: [42], task_count: 2, duration_minutes: 20, starts_at: soon, branch: 'CV', semester: 3, max_warnings: 0 });
  assert.equal(e.title, 'Week 6 check'); assert.equal(e.max_warnings, 0); assert.equal(e.duration_minutes, 20);
  await put({ title: '' }, 400);
  assert.ok((await get('/notifications', x)).items.some((n) => n.type === 'class_test_scheduled'));
  await fails('GET', `/class-tests/${ct.id}`, { token: s.token }, 404); // another class
  await fails('POST', `/class-tests/${ct.id}/join`, { token: x.token }, 409); // not started
  assert.equal((await post(`/admin/class-tests/${ct.id}/cancel`, a)).state, 'cancelled');
  assert.ok((await get('/notifications', x)).items.some((n) => n.type === 'class_test_cancelled'));
  await fails('POST', `/class-tests/${ct.id}/join`, { token: x.token }, 409, /cancelled/);
  await put({ title: 'Too late' }, 409);
  for (const [m, p] of [['GET', ''], ['PUT', ''], ['DELETE', ''], ['POST', '/cancel'], ['GET', '/results'], ['GET', '/results.csv']]) await fails(m, `/admin/class-tests/999999${p}`, { token: a.token, body: m === 'PUT' ? {} : undefined }, 404);
});

test('it opens by itself at its time, and the class hears it live', async () => {
  const x = await student();
  const ct = await classTest(a, { starts_at: new Date(Date.now() + 2500).toISOString() });
  await fails('POST', `/class-tests/${ct.id}/join`, { token: x.token }, 409, /not started/);
  const sock = await connect(x.token);
  const note = await until(sock, 'notification:new', (n) => JSON.stringify(n).includes('class_test_starting') && JSON.stringify(n).includes(`/class-tests/${ct.id}`), { ms: 20000 }); // this one, not another test of the class
  assert.ok(note);
  assert.ok((await join(x, ct)).attempt_id);
});

test('a student’s whole class test: join, resume, late joiner’s time, submit, results only after the window', async () => {
  const [x, late, absent, gated] = [await student(), await student(), await student(), await student({ cleared: false })];
  const ct = await classTest(a);
  const before_ = { kt: (await get('/ml/kt/me/state', x)).answers, xp: (await get('/rewards', x)).total_xp };
  const at = await join(x, ct);
  assert.equal(at.total_questions, 4); assert.ok(at.time_limit_seconds > 560 && at.time_limit_seconds <= 600);
  assert.ok(!/"correct"|"explanation"|"trace"/.test(JSON.stringify(at)));
  const again = await join(x, ct);
  assert.equal(again.attempt_id, at.attempt_id); assert.deepEqual(again.questions.map((q) => q.question_id), at.questions.map((q) => q.question_id));
  await fails('POST', `/class-tests/${ct.id}/join`, { token: gated.token }, 403);
  await setClock(ct, 8);
  const l = await join(late, ct);
  assert.ok(l.time_limit_seconds <= 125 && l.time_limit_seconds > 90, `the late joiner got ${l.time_limit_seconds} s`);
  const r = await post(`/assessments/${at.attempt_id}/submit`, x, { answers: await answersFor(at.questions, (i) => i !== 0) });
  const score = (await get(`/admin/class-tests/${ct.id}/results`, a)).rows.find((q) => q.student.id === x.id); // the student's reply has none yet (class-test-score.test.mjs)
  assert.equal(score.correct, 3); assert.ok(!r.xp_awarded);
  await fails('POST', `/class-tests/${ct.id}/join`, { token: x.token }, 409); // one attempt
  const wait = await get(`/class-tests/${ct.id}/result`, x);
  assert.equal(wait.ready, false); assert.ok(wait.ready_at); assert.ok(!('overall_pct' in wait) && !('topics' in wait), 'the score leaks before the test is over');
  await post(`/assessments/${l.attempt_id}/submit`, late, { answers: [] });
  await setClock(ct, 11);
  await fails('POST', `/class-tests/${ct.id}/join`, { token: absent.token }, 409, /finished/);
  const res = await get(`/class-tests/${ct.id}/result`, x);
  assert.equal(res.ready, true); assert.equal(res.overall_pct, score.score_pct);
  const mine = await get(`/assessments/${at.attempt_id}`, x); assert.deepEqual([mine.correct_count, mine.overall_pct], [3, score.score_pct], 'the attempt as the student reads it now');
  const table = await get(`/admin/class-tests/${ct.id}/results`, a);
  const row = (u) => table.rows.find((q) => q.student.id === u.id);
  assert.equal(Number(row(x).score_pct), score.score_pct); assert.equal(row(absent).status, 'not_joined'); assert.equal(Number(row(late).score_pct), 0);
  const trace = await get(`/admin/class-tests/${ct.id}/attempts/${at.attempt_id}/trace`, a);
  assert.ok(JSON.stringify(trace).length > 200);
  await fails('GET', `/admin/class-tests/${ct.id}/attempts/999999/trace`, { token: a.token }, 404);
  const csv = await api('GET', `/admin/class-tests/${ct.id}/results.csv`, { token: a.token });
  assert.equal(csv.status, 200); assert.match(csv.headers.get('content-type'), /text\/csv/); assert.ok(csv.text.includes(x.email));
  // it changed nothing else
  assert.equal((await get('/ml/kt/me/state', x)).answers, before_.kt); assert.equal((await get('/rewards', x)).total_xp, before_.xp);
  const [[{ n }]] = await db().execute('SELECT COUNT(*) AS n FROM topic_mastery WHERE user_id = ?', [x.id]); assert.equal(n, 0);
  assert.equal((await get('/assessments/mastery', x)).attempts.length, 0);
  await fails('POST', `/admin/class-tests/${ct.id}/cancel`, { token: a.token }, 409);
  await fails('DELETE', `/admin/class-tests/${ct.id}`, { token: a.token }, 409);
});

test('a name that starts like a formula cannot run in the teacher’s spreadsheet', async () => {
  const x = await student({ first_name: '=HYPERLINK("http://evil.example")' });
  const ct = await classTest(a);
  await join(x, ct);
  const csv = (await api('GET', `/admin/class-tests/${ct.id}/results.csv`, { token: a.token })).text;
  assert.doesNotMatch(csv, /(^|[\r\n,])"?=HYPERLINK/);
});

test('joining twice at the same moment (two tabs) gives one attempt to both', async () => {
  const x = await student();
  const ct = await classTest(a);
  const rs = await Promise.all([1, 2, 3].map(() => api('POST', `/class-tests/${ct.id}/join`, { token: x.token })));
  assert.deepEqual(rs.map((r) => r.status < 300), [true, true, true], rs.map((r) => r.text.slice(0, 120)).join('\n'));
  assert.equal(new Set(rs.map((r) => r.json.data.attempt_id)).size, 1);
});

test('students get different orders from the same bank, the same student always the same', async () => {
  const ct = await classTest(a, { task_count: 6 });
  const us = await Promise.all([1, 2, 3, 4].map(() => student()));
  const sets = await Promise.all(us.map(async (u) => (await join(u, ct)).questions.map((q) => q.question_id)));
  assert.ok(new Set(sets.map(String)).size > 1);
  const ts = new Set((await get('/admin/class-tests', a)).tests.map((t) => t.id)); assert.ok(ts.has(ct.id));
  shape((await get('/admin/class-tests', a)).tests[0], { id: 'number', title: 'string', state: 'string' });
  assert.equal((await get(`/admin/class-tests/${ct.id}`, a)).id, ct.id);
});

test('time runs out with the page closed: the server hands in the answers it saw', async () => {
  const x = await student();
  const ct = await classTest(a);
  const at = await join(x, ct);
  const sock = await connect(x.token);
  await ask(sock, 'test:join', { attemptId: at.attempt_id });
  const [one] = await answersFor(at.questions.slice(0, 1));
  await ask(sock, 'test:answer', { attemptId: at.attempt_id, questionId: one.question_id, index: 0, response: one.response });
  sock.close();
  await setClock(ct, 11); // over, and past the 30 s the page gets to submit itself
  await db().execute('UPDATE assessment_attempts SET started_at = started_at - INTERVAL 11 MINUTE WHERE id = ?', [at.attempt_id]);
  for (let i = 0; i < 100; i++) {
    const [[r]] = await db().execute('SELECT status, ended_reason, correct_count FROM assessment_attempts WHERE id = ?', [at.attempt_id]);
    if (r.status !== 'in_progress' && r.ended_reason) {
      assert.deepEqual({ ...r }, { status: 'completed', ended_reason: 'time_up', correct_count: 1 });
      // Decision 1.3: the tasks never answered score 0 and are not evidence (is_correct NULL).
      const [rows] = await db().execute('SELECT is_correct, partial_score, response IS NULL AS blank FROM assessment_answers WHERE attempt_id = ? ORDER BY position', [at.attempt_id]);
      assert.ok(rows.length > 1);
      for (const b of rows.filter((q) => q.blank)) { assert.equal(b.is_correct, null); assert.equal(Number(b.partial_score), 0); }
      return;
    }
    await new Promise((q) => setTimeout(q, 250));
  }
  assert.fail('the test never ended');
});

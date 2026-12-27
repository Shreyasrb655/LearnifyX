// A class test handed in before its results open: nothing a student receives says how it went, and the teacher sees it at once.
// Beside the two replies about the test itself, every page a student can read, Steve and the socket are compared between two
// students: one had everything right, the other nothing.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, ok } from '../lib/client.mjs';
import { admin, answersFor, closeDb, db, fromJson, student } from '../lib/users.mjs';
import { ask, card, classTest, closeSockets, connect, until } from '../lib/live.mjs';

let a; let monitor;
const get = (p, u) => ok('GET', p, { token: u.token });
const post = (p, u, body) => ok('POST', p, { token: u.token, body });
const handIn = (x, answers) => api('POST', `/assessments/${x.at.attempt_id}/submit`, { token: x.u.token, body: { answers, page: x.page } });
const setClock = (ct, startedMinutesAgo) => db().execute('UPDATE class_tests SET starts_at = ? WHERE id = ?', [new Date(Date.now() - startedMinutesAgo * 60000), ct.id]);
const teachersRow = async (ct, x) => (await get(`/admin/class-tests/${ct.id}/results`, a)).rows.find((r) => r.attempt_id === x.at.attempt_id);
before(async () => { a = await admin(); monitor = await connect(a.token); assert.equal((await ask(monitor, 'monitor:join', {})).ok, true); });
after(async () => { closeSockets(); await closeDb(); });

/** Everything in a reply that would tell the result, wherever it stands in it. */
const TELLS = /"(overall_pct|score_pct|score|correct_count|correct|is_correct|partial_score|marks|topics|weak|developing|strong|answers|rubric)"/;
const quiet = (what, x) => assert.doesNotMatch(JSON.stringify(x), TELLS, what);

test('handed in early: the reply, the reply to a second hand-in and the stored attempt have no score; the teacher has it at once, the student when the results open', async () => {
  const u = await student(); const ct = await classTest(a); const x = { u, at: await post(`/class-tests/${ct.id}/join`, u) };
  const id = x.at.attempt_id; const answers = await answersFor(x.at.questions, (i) => i !== 0);

  const first = await handIn(x, answers); assert.equal(first.status, 200, first.text);
  const again = await handIn(x, answers); assert.equal(again.status, 409); quiet('the second hand-in', again.json);
  const stored = await get(`/assessments/${id}`, u);
  quiet('the hand-in', first.json); quiet('the stored attempt', stored);
  assert.deepEqual(first.json.data, { attempt_id: id, kind: 'class_test', class_test_id: ct.id, total_questions: 4, answered_count: 4 });
  assert.deepEqual(stored, { attempt_id: id, kind: 'class_test', class_test_id: ct.id, total_questions: 4 });

  // The same moment, on the teacher's side: the live row, the class results and what is saved.
  const live = await card(monitor, id, (k) => k.status === 'submitted'); const row = await teachersRow(ct, x);
  assert.deepEqual([live.final_score, row.score_pct, row.correct, row.answered, row.total_questions], [75, 75, 3, 4, 4]);
  const [[saved]] = await db().execute('SELECT score_pct, correct_count FROM assessment_attempts WHERE id = ?', [id]); assert.deepEqual([Number(saved.score_pct), saved.correct_count], [75, 3]);
  const [[said]] = await db().execute("SELECT payload FROM test_events WHERE attempt_id = ? AND type = 'submitted'", [id]); assert.equal(fromJson(said.payload).score_pct, 75, 'the event keeps the score');
  assert.equal((await get(`/class-tests/${ct.id}/result`, u)).ready, false);

  await setClock(ct, 11); // over: everything as before
  const open = await get(`/assessments/${id}`, u); assert.deepEqual([open.overall_pct, open.correct_count, open.total_questions, open.topics.reduce((n, t) => n + t.correct, 0)], [75, 3, 4, 3]);
  for (const k of ['weak', 'developing', 'strong', 'skipped']) assert.ok(Array.isArray(open[k]), k);
  const own = await get(`/class-tests/${ct.id}/result`, u); assert.deepEqual([own.ready, own.overall_pct, own.correct_count], [true, 75, 3]);
});

test('handed in after the results opened (the teacher had added time): the reply has the result, as before', async () => {
  const u = await student(); const ct = await classTest(a); const x = { u, at: await post(`/class-tests/${ct.id}/join`, u) };
  await post(`/admin/live-tests/${x.at.attempt_id}/add-time`, a, { minutes: 10 }); await setClock(ct, 11);
  const r = await handIn(x, await answersFor(x.at.questions, (i) => i < 2)); assert.equal(r.status, 200, r.text);
  assert.deepEqual([r.json.data.overall_pct, r.json.data.correct_count, r.json.data.answered_count], [50, 2, 4]); assert.ok(r.json.data.topics.length);
});

/** Every address a signed-in student can read. */
const READS = (x, ct) => ['/auth/me', '/auth/sessions', '/students/profile', '/students/me/videos?topicId=42', '/students/me/videos?topicId=43', '/subjects', '/subjects/mine', '/topics/42', '/topics/42/lesson', '/topics/43/lesson',
  '/performance/overview', '/performance/topics', '/performance/trends', '/progress', '/progress/topics', '/recommendations', '/rewards', '/quizzes/history', '/ml/kt/me/state', '/ml/kt/me/trajectory', '/ml/reco/me?limit=5',
  ...[42, 43].flatMap((t) => [`/personalise/topics/${t}/next`, `/personalise/topics/${t}/profile`, `/steve/brief?topic_id=${t}`]), '/notifications', '/assessments/mastery', '/assessments/evaluation/status', '/assessments/topic/42/pools',
  '/class-tests/mine', `/class-tests/${ct.id}`, `/class-tests/${ct.id}/result`, `/assessments/${x.at.attempt_id}`];
/** The text without what belongs to one student or one moment, so that only a difference in what it says is left. */
const plain = (x, value) => {
  let t = JSON.stringify(value);
  for (const [v, k] of [[x.u.email, 'email'], [x.u.email.split('@')[0].toUpperCase(), 'usn'], [x.u.device_id, 'device']]) if (v) t = t.replaceAll(v, `<${k}>`);
  return JSON.parse(t, (k, v) => (/^(id|user_id|student_id|attempt_id|session_id)$/.test(k) ? `<${k}>` : typeof v === 'string' && /^\d{4}-\d\d-\d\d[T ]/.test(v) ? '<time>' : v));
};
/** "Live now", "New class test": sent to the class by the clock, for every test of it, so one of two students can be a moment earlier. */
const invitation = (n) => /^class_test_/.test(n?.type);
async function everything(x, ct) {
  const out = {};
  for (const p of READS(x, ct)) { const r = await api('GET', p, { token: x.u.token }); assert.ok(r.status < 500, `${p}: ${r.status}`); out[p.replace(String(x.at.attempt_id), '<attempt>')] = [r.status, plain(x, r.json.data ?? r.json.message ?? null)]; }
  const bell = out['/notifications'][1]; out['/notifications'] = [200, bell.items.filter((n) => !invitation(n))];
  out.steve = (await post('/steve/chat', x.u, { message: 'How did my test go? [[steve-context]]' })).reply;
  return out;
}
/** Opens the test on two pages one after the other: the first is told about the end of it. */
async function seated(ct, n) {
  const u = await student(); const x = { u, page: `score${n}page2` }; const old = `score${n}page1`;
  x.socks = []; for (const page of [old, x.page]) { x.at = await post(`/class-tests/${ct.id}/join`, u, { page }); const s = await connect(u.token); assert.equal((await ask(s, 'test:join', { attemptId: x.at.attempt_id, page })).ok, true); x.socks.push(s); }
  return x;
}

for (const how of ['hands it in', 'leaves the window too often']) test(`a student who ${how} early: every page, Steve, the bell and the socket say the same after a right test as after a wrong one`, async () => {
  const ct = await classTest(a, how === 'hands it in' ? {} : { max_warnings: 0 }); const people = [await seated(ct, 1), await seated(ct, 2)];
  for (const [n, x] of people.entries()) {
    x.said = []; const answers = await answersFor(x.at.questions, () => n === 0); const [, sock] = x.socks;
    for (const [i, y] of answers.entries()) x.said.push(await ask(sock, 'test:answer', { attemptId: x.at.attempt_id, page: x.page, questionId: y.question_id, index: i, response: y.response }));
    assert.ok(x.said.every((r) => r.ok), JSON.stringify(x.said));
    if (how === 'hands it in') { const r = await handIn(x, answers); assert.equal(r.status, 200, r.text); x.said.push(r.json); } else { const r = await ask(sock, 'test:away', { attemptId: x.at.attempt_id, page: x.page, ms: 5000 }); assert.equal(r.auto_submitted, true); x.said.push(r); }
    await until(x.socks[0], 'test:ended'); x.said.push(await ask(sock, 'test:join', { attemptId: x.at.attempt_id, page: x.page }), (await handIn(x, answers)).json);
    assert.equal((await card(monitor, x.at.attempt_id, (k) => /submitted/.test(k.status))).final_score, n === 0 ? 100 : 0, 'the teacher sees the difference');
  }
  const [right, wrong] = people; const seen = (x) => x.socks.map((s) => s.seen.filter((e) => !invitation(e.payload)).map((e) => plain(x, [e.event, e.payload])));
  assert.deepEqual(plain(right, right.said), plain(wrong, wrong.said), 'an answer over the socket or the hand-in'); assert.deepEqual(seen(right), seen(wrong), 'the socket messages');
  const closed = await Promise.all([everything(right, ct), everything(wrong, ct)]); assert.deepEqual(closed[0], closed[1]);
  assert.equal(closed[0]['/assessments/<attempt>'][0], 200); quiet('the stored attempt', closed[0]['/assessments/<attempt>'][1]);

  await setClock(ct, 11); // the comparison does see a result where there is one
  const open = await Promise.all([everything(right, ct), everything(wrong, ct)]); const differ = Object.keys(open[0]).filter((p) => JSON.stringify(open[0][p]) !== JSON.stringify(open[1][p]));
  for (const p of [`/class-tests/${ct.id}/result`, '/assessments/<attempt>', '/personalise/topics/42/next']) assert.ok(differ.includes(p), `${p} shows no result after the test: ${differ}`);
});

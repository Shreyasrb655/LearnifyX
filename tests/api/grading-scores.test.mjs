// The scoring fix, end to end: a wrong search, robot or ordering answer with extra steps never gets full
// marks, and every place that makes or shows a score says the same for the same answer: the hand-in, the
// result after a reload, the saved rows, mastery, the starting level (dashboard, teacher, lesson, Steve),
// the live monitor, the class test results, its CSV and the step-by-step view.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { ok } from '../lib/client.mjs';
import { admin, answersFor, closeDb, db, fromJson, rightAnswer, student } from '../lib/users.mjs';
import { ask, classTest, closeSockets, connect } from '../lib/live.mjs';
import { dbTarget } from '../lib/env.mjs';
import { runScript } from '../fixtures/seed.mjs';

let a;
const get = (p, u) => ok('GET', p, { token: u.token });
const post = (p, u, body = {}) => ok('POST', p, { token: u.token, body });
before(async () => { a = await admin(); });
after(async () => { closeSockets(); await closeDb(); });

const round2 = (n) => Math.round(n * 100) / 100;
/** The right answer with `n` more entries at its end. */
async function withExtras(id, n = 1) {
  const r = await rightAnswer(id);
  if (Array.isArray(r)) return [...r, ...Array(n).fill(r[0])];
  if (r.task === 'search_order') return { ...r, path: [...r.path, ...Array(n).fill('A')] };
  return { ...r, actions: [...r.actions, ...Array(n).fill('Forward')] };
}
const saved = async (attemptId) => (await db().execute('SELECT question_id, topic_id, position, response, is_correct, partial_score, rubric FROM assessment_answers WHERE attempt_id = ? ORDER BY position', [attemptId]))[0]
  .map((r) => ({ ...r, partial_score: Number(r.partial_score), rubric: fromJson(r.rubric) }));
/** Answers a running monitored test over the socket, as the page does; returns the teacher's card. */
async function answerLive(u, at, answers) {
  const sock = await connect(u.token);
  assert.equal((await ask(sock, 'test:join', { attemptId: at.attempt_id })).ok, true);
  for (const r of answers) assert.equal((await ask(sock, 'test:answer', { attemptId: at.attempt_id, questionId: r.question_id, index: at.questions.findIndex((q) => q.question_id === r.question_id), response: r.response })).ok, true);
  const card = await cardOf(at); sock.close(); return card;
}
const cardOf = async (at) => (await get('/admin/live-tests', a)).cards.find((c) => c.attempt_id === at.attempt_id);

test('the reported case: both evaluation search answers with one extra path node start the topic at Developing (75), not Strong (80)', async () => {
  const u = await student({ cleared: false });
  const at = await post('/assessments/evaluation/start', u);
  const isSearch = (q) => q.presentation?.task === 'search_order'; const robot = at.questions.filter((q) => q.presentation?.task === 'agent_run');
  assert.equal(at.questions.filter(isSearch).length, 2); assert.equal(robot.length, 2);
  const answers = await answersFor(at.questions);
  for (const r of answers) if (at.questions.some((q) => (isSearch(q) || q === robot[0]) && q.question_id === r.question_id)) r.response = await withExtras(r.question_id);

  const live = await answerLive(u, at, answers);
  const res = await post(`/assessments/${at.attempt_id}/submit`, u, { answers });
  const rows = await saved(at.attempt_id);
  const keyOf = Object.fromEntries((await db().query('SELECT id, task_key FROM assessment_questions WHERE id IN (?)', [rows.map((r) => r.question_id)]))[0].map((q) => [q.id, q.task_key]));
  const marks = Object.fromEntries(rows.filter((r) => /^(search|agent)/.test(keyOf[r.question_id] ?? '')).map((r) => [keyOf[r.question_id], [r.is_correct, r.partial_score]]));
  assert.deepEqual([marks['search-e1'], marks['search-e2']], [[0, 0.909], [0, 0.9]]);
  const wrongRobot = Object.entries(marks).filter(([k, [c]]) => k.startsWith('agent') && c === 0);
  assert.equal(wrongRobot.length, 1); assert.ok(wrongRobot[0][1][1] < 1);
  for (const r of rows.filter((x) => x.rubric && x.is_correct === 0)) {
    assert.ok(Math.abs(r.rubric.counted / r.rubric.of - r.partial_score) < 0.0006, 'the rubric tells another score');
    assert.match(r.rubric.steps[r.rubric.first_mistake - 1].label, /^Extra (path node|step) \d+ \(not needed\)$/);
  }

  const topic = res.topics.find((t) => t.topic_id === 46);
  assert.equal(topic.correct, 0); assert.equal(topic.score, 90.45);
  assert.deepEqual(topic.start, { knowledge: 75.2, level: 'developing' });
  // the hand-in, the reload and the saved rows
  const again = await get(`/assessments/${at.attempt_id}`, u);
  assert.equal(again.overall_pct, res.overall_pct);
  assert.equal(res.overall_pct, round2((rows.reduce((s, r) => s + Math.round(r.partial_score * 1000), 0) / 1000 / rows.length) * 100));
  for (const t of res.topics) { const b = again.topics.find((x) => x.topic_id === t.topic_id); assert.deepEqual([b.score, b.start, b.correct], [t.score, t.start, t.correct], t.name); }
  for (const list of [res.review, again.review]) for (const r of list) { const s = rows.find((x) => x.question_id === r.question_id); assert.deepEqual([r.partial_score, r.is_correct], [s.partial_score, s.is_correct === 1]); }
  // the live monitor while it ran and after it
  assert.equal(live.live_score.pct_of_total, res.overall_pct); assert.equal(live.live_score.correct, res.correct_count);
  const done = await cardOf(at);
  assert.equal(done.live_score.pct_of_total, res.overall_pct); assert.equal(done.final_score, res.overall_pct);
  // the starting level, everywhere it is shown
  for (const t of res.topics.filter((x) => x.start)) {
    const m = (await get('/assessments/mastery', u)).subjects.flatMap((s) => s.topics).find((x) => x.topic_id === t.topic_id);
    assert.deepEqual([m.starting_level, m.starting_knowledge, m.evaluation_score, m.state], [t.start.level, t.start.knowledge, t.score, 'unassessed'], t.name);
    const kt = (await get('/ml/kt/me/state', u)).topics.find((x) => x.topic_id === t.topic_id);
    const teacher = (await get(`/ml/kt/students/${u.id}/state`, a)).topics.find((x) => x.topic_id === t.topic_id);
    assert.equal(kt.level, t.start.level, t.name); assert.ok(Math.abs(kt.knowledge - t.start.knowledge) < 0.051, `${t.name}: ${kt.knowledge}`);
    assert.deepEqual([teacher.level, teacher.knowledge], [kt.level, kt.knowledge]);
    assert.equal((await get(`/personalise/topics/${t.topic_id}/profile`, u)).profile.knowledge.band, t.start.level, t.name);
  }
  assert.equal((await get('/steve/brief?topic_id=46', u)).topic_level, 'developing');
});

test('right answers keep full marks and the starting level Strong', async () => {
  const u = await student({ cleared: false });
  const at = await post('/assessments/evaluation/start', u);
  const answers = await answersFor(at.questions);
  // One slider key is 4.5 ± 0.5 on whole steps: a student can only stop on 4 or 5, and both are right.
  for (const r of answers) if (at.questions.find((q) => q.question_id === r.question_id).presentation?.slider) r.response = Math.round(r.response.value ?? r.response);
  const res = await post(`/assessments/${at.attempt_id}/submit`, u, { answers });
  assert.equal(res.overall_pct, 100); assert.equal(res.correct_count, res.total_questions);
  assert.deepEqual(res.topics.find((t) => t.topic_id === 46).start, { knowledge: 80, level: 'strong' });
});

test('topic tests: the hand-in, the reload, mastery and the live monitor agree for wrong, extra and partly right answers', async () => {
  for (const topicId of [45, 46]) for (const extra of [1, 5]) {
    const u = await student();
    const at = await post(`/assessments/topic/${topicId}/start`, u);
    const answers = [];
    for (const [i, q] of at.questions.entries()) {
      const r = await withExtras(q.question_id, extra);
      // the second question gets a mistake in the middle, so its marks are a fraction such as 0.333
      if (i === 1) { const list = r.actions ?? r.expand; if (list) list[2] = 'ZZ'; }
      answers.push({ question_id: q.question_id, response: r, time_taken: 20 });
    }
    const live = await answerLive(u, at, answers);
    const res = await post(`/assessments/${at.attempt_id}/submit`, u, { answers });
    const rows = await saved(at.attempt_id);
    assert.ok(rows.every((r) => r.is_correct === 0 && r.partial_score < 1), JSON.stringify(rows.map((r) => r.partial_score)));
    assert.ok(res.overall_pct < 100); assert.equal(res.correct_count, 0);
    const again = await get(`/assessments/${at.attempt_id}`, u);
    assert.deepEqual([again.overall_pct, again.topics[0].score, again.topics[0].mastery_score, again.topics[0].state], [res.overall_pct, res.overall_pct, res.overall_pct, res.topics[0].state]);
    assert.equal(res.topics[0].score, res.overall_pct);
    const m = (await get('/assessments/mastery', u)).subjects.flatMap((s) => s.topics).find((t) => t.topic_id === topicId);
    assert.deepEqual([m.mastery_score, m.best_topic_test_score, m.last_topic_test_score], [res.overall_pct, res.overall_pct, res.overall_pct]);
    const done = await cardOf(at);
    assert.deepEqual([live.live_score.pct_of_total, done.live_score.pct_of_total, done.final_score], [res.overall_pct, res.overall_pct, res.overall_pct]);
  }
});

test('class test: the teacher’s results, CSV, step view and live card show the student’s own score', async () => {
  const u = await student();
  const ct = await classTest(a, { subject_id: 411, topic_ids: [45, 46], task_count: 6 });
  const at = await post(`/class-tests/${ct.id}/join`, u);
  const answers = await Promise.all(at.questions.map(async (q, i) => ({ question_id: q.question_id, response: await withExtras(q.question_id, i + 1), time_taken: 20 })));
  const live = await answerLive(u, at, answers);
  await post(`/assessments/${at.attempt_id}/submit`, u, { answers });
  await db().query('UPDATE class_tests SET starts_at = starts_at - INTERVAL 1 DAY WHERE id = ?', [ct.id]); // the student's own score comes when the results open
  const res = await get(`/assessments/${at.attempt_id}`, u);
  assert.equal(res.correct_count, 0); assert.ok(res.overall_pct > 0 && res.overall_pct < 100);
  const row = (await get(`/admin/class-tests/${ct.id}/results`, a)).rows.find((r) => r.attempt_id === at.attempt_id);
  assert.deepEqual([row.score_pct, row.correct], [res.overall_pct, 0]);
  assert.deepEqual([live.live_score.pct_of_total, (await cardOf(at)).final_score], [res.overall_pct, res.overall_pct]);
  const { tasks } = await get(`/admin/class-tests/${ct.id}/attempts/${at.attempt_id}/trace`, a);
  const rows = await saved(at.attempt_id);
  assert.deepEqual(tasks.map((t) => [t.marks, t.correct]), rows.map((r) => [r.partial_score, false]));
  for (const [i, t] of tasks.entries()) {
    const extras = t.rubric.steps.filter((s) => /^Extra /.test(s.label));
    assert.equal(extras.length, i + 1); assert.ok(extras.every((s) => s.ok === false && s.got));
    assert.equal(t.rubric.of, t.rubric.steps.length); assert.equal(t.rubric.first_mistake, t.rubric.counted + 1);
  }
});

test('a total on a rounding boundary shows the same percentage at the hand-in, saved, after a reload and on the live monitor', async () => {
  // agent-2 has 7 steps: 1 of 7 is 0.143 and 4 of 7 is 0.571, out of 4 tasks.
  for (const [steps, others, marks, want] of [[1, true, [0.143, 1, 1, 1], 78.58], [4, false, [0, 0, 0, 0.571], 14.28]]) {
    let u; let at; let robot; let ct;
    for (let n = 0; n < 20 && !robot; n += 1) { // each student gets their own 4 of the 6 tasks
      u = await student();
      ct = await classTest(a, { subject_id: 411, topic_ids: [45, 46], task_count: 4 });
      at = await post(`/class-tests/${ct.id}/join`, u);
      const [rows] = await db().query('SELECT id, task_key FROM assessment_questions WHERE id IN (?)', [at.questions.map((q) => q.question_id)]);
      robot = rows.find((r) => r.task_key === 'agent-2')?.id;
    }
    assert.ok(robot, 'agent-2 was never served'); assert.equal(at.questions.length, 4);
    const answers = await Promise.all(at.questions.map(async (q) => {
      const r = await rightAnswer(q.question_id);
      if (q.question_id === robot) r.actions = [...r.actions.slice(0, steps), 'ZZ'];
      else if (!others) { if (r.actions) r.actions = ['ZZ']; else { r.expand = ['ZZ']; r.path = ['ZZ']; } }
      return { question_id: q.question_id, response: r, time_taken: 20 };
    }));
    const live = await answerLive(u, at, answers);
    await post(`/assessments/${at.attempt_id}/submit`, u, { answers }); // the score at the hand-in is the teacher's: the student gets it when the results open
    const handIn = (await get(`/admin/class-tests/${ct.id}/results`, a)).rows.find((r) => r.attempt_id === at.attempt_id).score_pct;
    assert.deepEqual((await saved(at.attempt_id)).map((r) => r.partial_score).sort(), marks);
    const [[row]] = await db().execute('SELECT score_pct FROM assessment_attempts WHERE id = ?', [at.attempt_id]);
    const done = await cardOf(at); await db().query('UPDATE class_tests SET starts_at = starts_at - INTERVAL 1 DAY WHERE id = ?', [ct.id]); const again = await get(`/assessments/${at.attempt_id}`, u);
    assert.deepEqual({ handIn, saved: Number(row.score_pct), reload: again.overall_pct, live: live.live_score.pct_of_total, liveAfter: done.live_score.pct_of_total, final: done.final_score },
      { handIn: want, saved: want, reload: want, live: want, liveAfter: want, final: want });
  }
});

test('thousands of extra steps from a direct request: handed in, marks near 0, the saved steps stay short', async () => {
  const u = await student();
  const at = await post('/assessments/topic/46/start', u);
  const answers = [{ question_id: at.questions[0].question_id, response: await withExtras(at.questions[0].question_id, 20000), time_taken: 5 }];
  const res = await post(`/assessments/${at.attempt_id}/submit`, u, { answers });
  const [first] = await saved(at.attempt_id);
  assert.equal(first.is_correct, 0); assert.ok(first.partial_score < 0.001); assert.ok(first.rubric.steps.length < 80);
  assert.match(first.rubric.steps.at(-1).label, /^19950 more extra entries/); assert.ok(res.overall_pct < 1);
});

test('list_full_marks_wrong: finds old rows with attempt, topic and test kind, and changes nothing', async () => {
  const list = () => runScript(dbTarget(), 'list_full_marks_wrong.mjs');
  const none = await list();
  assert.equal(none.code, 0, none.out); assert.match(none.out, /^0 answers in 0 attempts/m, `the suite saved such an answer: ${none.out}`);
  const u = await student();
  const at = await post('/assessments/topic/46/start', u);
  const answers = [{ question_id: at.questions[0].question_id, response: await withExtras(at.questions[0].question_id), time_taken: 5 }];
  await post(`/assessments/${at.attempt_id}/submit`, u, { answers });
  await db().execute('UPDATE assessment_answers SET partial_score = 1 WHERE attempt_id = ? AND question_id = ?', [at.attempt_id, answers[0].question_id]); // as the old grader saved it
  const before = [await saved(at.attempt_id), await get(`/assessments/${at.attempt_id}`, u)];
  const { code, out } = await list();
  assert.equal(code, 0, out);
  assert.match(out, new RegExp(`^attempt ${at.attempt_id} \\| topic \\(completed, .*\\| topic 46 Problem Solving and Search \\| question 1: task search-\\d \\(id ${answers[0].question_id}\\)$`, 'm'));
  assert.match(out, /^1 answer in 1 attempt marked not correct with full marks\. Nothing was changed\.$/m);
  assert.ok(!out.includes(u.email) && !out.includes('Test Student'), 'prints a student’s name or email');
  assert.deepEqual([await saved(at.attempt_id), await get(`/assessments/${at.attempt_id}`, u)], before);
  await db().execute('UPDATE assessment_answers SET partial_score = 0.9 WHERE attempt_id = ? AND question_id = ?', [at.attempt_id, answers[0].question_id]);
});

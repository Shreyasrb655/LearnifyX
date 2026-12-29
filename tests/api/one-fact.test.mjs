// One student, every kind of test, every place that shows its outcome: the hand-in, the reload, the student's history
// and lesson page, the teacher's live row, the class test results and their CSV, the student's own class test result,
// and the knowledge on Progress, the teacher's pages and Steve. One fact is one number everywhere.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, ok } from '../lib/client.mjs';
import { admin, allRight, closeDb, db, student } from '../lib/users.mjs';
import { ask, classTest, closeSockets, connect } from '../lib/live.mjs';
import { sameTopics, savedAnswers, topicsOf } from '../lib/topic-scores.mjs';

let a;
const get = (p, u) => ok('GET', p, { token: u.token });
const post = (p, u, body = {}) => ok('POST', p, { token: u.token, body });
before(async () => { a = await admin(); });
after(async () => { closeSockets(); await closeDb(); });

/** Right answers, except: the first misses its last step (part marks), the second is left out. */
async function mixed(questions) {
  const answers = await allRight(questions);
  const i = answers.findIndex((x) => (x.response?.actions ?? x.response?.expand)?.length > 2);
  const r = answers[i].response; const f = r.actions ? 'actions' : 'expand';
  answers[i] = { ...answers[i], response: { ...r, [f]: r[f].slice(0, -1) } };
  return answers.filter((_, k) => k !== (i + 1) % answers.length);
}
/** Taken the way the page does it: each answer live, then the hand-in. ct: a class test, whose score only the teacher has until its results open. */
async function take(u, at, answers, ct = null) {
  const sock = await connect(u.token);
  assert.equal((await ask(sock, 'test:join', { attemptId: at.attempt_id })).ok, true);
  for (const x of answers) assert.equal((await ask(sock, 'test:answer', { attemptId: at.attempt_id, questionId: x.question_id, index: at.questions.findIndex((q) => q.question_id === x.question_id), response: x.response })).ok, true);
  const card = async () => (await get('/admin/live-tests', a)).cards.find((c) => c.attempt_id === at.attempt_id);
  const running = await card();
  let res = await post(`/assessments/${at.attempt_id}/submit`, u, { answers }); sock.close();
  if (ct) {
    const row = (await get(`/admin/class-tests/${ct.id}/results`, a)).rows.find((r) => r.attempt_id === at.attempt_id); const early = await get(`/assessments/${at.attempt_id}`, u);
    for (const x of [res, early]) assert.ok(!('overall_pct' in x) && !('correct_count' in x) && !('topics' in x), 'the student knows it early');
    res = { ...res, overall_pct: row.score_pct, correct_count: row.correct };
  }
  const again = ct ? null : await get(`/assessments/${at.attempt_id}`, u); const done = await card();
  const of = (x) => [x.overall_pct, x.correct_count, x.total_questions, x.topics.map((t) => [t.topic_id, t.score, t.answered, t.count, t.correct])];
  if (again) assert.deepEqual(of(again), of(res), 'the reload');
  assert.equal(res.answered_count, answers.length);
  assert.deepEqual([running.live_score.pct_of_total, running.answered, running.live_score.correct], [res.overall_pct, res.answered_count, res.correct_count], 'the teacher’s row while it runs');
  assert.deepEqual([done.live_score.pct_of_total, done.final_score, done.answered, done.live_score.correct], [res.overall_pct, res.overall_pct, res.answered_count, res.correct_count], 'the teacher’s row afterwards');
  return res;
}

test('evaluation, two topic tests and a class test of one student: every page tells the same scores and the same knowledge', async () => {
  const u = await student({ cleared: false });
  const evAt = await post('/assessments/evaluation/start', u);
  const ev = await take(u, evAt, await mixed(evAt.questions));
  assert.ok(ev.overall_pct > 60 && ev.overall_pct < 100);
  const knowledge = async (when) => {
    const mine = await get('/ml/kt/me/state', u); const theirs = await get(`/ml/kt/students/${u.id}/state`, a);
    assert.deepEqual([theirs.overall, theirs.summary, theirs.topics.map((t) => [t.topic_id, t.knowledge, t.level])], [mine.overall, mine.summary, mine.topics.map((t) => [t.topic_id, t.knowledge, t.level])], when);
    const page = await get(`/admin/monitor/students/${u.id}`, a);
    for (const t of mine.topics.filter((x) => [42, 45, 46].includes(x.topic_id))) {
      assert.equal((await get(`/steve/brief?topic_id=${t.topic_id}`, u)).topic_level, t.level, `${when}: Steve on topic ${t.topic_id}`);
      if (t.level !== 'unassessed') assert.equal((await get(`/personalise/topics/${t.topic_id}/profile`, u)).profile.knowledge.band, t.level, `${when}: the lesson of topic ${t.topic_id}`);
    }
    const { reply } = await post('/steve/chat', u, { message: '[[steve-context]]' });
    assert.equal(Number(reply.match(/^Overall knowledge: (\d+)\/100$/m)?.[1]), Math.floor(mine.overall.knowledge), `${when}: Steve’s overall knowledge`);
    return { mine, page };
  };
  await knowledge('after the evaluation');

  const first = await post('/assessments/topic/45/start', u); const best = await take(u, first, await allRight(first.questions));
  const second = await post('/assessments/topic/45/start', u); const last = await take(u, second, await mixed(second.questions));
  assert.equal(best.overall_pct, 100); assert.ok(last.overall_pct < 100);
  const before = await knowledge('after the topic tests');

  const m = await get('/assessments/mastery', u); const topic = m.subjects.flatMap((x) => x.topics).find((t) => t.topic_id === 45);
  assert.deepEqual(m.attempts.map((t) => [t.kind, t.score_pct, t.correct_count, t.total_questions]), [ev, best, last].map((r) => [r.kind, r.overall_pct, r.correct_count, r.total_questions]), 'the history');
  assert.deepEqual([topic.best_topic_test_score, topic.last_topic_test_score, topic.mastery_score, topic.state, topic.attempts_count], [100, last.overall_pct, 100, 'strong', 3]);
  const lesson = await get('/topics/45/lesson', u);
  assert.deepEqual([lesson.mastery.best_topic_test_score, lesson.mastery.last_topic_test_score, lesson.mastery.state], [100, last.overall_pct, 'strong']);
  assert.deepEqual([before.page.tests, before.page.evaluations], [2, 1]);
  const xp = (await get('/rewards', u)).total_xp; assert.equal(before.page.total_xp, xp);

  const ct = await classTest(a, { subject_id: 411, topic_ids: [45, 46], task_count: 6 });
  const cAt = await post(`/class-tests/${ct.id}/join`, u); const cGiven = await mixed(cAt.questions); const cls = await take(u, cAt, cGiven, ct);
  const results = async () => (await get(`/admin/class-tests/${ct.id}/results`, a)).rows.find((r) => r.attempt_id === cAt.attempt_id);
  const row = await results();
  assert.deepEqual([row.score_pct, row.correct, row.answered, row.total_questions], [cls.overall_pct, cls.correct_count, cls.answered_count, cls.total_questions], 'the class results');
  const csv = await api('GET', `/admin/class-tests/${ct.id}/results.csv`, { token: a.token });
  const line = csv.text.split(/\r?\n/).find((l) => l.includes(u.email));
  assert.ok(line.includes(`,"${cls.overall_pct}","${cls.correct_count}","${cls.answered_count}","${cls.total_questions}",`), `the CSV: ${line}`);
  const { tasks } = await get(`/admin/class-tests/${ct.id}/attempts/${cAt.attempt_id}/trace`, a);
  assert.equal(Math.round((tasks.reduce((n, t) => n + t.marks, 0) / tasks.length) * 10000) / 100, cls.overall_pct, 'the marks in the step view add up to the score');
  await db().query('UPDATE class_tests SET starts_at = starts_at - INTERVAL 1 DAY WHERE id = ?', [ct.id]); // its window closes
  const own = await get(`/class-tests/${ct.id}/result`, u);
  assert.deepEqual([own.ready, own.overall_pct, own.correct_count, own.answered_count, own.total_questions], [true, cls.overall_pct, cls.correct_count, cls.answered_count, cls.total_questions], 'the student’s own result');
  // Every topic of the class test, against the saved answers; and those against the answers that were given: right ones, one that misses
  // its last step (part of the marks), one left out.
  const given = await savedAnswers(cAt.attempt_id); const right = new Map((await allRight(cAt.questions)).map((x) => [x.question_id, JSON.stringify(x.response)]));
  for (const x of given) {
    const mine = cGiven.find((y) => y.question_id === x.question_id); const all = mine && JSON.stringify(mine.response) === right.get(x.question_id);
    assert.deepEqual([x.given, x.is_correct], [Boolean(mine), Boolean(all)], `question ${x.question_id}`); if (all || !mine) assert.equal(x.partial_score, all ? 1 : 0); else assert.ok(x.partial_score > 0 && x.partial_score < 1, `part of the marks: ${x.partial_score}`);
  }
  assert.equal(given.length, 6); assert.equal(given.filter((x) => x.partial_score > 0 && x.partial_score < 1).length, 1);
  const byTopic = topicsOf(given); assert.deepEqual(byTopic.map((t) => t.topic_id), [45, 46]);
  const reload = await get(`/assessments/${cAt.attempt_id}`, u); sameTopics(reload.topics, byTopic, 'the reload, topic by topic'); assert.deepEqual([reload.overall_pct, reload.correct_count, reload.total_questions], [cls.overall_pct, cls.correct_count, cls.total_questions], 'the reload');
  assert.deepEqual([reload.topics.reduce((n, t) => n + t.correct, 0), reload.topics.reduce((n, t) => n + t.answered, 0), reload.topics.reduce((n, t) => n + t.count, 0)], [cls.correct_count, cls.answered_count, cls.total_questions], 'the reload, by topic');
  assert.equal((await results()).score_pct, cls.overall_pct);

  // A class test changes nothing else: the same knowledge, history, mastery and points as before it.
  const after_ = await knowledge('after the class test');
  assert.deepEqual([after_.mine.overall, after_.mine.topics], [before.mine.overall, before.mine.topics]);
  const m2 = await get('/assessments/mastery', u);
  assert.deepEqual([m2.attempts, m2.avg_test_score, m2.subjects], [m.attempts, m.avg_test_score, m.subjects]);
  assert.equal((await get('/rewards', u)).total_xp, xp);
});

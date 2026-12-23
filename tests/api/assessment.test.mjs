// The evaluation and the topic tests over HTTP: acceptance, starting levels, rewards, late submits,
// double submits, other people's attempts, and the same fact on every endpoint that returns it.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, fails, ok, shape } from '../lib/client.mjs';
import { admin, answersFor, closeDb, db, rightAnswer, student } from '../lib/users.mjs';

let a;
const get = (p, u) => ok('GET', p, { token: u.token });
const post = (p, u, body) => ok('POST', p, { token: u.token, body });
const startEval = (u) => post('/assessments/evaluation/start', u);
const startTopic = (u, id = 42) => post(`/assessments/topic/${id}/start`, u);
const submit = (u, at, answers) => post(`/assessments/${at.attempt_id}/submit`, u, { answers });
const takeEval = async (u, right) => { const at = await startEval(u); return { at, res: await submit(u, at, await answersFor(at.questions, right)) }; };
const takeTopic = async (u, id, right) => { const at = await startTopic(u, id); return { at, res: await submit(u, at, await answersFor(at.questions, right)) }; };
const xp = async (u) => (await get('/rewards', u)).total_xp;
before(async () => { a = await admin(); });
after(closeDb);

test('the evaluation never sends the answers, and its attempt resumes after a refresh', async () => {
  const u = await student({ cleared: false });
  const at = await startEval(u);
  shape(at, { attempt_id: 'number', questions: 'array', total_questions: 'number', time_limit_seconds: 'number', started_at: 'string', server_time: 'string' });
  assert.ok(at.total_questions >= 8 && at.total_questions <= 24);
  assert.equal(new Set(at.questions.map((q) => q.question_id)).size, at.total_questions);
  const text = JSON.stringify(at);
  for (const word of ['"correct"', '"explanation"', '"key"s', 'reference', '"trace"']) assert.ok(!text.includes(word), `${word} is in the evaluation payload`);
  const again = await startEval(u);
  assert.equal(again.attempt_id, at.attempt_id); assert.equal(again.resumed, true);
  assert.deepEqual(again.questions.map((q) => q.question_id), at.questions.map((q) => q.question_id));
});

test('an evaluation with too few answers is not accepted: no rewards, no levels, still locked, can be retaken', async () => {
  const u = await student({ cleared: false });
  const at = await startEval(u);
  const need = Math.ceil(at.total_questions * 0.6);
  const answers = (await answersFor(at.questions)).slice(0, need - 1);
  const res = await submit(u, at, answers);
  assert.equal(res.accepted, false); assert.match(JSON.stringify(res), new RegExp(`Answer at least ${need} of ${at.total_questions}`));
  assert.equal(await xp(u), 0);
  const again = await get(`/assessments/${at.attempt_id}`, u); // reopening the result says the same
  assert.equal(again.accepted, false); assert.equal(again.answered_count, need - 1);
  const r = await get('/rewards', u);
  assert.equal(r.current_streak, 0); assert.ok(r.badges.every((b) => !b.earned)); assert.ok(r.quests.every((q) => q.progress === 0));
  await fails('GET', '/subjects/mine', { token: u.token }, 403);
  const [[{ n }]] = await db().execute('SELECT COUNT(*) AS n FROM topic_mastery WHERE user_id = ?', [u.id]);
  assert.equal(n, 0);
  assert.equal((await get('/assessments/evaluation/status', u)).required, true);
  const second = await startEval(u);
  assert.notEqual(second.attempt_id, at.attempt_id);
  const good = await submit(u, second, (await answersFor(second.questions)).slice(0, need));
  assert.notEqual(good.accepted, false, 'exactly the needed number must be enough');
  await get('/subjects/mine', u);
});

test('an accepted evaluation sets starting levels 80 / 55 / 30 (70 / 35 from a single item); unanswered topics stay Not assessed', async () => {
  const u = await student({ cleared: false });
  const at = await startEval(u);
  const count = {}; for (const q of at.questions) count[q.topic_id] = (count[q.topic_id] ?? 0) + 1;
  const two = Object.keys(count).filter((t) => count[t] === 2).map(Number); const one = Object.keys(count).filter((t) => count[t] === 1).map(Number);
  assert.ok(two.length >= 4 && one.length >= 3, `the pool changed: ${JSON.stringify(count)}`);
  // two-item topics: all right, half right, all wrong, all right; single items: right, wrong, unanswered
  const seen = {};
  const plan = (i, q) => {
    const nth = (seen[q.topic_id] = (seen[q.topic_id] ?? 0) + 1);
    const t = two.indexOf(q.topic_id);
    if (t >= 0) return [true, nth === 1, false, true][t];
    const o = one.indexOf(q.topic_id);
    return o < 0 || o > 2 ? true : [true, false, null][o];
  };
  const res = await submit(u, at, await answersFor(at.questions, plan));
  const level = Object.fromEntries(res.topics.map((t) => [t.topic_id, t]));
  assert.deepEqual(two.slice(0, 3).map((t) => level[t].start.knowledge), [80, 55, 30]);
  assert.deepEqual(one.slice(0, 2).map((t) => level[t].start.knowledge), [70, 35]);
  assert.deepEqual(two.slice(0, 3).map((t) => level[t].start.level), ['strong', 'weak', 'weak']);
  assert.equal(level[one[2]].skipped, true); assert.equal(level[one[2]].state, 'unassessed');
  assert.ok(res.topics.every((t) => t.state === 'unassessed'), 'the evaluation must not set mastery');

  // the same fact everywhere
  const check = async () => {
    const kt = Object.fromEntries((await get('/ml/kt/me/state', u)).topics.map((t) => [t.topic_id, t]));
    const teacher = Object.fromEntries((await get(`/ml/kt/students/${u.id}/state`, a)).topics.map((t) => [t.topic_id, t]));
    const stored = Object.fromEntries((await get(`/assessments/${at.attempt_id}`, u)).topics.map((t) => [t.topic_id, t]));
    for (const t of [...two, ...one.slice(0, 2)]) {
      const want = level[t].start;
      assert.equal(kt[t].level, want.level, `topic ${t}: Progress says ${kt[t].level}`); assert.equal(Math.round(kt[t].knowledge), want.knowledge, `topic ${t}`);
      assert.equal(teacher[t].level, want.level); assert.equal(teacher[t].knowledge, kt[t].knowledge);
      assert.equal(stored[t].start.knowledge, want.knowledge);
      const p = await get(`/personalise/topics/${t}/profile`, u);
      assert.equal(p.profile.knowledge.band, want.level, `topic ${t}: lesson profile`);
      assert.equal((await get(`/steve/brief?topic_id=${t}`, u)).topic_level, want.level, `topic ${t}: Steve`);
    }
    assert.equal(kt[one[2]].level, 'unassessed', 'an unanswered topic counts as evidence');
    const row = (await get('/admin/monitor/cohort', a)).students.find((x) => x.id === u.id);
    assert.equal(row.risk.level, 'too_new'); assert.equal(row.risk.at_risk, false);
    assert.equal((await get(`/ml/atrisk/students/${u.id}`, a)).level, 'too_new');
    assert.equal(row.evaluations, 1); assert.equal(row.total_xp, 50);
  };
  await check();
  const m = await get('/assessments/mastery', u);
  assert.equal(m.tests_completed.evaluation, 1); assert.equal(m.tests_completed.topic, 0);
  const rec = await get('/ml/reco/me', u);
  assert.ok(rec.recommendations.every((r) => ![two[0], two[3]].includes(r.topic_id)), 'a topic that is already strong is recommended');
});

test('evaluation rewards: 50 XP once, first badge, day streak 1; a second evaluation pays nothing', async () => {
  const u = await student({ cleared: false });
  const { res } = await takeEval(u);
  assert.equal(res.xp_awarded, 50); assert.equal(res.current_streak, 1);
  assert.deepEqual(res.newly_earned_badges.map((b) => b.key), ['first_evaluation']);
  const again = await takeEval(u);
  assert.equal(again.res.xp_awarded, 0); assert.equal(await xp(u), 50);
});

test('topic test: 10 XP plus a tenth of the score; a retake pays only the rise; quests and badges pay once', async () => {
  const u = await student();
  const first = (await takeTopic(u, 42, (i) => i !== 0)).res; // 2 of 3
  const pct = first.overall_pct;
  assert.ok(pct > 60 && pct < 70, `score ${pct}`);
  assert.equal(first.xp_awarded, 10 + Math.round(pct / 10));
  const perfect = (await takeTopic(u, 42)).res;
  assert.equal(perfect.overall_pct, 100); assert.equal(perfect.xp_awarded, 10 - Math.round(pct / 10));
  assert.deepEqual(perfect.newly_completed_quests.map((q) => q.key), ['perfect_1']); assert.equal(perfect.quest_xp, 30);
  assert.deepEqual(perfect.newly_earned_badges.map((b) => b.key).sort(), ['first_strong', 'perfect_score']);
  const worse = (await takeTopic(u, 42, () => false)).res;
  assert.equal(worse.xp_awarded, 0); assert.equal(worse.quest_xp, 0);
  assert.equal(await xp(u), 20 + 30);
  const m = (await get('/assessments/mastery', u)).subjects.flatMap((s) => s.topics).find((t) => (t.topic_id ?? t.id) === 42);
  assert.equal(m.state, 'strong', 'mastery keeps the best test');
});

test('day streak: yesterday adds one, a gap starts again, three days earn the badge', async () => {
  const u = await student();
  await takeTopic(u, 42, () => false);
  const set = (days, streak) => db().execute('UPDATE user_rewards SET last_active_date = CURDATE() - INTERVAL ' + Number(days) + ' DAY, current_streak = ?, longest_streak = GREATEST(longest_streak, ?) WHERE user_id = ?', [streak, streak, u.id]);
  await set(1, 2);
  const r = (await takeTopic(u, 42, () => false)).res;
  assert.equal(r.current_streak, 3); assert.ok(r.newly_earned_badges.some((b) => b.key === 'streak_3'));
  await set(2, 3);
  assert.equal((await takeTopic(u, 42, () => false)).res.current_streak, 1);
  assert.equal((await get('/rewards', u)).longest_streak, 3);
});

test('a topic test: no answers in the payload, outcomes after it, resumes, and only topics with tasks have one', async () => {
  const u = await student();
  const at = await startTopic(u, 43);
  assert.ok(!/"correct"|"explanation"|"trace"/.test(JSON.stringify(at)));
  assert.equal((await startTopic(u, 43)).attempt_id, at.attempt_id);
  const res = await submit(u, at, await answersFor(at.questions, (i) => i === 0));
  assert.equal(res.correct_count, 1);
  const stored = await get(`/assessments/${at.attempt_id}`, u);
  assert.equal(stored.overall_pct, res.overall_pct); assert.equal(stored.correct_count, 1);
  for (const id of [40, 41, 44, 47, 48, 49, 50]) {
    assert.deepEqual(await get(`/assessments/topic/${id}/pools`, u), { standard: 0, visual: 0 });
    await fails('POST', `/assessments/topic/${id}/start`, { token: u.token, body: {} }, 404);
  }
  await fails('POST', '/assessments/topic/42/start', { token: u.token, body: { pool: 'secret' } }, 400);
});

// Decision 1.3: a blank task scores 0 in every test kind and is never evidence for knowledge tracing.
test('an unanswered task in a topic test scores zero and is stored as not evidence (is_correct NULL)', async () => {
  const u = await student();
  const at = await startTopic(u, 42);
  const res = await submit(u, at, await answersFor(at.questions, (i) => (i === 0 ? true : null)));
  assert.equal(res.correct_count, 1); assert.ok(res.overall_pct < 40, `blank tasks score 0: ${res.overall_pct}`);
  const [rows] = await db().execute('SELECT is_correct, response FROM assessment_answers WHERE attempt_id = ? ORDER BY position', [at.attempt_id]);
  assert.deepEqual(rows.map((r) => [r.is_correct, r.response === null]), [[1, false], [null, true], [null, true]]);
});

test('submitting: double clicks count once, other people’s and unknown attempts are 404, wrong answers lists are refused', async () => {
  const u = await student(); const thief = await student();
  const at = await startTopic(u, 42);
  const answers = await answersFor(at.questions);
  const url = `/assessments/${at.attempt_id}/submit`;
  await fails('POST', url, { token: thief.token, body: { answers } }, 404);
  await fails('GET', `/assessments/${at.attempt_id}`, { token: thief.token }, 404);
  for (const bad of [{}, { answers: 'x' }, { answers: [{ response: 'A' }] }, { answers: [...answers, answers[0]] }, { answers: [{ question_id: 999999, response: 'A' }] }, { answers: Array(101).fill(answers[0]) }]) await fails('POST', url, { token: u.token, body: bad }, 400);
  const rs = await Promise.all([1, 2, 3].map(() => api('POST', url, { token: u.token, body: { answers } })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409, 409]);
  assert.equal((await get('/rewards', u)).total_xp, 20 + 30);
  const [[{ n }]] = await db().execute('SELECT COUNT(*) AS n FROM assessment_answers WHERE attempt_id = ?', [at.attempt_id]);
  assert.equal(n, at.total_questions);
});

test('two tabs starting the same test share one attempt', async () => {
  const u = await student();
  const rs = await Promise.all([1, 2, 3, 4].map(() => startTopic(u, 42)));
  assert.equal(new Set(rs.map((r) => r.attempt_id)).size, 1);
  const v = await student({ cleared: false });
  assert.equal(new Set((await Promise.all([1, 2, 3].map(() => startEval(v)))).map((r) => r.attempt_id)).size, 1);
});

test('late: up to two minutes over is on time, after that it is saved and marked Late', async () => {
  const u = await student();
  const late = async (seconds) => {
    const at = await startTopic(u, 42);
    const answers = await answersFor(at.questions);
    const started = new Date(Date.now() - (at.time_limit_seconds + seconds) * 1000);
    await db().execute('UPDATE assessment_attempts SET started_at = ? WHERE id = ?', [started, at.attempt_id]);
    return { at, r: await api('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers } }) };
  };
  const inTime = await late(-30);
  assert.equal(inTime.r.status, 200); assert.ok(!inTime.r.json.data.late);
  const grace = await late(110);
  assert.equal(grace.r.status, 200, grace.r.text); assert.ok(!grace.r.json.data.late, 'inside the grace it is not late');
  const over = await late(200);
  assert.equal(over.r.status, 200, over.r.text); assert.equal(over.r.json.data.late, true);
  assert.ok(over.r.json.data.late_by_seconds >= 199 && over.r.json.data.late_by_seconds <= 206, `${over.r.json.data.late_by_seconds}`);
  const [[row]] = await db().execute('SELECT ended_reason, status FROM assessment_attempts WHERE id = ?', [over.at.attempt_id]);
  assert.deepEqual({ ...row }, { ended_reason: 'late', status: 'completed' });
});

test('the gate opens for good: a cleared student stays cleared after a rejected second evaluation', async () => {
  const u = await student({ cleared: false });
  await takeEval(u);
  const at = await startEval(u);
  assert.equal((await submit(u, at, [])).accepted, false);
  await get('/subjects/mine', u);
  assert.equal(await xp(u), 50);
});

test('after a topic test every page shows the same score, XP, streak and level', async () => {
  const u = await student();
  const { at, res } = await takeTopic(u, 42, (i) => i !== 1);
  const r = await get('/rewards', u);
  const m = await get('/assessments/mastery', u);
  const lesson = await get('/topics/42/lesson', u);
  const row = (await get('/admin/monitor/cohort', a)).students.find((x) => x.id === u.id);
  const one = await get(`/admin/monitor/students/${u.id}`, a);
  const kt = await get('/ml/kt/me/state', u); const ktT = await get(`/ml/kt/students/${u.id}/state`, a);
  const topic = m.subjects.flatMap((s) => s.topics).find((t) => (t.topic_id ?? t.id) === 42);
  assert.equal(m.avg_test_score, res.overall_pct); assert.equal(m.attempts[0].score_pct, res.overall_pct);
  assert.equal(lesson.mastery.best_topic_test_score, res.overall_pct); assert.equal(lesson.mastery.state, topic.state);
  assert.equal(r.total_xp, row.total_xp); assert.equal(r.total_xp, one.total_xp); assert.equal(r.current_streak, one.current_streak);
  assert.equal(kt.overall.knowledge, ktT.overall.knowledge); assert.deepEqual(kt.summary, ktT.summary);
  assert.equal(one.tests, 1); assert.equal(m.tests_completed.topic, 1);
  assert.equal(at.total_questions, res.total_questions);
});

test('an answer of the wrong shape is wrong, not an error', async () => {
  const u = await student();
  for (const id of [42, 43, 45, 46]) {
    const at = await startTopic(u, id);
    const junk = [null, 5, 'A', [], {}, { task: 'sql_query' }, { task: 'sql_query', sql: 5 }, { task: 'agent_run', actions: 'x' }, { task: 'search_order', expand: [{}] }, { task: 'normalise', tables: [[null]] }];
    const res = await submit(u, at, at.questions.map((q, i) => ({ question_id: q.question_id, response: junk[(i + id) % junk.length] })));
    assert.equal(res.overall_pct, 0);
  }
});

test('an answer no page can send is refused with a message for the student, and the test stays open', async () => {
  const u = await student();
  const at = await startTopic(u, 43);
  const answers = await answersFor(at.questions);
  const send = (response) => api('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: [{ ...answers[0], response }, ...answers.slice(1)] } });
  for (const [response, message] of [
    [{ task: 'normalise', tables: [Array.from({ length: 20000 }, (_, i) => `c${i}`)] }, /^One of your answers is too long \(more than 100000 characters\)\. Please shorten it and try again\.$/],
    [{ task: 'normalise', tables: [[{ toString: 1 }]] }, /^One of your answers could not be read\. Please clear that question and answer it again\.$/],
  ]) {
    const r = await send(response);
    assert.equal(r.status, 400); assert.match(r.json.message, message);
  }
  const started = Date.now();
  const r = await send({ task: 'normalise', tables: [Array.from({ length: 24 }, (_, i) => `c${i}`)] }); // made-up columns: wrong, and at once
  assert.ok(Date.now() - started < 3000, `took ${Date.now() - started} ms`);
  assert.equal(r.status, 200); assert.equal(r.json.data.correct_count, answers.length - 1);
});

test('the right answers built from the stored keys really are right, for every task kind', async () => {
  const u = await student();
  for (const id of [42, 43, 45, 46]) assert.equal((await takeTopic(u, id)).res.overall_pct, 100, `topic ${id}`);
  const r = await get('/rewards', u);
  assert.ok(r.quests.find((q) => q.key === 'master_3').completed);
  assert.equal(typeof rightAnswer, 'function');
});

test('no evaluation for a class yet: no gate, and the student is told it is coming soon', async () => {
  const u = await student({ cleared: false, branch: 'ECE', semester: 3 });
  const st = await get('/assessments/evaluation/status', u);
  assert.equal(st.required, false); assert.equal(st.reason, 'no_content');
  assert.match(st.notice, /^Your evaluation is coming soon\./);
  await get('/subjects/mine', u); // learning routes answer, no 403
  await fails('POST', '/assessments/evaluation/start', { token: u.token }, 404);
});

test('a hand-in never waits for the shared topics/questions rows another transaction holds (TiDB locks them for foreign keys)', async () => {
  // CI runs 1 and 2 on TiDB: with foreign key checks on, every student's hand-in locked the same topics and
  // questions rows, so a class handing in at once deadlocked or hit "pessimistic lock retry limit reached".
  // Here another transaction holds those rows for the whole hand-in; the hand-in must not wait for them.
  const runs = [];
  for (const kind of ['evaluation', 'topic']) {
    const u = await student({ cleared: kind === 'topic' });
    const at = kind === 'evaluation' ? await startEval(u) : await startTopic(u, 42);
    runs.push({ kind, u, at, answers: await answersFor(at.questions, (i) => i % 2 === 0) });
  }
  const qids = runs.flatMap((r) => r.at.questions.map((q) => q.question_id));
  const [rows] = await db().query('SELECT DISTINCT topic_id FROM assessment_questions WHERE id IN (?)', [qids]);
  const holder = await db().getConnection();
  try {
    await holder.query('SET SESSION innodb_lock_wait_timeout = 10').catch(() => {}); // a regression fails fast
    await holder.beginTransaction();
    // tidb-audit: allow lock-shared-content-row (held on purpose: a hand-in must not wait for these rows)
    await holder.query('SELECT id FROM topics WHERE id IN (?) FOR UPDATE', [rows.map((r) => r.topic_id)]);
    await holder.query('SELECT id FROM assessment_questions WHERE id IN (?) FOR UPDATE', [qids]);
    for (const { kind, u, at, answers } of runs) {
      const t0 = Date.now();
      const r = await api('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers } });
      assert.equal(r.status, 200, `${kind}: ${r.status} ${r.text.slice(0, 200)}`);
      assert.ok(Date.now() - t0 < 5000, `${kind} hand-in took ${Date.now() - t0} ms behind the held rows`);
    }
  } finally {
    await holder.rollback().catch(() => {});
    holder.release();
  }
});

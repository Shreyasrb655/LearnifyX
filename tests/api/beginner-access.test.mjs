// Phase 1C through the HTTP API and the ML service: what opens, what the models see, and the same with the ML service off.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { api, fails, ok } from '../lib/client.mjs';
import { admin, answersFor, closeDb, db, student } from '../lib/users.mjs';
import { dbTarget } from '../lib/env.mjs';
import { freePort, services, startApi, stop } from '../lib/services.mjs';
import { buildUpNext, currentSubjects } from '../../frontend/src/components/dashboard/upNext.js';

after(closeDb);
const get = (p, u, base) => ok('GET', p, { token: u.token, base });
const honest = async (u, base) => {
  const at = await ok('POST', '/assessments/evaluation/start', { token: u.token, base });
  return ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, base, body: { answers: at.questions.map((q) => ({ question_id: q.question_id, response: null, self_report: 'unsure' })) } });
};
const LEARNING = ['/subjects/mine', '/topics/42/lesson', '/personalise/topics/42/profile', '/rewards', '/assessments/mastery'];

test('the lessons are closed after one honest evaluation and open after two, on every server, also a new one (C11)', async () => {
  const u = await student({ cleared: false });
  await fails('GET', '/topics/42/lesson', { token: u.token }, 403);
  const first = await honest(u); assert.equal(first.qualifies, true);
  await fails('GET', '/topics/42/lesson', { token: u.token }, 403);
  await honest(u);
  const st = await get('/assessments/evaluation/status', u);
  assert.deepEqual([st.required, st.reason, st.provisional], [false, 'beginner', true]);
  for (const p of LEARNING) await get(p, u);
  const sv = services();
  const { url, child } = await startApi({ db: dbTarget(), port: await freePort(), mlUrl: `http://127.0.0.1:${await freePort()}`, webUrl: sv.web, smtpPort: sv.smtpPort, name: 'api-beginner-ml-down' });
  try { // D07: and with the ML service off
    for (const p of LEARNING) await get(p, u, url);
    assert.equal((await ok('POST', '/personalise/topics/42/start', { token: u.token, base: url, body: {} })).choice.rule, 'beginner');
  } finally { await stop(child); }
});

test('E06, E07, D01: the models see nothing of it: no answer, no knowledge, no time, no abandoned test', async () => {
  const u = await student({ cleared: false }); const a = await admin();
  await honest(u); await honest(u);
  const k = await get('/ml/kt/me/state', u);
  assert.equal(k.topics.length, 11);
  assert.ok(k.topics.every((t) => t.level === 'unassessed' && Number(t.answers ?? 0) === 0), JSON.stringify(k.topics[0]));
  assert.equal(k.summary.unassessed, 11);
  const r = await get('/ml/reco/me?limit=11', u);
  assert.ok((r.recommendations ?? []).every((x) => x.level === 'unassessed'));
  const [[n]] = await db().query('SELECT COUNT(*) AS n, SUM(response IS NOT NULL) AS r, SUM(is_correct IS NOT NULL) AS c, SUM(a.time_taken IS NOT NULL) AS t, SUM(a.answered_at IS NOT NULL) AS w FROM assessment_answers a JOIN assessment_attempts at ON at.id = a.attempt_id WHERE at.user_id = ?', [u.id]);
  assert.deepEqual(Object.values(n).map(Number), [22, 0, 0, 0, 0]);
  // In an accepted evaluation: only the real answers are evidence.
  const v = await student({ cleared: false }); const at = await ok('POST', '/assessments/evaluation/start', { token: v.token });
  const last = at.questions.at(-1).topic_id;
  await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: v.token, body: { answers: [...await answersFor(at.questions.filter((q) => q.topic_id !== last)), ...at.questions.filter((q) => q.topic_id === last).map((q) => ({ question_id: q.question_id, response: null, self_report: 'unsure' }))] } });
  const kv = await get('/ml/kt/me/state', v);
  assert.equal(kv.topics.find((t) => t.topic_id === last).level, 'unassessed');
  assert.equal(kv.topics.reduce((sum, t) => sum + Number(t.answers ?? 0), 0), at.questions.filter((q) => q.topic_id !== last).length);
  await ok('GET', `/admin/monitor/students/${u.id}`, { token: a.token });
});

test('D05: a beginner\u2019s lessons are ranked like everybody\u2019s: weak first, then developing, then not assessed, strong left out', async () => {
  const u = await student({ cleared: false }); await honest(u); await honest(u);
  const take = async (topic, right) => { const at = await ok('POST', `/assessments/topic/${topic}/start`, { token: u.token, body: { pool: 'visual' } }); await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(at.questions, right) } }); };
  await take(46, () => false); await take(42, () => true); await take(45, (i) => i !== 0);
  const state = (await get('/ml/kt/me/state', u)).topics;
  const level = Object.fromEntries(state.map((t) => [t.topic_id, t.level])); const known = Object.fromEntries(state.map((t) => [t.topic_id, t.level === 'unassessed' ? null : t.knowledge]));
  assert.equal(level[46], 'weak');
  // So few answers give no learner profile: the ML roadmap is empty and the dashboard ranks the page's own levels.
  const reco = await get('/ml/reco/me?limit=11', u);
  const m = await get('/assessments/mastery', u);
  const levelOf = (id) => ({ level: level[id], knowledge: known[id] });
  const topics = currentSubjects(m).flatMap((x) => x.topics.map((t) => ({ ...t, subject_id: x.subject_id, ...levelOf(t.topic_id) })));
  const next = buildUpNext({ reco, topics, levelOf, limit: 20 });
  assert.equal(topics.length, 11); assert.equal(next[0].topic_id, 46);
  const order = { weak: 0, developing: 1, unassessed: 2 };
  assert.deepEqual(next.map((x) => order[x.level]), next.map((x) => order[x.level]).sort(), `${next.map((x) => x.level)}`);
  assert.equal(next.length, topics.filter((t) => t.level !== 'strong').length);
  assert.ok(next.some((x) => x.level === 'developing') && next.some((x) => x.level === 'unassessed'));
});

test('B09: only "unsure" is accepted, and nobody can say who ended a test', async () => {
  const u = await student({ cleared: false }); const at = await ok('POST', '/assessments/evaluation/start', { token: u.token });
  const id = at.questions[0].question_id;
  for (const v of ['sure', 'UNSURE', '', 1, true, ['unsure'], { a: 1 }]) await fails('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: [{ question_id: id, response: null, self_report: v }] } }, 400);
  const r = await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { endedBy: 1, ended_by: 1, addressed_count: 11, answers: [{ question_id: id, response: null, self_report: 'unsure' }] } });
  assert.deepEqual([r.accepted, r.qualifies, r.ended_by_teacher, r.unsure_count], [false, false, false, 1]);
  const [[row]] = await db().query('SELECT ended_by, addressed_count FROM assessment_attempts WHERE id = ?', [at.attempt_id]);
  assert.deepEqual([row.ended_by, row.addressed_count], [null, 1]);
  assert.equal((await api('GET', `/assessments/${at.attempt_id}`, { token: (await student()).token })).status, 404);
});

test('G07: a page from before the deploy (no "unsure") hands in as it did', async () => {
  const u = await student({ cleared: false }); const at = await ok('POST', '/assessments/evaluation/start', { token: u.token });
  const r = await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: (await answersFor(at.questions)).slice(0, 6) } });
  assert.deepEqual([r.accepted, r.answered_count, r.needed_count, r.total_questions, r.message], [false, 6, 7, 11, 'Answer at least 7 of 11 so Steve can personalise your lessons']);
  assert.equal((await get('/assessments/evaluation/status', u)).qualifying_attempts, 0);
});

// PHASE1C_VIDEO_FIX.md: the video panel teaches the same way as the lesson it stands under.
const panel = (u, t) => get(`/students/me/videos?topicId=${t}`, u);
const recommended = async (u, t) => (await get(`/personalise/topics/${t}/profile`, u)).recommended;
const open = async (u, t) => (await ok('POST', `/personalise/topics/${t}/start`, { token: u.token, body: {} })).choice;
const topicsOf = async (u) => (await get('/assessments/mastery', u)).current_topic_ids;
const newBeginner = async () => { const u = await student({ cleared: false }); await honest(u); await honest(u); return u; };

test('video panel of a beginner: the lesson\u2019s approach on every topic, before the lesson was opened and after', async () => {
  const u = await newBeginner(); const topics = await topicsOf(u);
  assert.equal(topics.length, 11);
  const seen = async () => Promise.all(topics.map(async (t) => [t, (await panel(u, t)).approach]));
  const lesson = await Promise.all(topics.map(async (t) => [t, (await recommended(u, t)).approach]));
  assert.ok(lesson.every(([, a]) => a === 'worked_example'), JSON.stringify(lesson));
  assert.deepEqual(await seen(), lesson, 'before');
  // The first video watched from the dashboard is saved with that approach.
  const { videos: [first] } = await panel(u, topics[0]);
  await ok('POST', `/students/me/videos/${first.id}/feedback`, { token: u.token, body: { watched: true, seconds: 40, context: 'topic' } });
  const [[saved]] = await db().query('SELECT approach FROM video_feedback WHERE student_id = ? AND video_id = ?', [u.id, first.id]);
  assert.equal(saved.approach, 'worked_example');
  for (const t of topics) assert.equal((await open(u, t)).rule, 'beginner');
  assert.deepEqual(await seen(), lesson, 'after');
});

test('video panel after an accepted evaluation: a stored beginner choice ends, also before the lesson is opened again', async () => {
  const u = await newBeginner(); const TOPIC = 44;
  assert.equal((await open(u, TOPIC)).rule, 'beginner');
  const at = await ok('POST', '/assessments/evaluation/start', { token: u.token });
  const real = await answersFor(at.questions.filter((q) => q.topic_id !== TOPIC));
  await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: [...real, ...at.questions.filter((q) => q.topic_id === TOPIC).map((q) => ({ question_id: q.question_id, response: null, self_report: 'unsure' }))] } });
  assert.equal((await get('/assessments/evaluation/status', u)).reason, 'done');
  const want = await recommended(u, TOPIC);
  assert.notEqual(want.rule, 'beginner'); assert.notEqual(want.approach, 'worked_example');
  assert.equal((await panel(u, TOPIC)).approach, want.approach, 'before the lesson is opened');
  assert.equal((await open(u, TOPIC)).approach, want.approach);
  assert.equal((await panel(u, TOPIC)).approach, want.approach, 'after');
});

test('video panel of everybody else: as before', async () => {
  const u = await student();
  for (const t of await topicsOf(u)) assert.deepEqual([(await panel(u, t)).approach, (await recommended(u, t)).approach], ['discovery', 'discovery']);
  for (const v of [u, await newBeginner()]) { // the student's own choice wins, on beginner access too
    await open(v, 44); await ok('PUT', '/personalise/topics/44/approach', { token: v.token, body: { approach: 'story' } });
    assert.equal((await panel(v, 44)).approach, 'story'); assert.equal((await open(v, 44)).approach, 'story');
  }
});

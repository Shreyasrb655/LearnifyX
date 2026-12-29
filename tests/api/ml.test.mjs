// The ML routes behind the API: who sees what, evaluation levels, and what pages get while the ML service sleeps.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, fails, ok, shape } from '../lib/client.mjs';
import { admin, answersFor, closeDb, db, signIn, student } from '../lib/users.mjs';
import { dbTarget } from '../lib/env.mjs';
import { classTest, openResults } from '../lib/live.mjs';
import { freePort, services, startApi, stop } from '../lib/services.mjs';

let s; let a; let at;
const get = (p, u, base) => ok('GET', p, { token: u.token, base });
before(async () => {
  a = await admin(); s = await student({ cleared: false });
  at = await ok('POST', '/assessments/evaluation/start', { token: s.token });
  await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: s.token, body: { answers: await answersFor(at.questions, (i) => i % 3 !== 0) } });
});
after(closeDb);

test('the student’s own knowledge and its history', async () => {
  const k = await get('/ml/kt/me/state', s);
  shape(k, { student: 'object', topics: 'array', summary: 'object', overall: 'object', bands: 'object' });
  assert.equal(k.student.id, s.id); assert.equal(k.topics.length, 11);
  const t = await get('/ml/kt/me/trajectory?days=7&points_per_day=2', s);
  assert.ok(t.times.length <= 15); assert.equal(t.topics.length, 11);
  for (const q of ['days=-1', 'days=0&points_per_day=0', 'days=99999&points_per_day=99']) await get(`/ml/kt/me/trajectory?${q}`, s);
  await fails('GET', '/ml/kt/me/trajectory?days=abc', { token: s.token }, [400, 422]);
});

test('the teacher sees the same numbers', async () => {
  const mine = await get('/ml/kt/me/state', s); const theirs = await get(`/ml/kt/students/${s.id}/state`, a);
  assert.deepEqual(theirs.summary, mine.summary); assert.equal(theirs.overall.knowledge, mine.overall.knowledge);
  assert.equal((await get(`/ml/kt/students/${s.id}/trajectory`, a)).student.id, s.id);
  shape(await get('/ml/health', a), { status: 'string', database: 'object' });
  for (const m of ['kt', 'atrisk', 'reco']) assert.ok((await get(`/ml/${m}/metrics`, a)).trained_at);
});

test('recommendations: limit, levels from the evaluation, no topic twice', async () => {
  for (const limit of [1, 2, 5]) assert.ok((await get(`/ml/reco/me?limit=${limit}`, s)).recommendations.length <= limit);
  const fresh = await student(); // no evaluation: the limit counts too
  assert.equal((await get('/ml/reco/me?limit=2', fresh)).status, 'no_profile');
  assert.equal((await get('/ml/reco/student/102?limit=2', a)).recommendations.length, 2);
  const r = await get('/ml/reco/me?limit=11', s);
  assert.equal(new Set(r.recommendations.map((x) => x.topic_id)).size, r.recommendations.length);
  assert.ok(r.recommendations.every((x) => x.level !== 'strong'));
  const k = Object.fromEntries((await get('/ml/kt/me/state', s)).topics.map((t) => [t.topic_id, t]));
  for (const x of r.recommendations) assert.equal(x.level, k[x.topic_id].level, `topic ${x.topic_id}: ${x.level} here, ${k[x.topic_id].level} on Progress`);
});

test('B1, B2, B4: weak topics first at every limit, the same for the student and the teacher, reasons match the level', async () => {
  // Weak in SQL and Normalization (all wrong), the rest of the evaluation right, some topics never asked.
  const u = await student({ cleared: false });
  const at = await ok('POST', '/assessments/evaluation/start', { token: u.token });
  await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(at.questions, (i) => ![42, 43].includes(at.questions[i].topic_id)) } });
  const state = Object.fromEntries((await get('/ml/kt/me/state', u)).topics.map((t) => [t.topic_id, t]));
  const weak = Object.values(state).filter((t) => t.level === 'weak').map((t) => t.topic_id);
  assert.ok(weak.includes(42) && weak.includes(43), JSON.stringify(weak));
  const full = (await get('/ml/reco/me?limit=10', u)).recommendations;
  const order = { weak: 0, developing: 1, unassessed: 2 };
  assert.deepEqual(full.map((r) => order[r.level]), full.map((r) => order[r.level]).sort(), `levels out of order: ${full.map((r) => r.level)}`);
  assert.deepEqual(full.slice(0, weak.length).map((r) => r.topic_id).sort(), [...weak].sort());
  assert.ok(full.some((r) => r.level === 'unassessed'), 'topics with no evidence are still offered');
  assert.deepEqual(full.map((r) => r.rank), full.map((_, i) => i + 1));
  const said = { weak: /one of your weak topics\.$|starting level here is Weak/, developing: /still developing\.$|starting level here is Developing/, unassessed: /not assessed yet\.$/ };
  for (const r of full) {
    assert.ok(r.topic_name && r.subject_name && Number.isInteger(r.subject_id), JSON.stringify(r));
    assert.equal(r.knowledge, r.level === 'unassessed' ? null : state[r.topic_id].knowledge);
    assert.match(r.reason, said[r.level]);
    if (!r.practised_by) assert.doesNotMatch(r.reason, /similar learners (went|practised|gained|improved)/i);
  }
  for (const limit of [1, 2, 10]) {
    const mine = (await get(`/ml/reco/me?limit=${limit}`, u)).recommendations;
    assert.deepEqual(mine, full.slice(0, limit), `limit ${limit} changed the order`);
    assert.deepEqual((await get(`/ml/reco/student/${u.id}?limit=${limit}`, a)).recommendations, mine, 'the teacher sees another roadmap');
  }
});

// Phase 1 corrections: a student with a full history in one catalogue is moved to another in the test
// database (students cannot edit it in the app). Old topics stay in the history, never in the roadmap.
const OLD = [40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50];
const move = (u, branch, semester) => db().execute('UPDATE users SET branch = ?, semester = ? WHERE id = ?', [branch, semester, u.id]);
const raw = async (u) => (await fetch(`${services().ml}/reco/student/${u.id}?limit=11`)).json();
const current = async () => (await db().execute("SELECT t.id FROM topics t JOIN subjects s ON s.id = t.subject_id WHERE s.branch = 'CV' AND s.semester = 3 ORDER BY t.id"))[0].map((r) => r.id);
const sorted = (l) => [...l].sort((x, y) => x - y);

test('after a semester change: the model still lists old topics, the roadmap and the dashboard list only current ones', async () => {
  const u = await student({ cleared: false });
  const e = await ok('POST', '/assessments/evaluation/start', { token: u.token });
  await ok('POST', `/assessments/${e.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(e.questions, () => false) } });
  for (const id of [42, 43]) {
    const t = await ok('POST', `/assessments/topic/${id}/start`, { token: u.token });
    await ok('POST', `/assessments/${t.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(t.questions, () => false) } });
  }
  const before_ = await raw(u);
  assert.equal(before_.status, 'ok', 'no KNN profile: the test would prove nothing');
  const theirs0 = (await get('/ml/reco/me?limit=10', u)).recommendations.map((r) => r.topic_id);
  assert.ok(theirs0.every((id) => OLD.includes(id)));

  await move(u, 'CV', 3);
  const now = await current();
  const model = (await raw(u)).recommendations.map((r) => r.topic_id);
  console.log(`# model after the change: ${model}; current: ${now}`);
  assert.ok(model.some((id) => OLD.includes(id)), 'the model no longer lists an old topic (see the injected unit cases)');
  for (const limit of [1, 5, 10]) {
    const mine = (await get(`/ml/reco/me?limit=${limit}`, u)).recommendations;
    assert.ok(mine.length === limit && mine.every((r) => now.includes(r.topic_id)), `limit ${limit}: ${mine.map((r) => r.topic_id)}`);
    assert.deepEqual((await get(`/ml/reco/student/${u.id}?limit=${limit}`, a)).recommendations, mine, 'the teacher sees another roadmap');
  }
  const m = await get('/assessments/mastery', u);
  assert.deepEqual(sorted(m.current_topic_ids), now);
  const listed = m.subjects.flatMap((x) => x.topics.map((t) => t.topic_id));
  assert.ok(listed.includes(42) && now.every((id) => listed.includes(id)), 'the history or the new topics are missing');

  // what must keep working for such a student: progress, a direct lesson link, a class test of the new class
  const k = await get('/ml/kt/me/state', u);
  assert.ok(k.topics.some((t) => t.topic_id === 42 && t.answers > 0), 'the knowledge history lost the old topic');
  assert.ok((await get('/ml/kt/me/trajectory', u)).topics.length > 0);
  await get(`/topics/${now[0]}/lesson`, u);
  const direct = await api('GET', '/topics/42/lesson', { token: u.token });
  assert.equal(direct.status, 200, 'the old lesson by its link, as before');
  const ct = await classTest(a, { branch: 'CV', semester: 3 });
  const joined = await ok('POST', `/class-tests/${ct.id}/join`, { token: u.token });
  await ok('POST', `/assessments/${joined.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(joined.questions, (i) => i === 0) } });
  assert.equal((await get(`/admin/class-tests/${ct.id}/results`, a)).rows.find((r) => r.attempt_id === joined.attempt_id).correct, 1, 'a class test of the new class');
  assert.equal((await openResults(ct, u, joined.attempt_id)).correct_count, 1, 'and the student is told the same once the results are open');

  await move(u, 'ISE', 5); // no topics there: an empty catalogue, not a failure
  const none = await get('/ml/reco/me?limit=5', u);
  assert.deepEqual([none.status, none.recommendations, none.catalogue], ['ok', [], { current: 0, strong: 0 }]);
  assert.deepEqual((await get(`/ml/reco/student/${u.id}`, a)).catalogue, { current: 0, strong: 0 });
  assert.deepEqual((await get('/assessments/mastery', u)).current_topic_ids, []);
});

test('after a semester change without a KNN profile: no old topic is offered either', async () => {
  const u = await student({ cleared: false });
  const e = await ok('POST', '/assessments/evaluation/start', { token: u.token });
  await ok('POST', `/assessments/${e.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(e.questions, (i) => (i < 7 ? false : null)) } });
  await move(u, 'CV', 3);
  const r = await get('/ml/reco/me?limit=5', u);
  assert.deepEqual([r.status, r.recommendations.length, r.catalogue], ['no_profile', 0, { current: 10, strong: 0 }]);
  assert.deepEqual(sorted((await get('/assessments/mastery', u)).current_topic_ids), await current());
});

test('Steve after a semester change: only the current topics, an overall figure from those, and an old lesson’s own level', async () => {
  const u = await student({ cleared: false });
  const e = await ok('POST', '/assessments/evaluation/start', { token: u.token });
  await ok('POST', `/assessments/${e.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(e.questions, (i) => ![42, 43].includes(e.questions[i].topic_id)) } });
  const about = async (extra = {}) => (await ok('POST', '/steve/chat', { token: u.token, body: { message: '[[steve-context]]', ...extra } })).reply;
  const list = (text, label) => (text.match(new RegExp(`^${label} topics: (.*)$`, 'm'))?.[1] ?? '').split(', ').filter(Boolean);
  const here = await about();
  assert.ok(list(here, 'Weak').length >= 2 && list(here, 'Strong').length, here);

  await move(u, 'CV', 3);
  const old = (await get('/ml/kt/me/state', u)).topics.filter((t) => t.level !== 'unassessed').map((t) => t.topic_name);
  assert.ok(old.length > 2, 'the old answers are still known');
  assert.equal(await about(), 'no context', 'nothing is known about the new topics yet');
  let brief = await get('/steve/brief?topic_id=51', u);
  assert.deepEqual([brief.topic_level, brief.weak_topics, brief.developing_topics], [brief.topic_level && 'unassessed', [], []]);
  assert.equal((await get('/steve/brief?topic_id=42', u)).topic_level, 'weak', 'an old lesson opened by its link');
  assert.deepEqual((await get('/steve/brief?topic_id=42', u)).weak_topics, []);

  // one topic of the new semester answered: only that one is named, and the overall figure is its own
  const [id] = await current();
  const [ins] = await db().execute("INSERT INTO assessment_attempts (user_id, kind, topic_id, status, total_questions, correct_count, score_pct, completed_at) VALUES (?, 'topic', ?, 'completed', 1, 0, 0, NOW())", [u.id, id]);
  const [[q]] = await db().execute('SELECT id FROM assessment_questions WHERE topic_id = ? ORDER BY id LIMIT 1', [id]);
  await db().execute('INSERT INTO assessment_answers (attempt_id, question_id, topic_id, position, is_correct, partial_score, response, answered_at) VALUES (?, ?, ?, 1, 0, 0, ?, NOW())', [ins.insertId, q.id, id, '"x"']);
  const mine = (await get('/ml/kt/me/state', u)).topics.find((t) => t.topic_id === id);
  assert.equal(mine.level, 'weak');
  const text = await about();
  assert.match(text, new RegExp(`^Overall knowledge: ${Math.floor(mine.knowledge)}/100$`, 'm'));
  assert.deepEqual(['Weak', 'Developing', 'Strong'].map((l) => list(text, l)), [[mine.topic_name], [], []]);
  brief = await get(`/steve/brief?topic_id=${id}`, u);
  assert.deepEqual([brief.topic_level, brief.weak_topics, brief.developing_topics], ['weak', [mine.topic_name], []]);
});

test('at risk: new students read "too new", others a level; the counts leave the new ones out', async () => {
  const old = await student({ ageDays: 8 }); const edge = await student({ ageDays: 6 });
  const c = await get('/ml/atrisk/cohort', a);
  const row = (u) => c.students.find((x) => x.id === u.id);
  assert.equal(row(s)?.level ?? 'too_new', 'too_new'); assert.equal((await get(`/ml/atrisk/students/${edge.id}`, a)).level, 'too_new');
  const o = await get(`/ml/atrisk/students/${old.id}`, a);
  assert.ok(['low', 'elevated', 'high'].includes(o.level)); assert.ok(o.probability >= 0 && o.probability <= 1);
  assert.equal(c.summary.at_risk, c.students.filter((x) => x.at_risk).length);
  assert.ok(c.students.filter((x) => x.too_new).every((x) => x.probability === null && !x.at_risk));
  assert.ok((await get('/ml/atrisk/cohort?include_synthetic=0', a)).students.every((x) => !x.is_synthetic));
});

test('training: started in the background, status shown', async () => {
  const r = await api('POST', '/ml/atrisk/train', { token: a.token });
  assert.equal(r.status, 202, r.text);
  for (let i = 0; i < 40; i++) { if ((await get('/ml/atrisk/train', a)).state === 'done') return; await new Promise((q) => setTimeout(q, 100)); }
  assert.fail('never finished');
});

test('while the ML service sleeps: saved knowledge marked as old, everything else says so clearly', async () => {
  const before_ = await get('/ml/kt/me/state', s);
  await get('/admin/monitor/cohort', a);
  const sv = services();
  const { url, child } = await startApi({ db: dbTarget(), port: await freePort(), mlUrl: `http://127.0.0.1:${await freePort()}`, webUrl: sv.web, smtpPort: sv.smtpPort, name: 'api-ml-down' });
  try {
    const k = await get('/ml/kt/me/state', s, url);
    assert.equal(k.stale, true); assert.deepEqual(k.summary, before_.summary); assert.equal(k.overall.knowledge, before_.overall.knowledge);
    const t = await get(`/ml/kt/students/${s.id}/state`, a, url);
    assert.equal(t.stale, true); assert.deepEqual(t.summary, before_.summary);
    // a class list saved at another time than the student's own state: the list shows what the student's page shows
    const [[row]] = await db().execute('SELECT state FROM kt_state_cache WHERE user_id = 0');
    const list = JSON.parse(row.state); // it may also be from before this student signed up
    list.students = [...list.students.filter((x) => x.id !== s.id), { id: s.id, overall: { knowledge: 12.3, level: 20 }, summary: { strong: 0, developing: 0, weak: 11, unassessed: 0 }, weakest: [] }];
    await db().execute('UPDATE kt_state_cache SET state = ? WHERE user_id = 0', [JSON.stringify(list)]);
    const c = await get('/admin/monitor/cohort', a, url);
    const mine = c.students.find((x) => x.id === s.id);
    assert.deepEqual([mine.knowledge, mine.knowledge_summary, mine.weak_topics], [k.overall.knowledge, k.summary, k.summary.weak]);
    assert.equal(mine.knowledge_level, k.overall.knowledge >= 80 ? 'strong' : k.overall.knowledge >= 62 ? 'developing' : 'weak');
    // evaluated after the last ML answer: still no "Not assessed"
    const x = await student({ cleared: false });
    const e = await ok('POST', '/assessments/evaluation/start', { token: x.token, base: url });
    await ok('POST', `/assessments/${e.attempt_id}/submit`, { token: x.token, base: url, body: { answers: await answersFor(e.questions) } });
    const xs = await get('/ml/kt/me/state', x, url);
    assert.equal(xs.stale, true); assert.ok(xs.summary.strong + xs.summary.developing > 0);
    // nothing known at all
    const n = await student();
    await fails('GET', '/ml/kt/me/state', { token: n.token, base: url }, 503);
    for (const [p, u] of [['/ml/reco/me', s], ['/ml/kt/me/trajectory', s], ['/ml/health', a], ['/ml/atrisk/metrics', a]]) await fails('GET', p, { token: u.token, base: url }, 503);
    // pages that do not need it keep working
    for (const [p, u] of [['/subjects/mine', s], ['/topics/42/lesson', s], ['/personalise/topics/42/profile', s], ['/students/me/videos?topicId=42', s], ['/rewards', s], ['/steve/brief?topic_id=42', s], [`/admin/monitor/students/${s.id}`, a]]) await get(p, u, url);
    const h = await api('GET', '/health', { base: url });
    assert.equal(h.status, 200); assert.equal(h.json.ml.ok, false);
  } finally { await stop(child); }
  const [[{ n }]] = await db().execute('SELECT COUNT(*) AS n FROM kt_state_cache WHERE user_id = ?', [s.id]);
  assert.equal(n, 1); assert.equal((await signIn(s)).status, 200);
});

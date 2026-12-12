// The ML routes behind the API: who sees what, evaluation levels, and what pages get while the ML service sleeps.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, fails, ok, shape } from '../lib/client.mjs';
import { admin, answersFor, closeDb, db, signIn, student } from '../lib/users.mjs';
import { dbTarget } from '../lib/env.mjs';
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
    const c = await get('/admin/monitor/cohort', a, url);
    assert.ok(c.students.some((x) => x.id === s.id));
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

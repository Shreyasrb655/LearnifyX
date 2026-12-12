// Bad input on every route: ids, bodies, paging, oversized and broken requests. The answer must be a
// clear 4xx, never a 500 and never a success that did something.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, fails } from '../lib/client.mjs';
import { admin, closeDb, db, student } from '../lib/users.mjs';
import { routes } from '../inventory.mjs';

const all = (await routes()).map((r) => { const [m, p] = r.split(' '); return { m, p, key: r }; });
const isAdmin = (p) => /^\/api\/(admin\/|personalise\/admin|ml\/(?!(?:kt|reco)\/me(?:\/|$)))/.test(p);
let s; let a;
const token = (r) => (isAdmin(r.p) ? a.token : s.token);
before(async () => { s = await student(); a = await admin(); });
after(closeDb);

const BAD_IDS = ['abc', '1abc', '0', '-1', '1.5', '99999999999999999999', '1%27%20OR%20%271%27%3D%271', 'null'];
// Their id is not a number: sessions use a random hex id.
const TEXT_ID = new Set(['DELETE /api/auth/sessions/:sid']);

test('a malformed id answers 400 or 404 on every route with an id', async () => {
  const problems = [];
  for (const r of all.filter((x) => x.p.includes(':'))) {
    for (const bad of BAD_IDS) {
      const url = r.p.replace('/api', '').replace(/:(\w+)/g, bad);
      const body = r.m === 'GET' || r.m === 'DELETE' ? undefined : {};
      const res = await api(r.m, url, { token: token(r), body });
      if (![400, 404].includes(res.status) && !(TEXT_ID.has(r.key) && res.status === 404)) problems.push(`${r.m} ${url} -> ${res.status} ${res.text.slice(0, 100)}`);
    }
  }
  assert.deepEqual(problems, []);
});

test('a well-formed id that does not exist answers 404 on every route with an id', async () => {
  const good = { // the smallest valid body, so the id is what is refused
    'PUT /api/admin/subjects/:id': { name: 'Nothing here' }, 'PUT /api/admin/topics/:id': { name: 'Nothing here' }, 'PUT /api/admin/resources/:id': { title: 'Nothing here' },
    'PUT /api/admin/quizzes/:id': { title: 'Nothing here' }, 'PUT /api/admin/questions/:id': { question_text: 'Nothing here?' }, 'PATCH /api/admin/videos/:id': { approved: true },
    'POST /api/admin/live-tests/:attemptId/add-time': { minutes: 5 }, 'POST /api/assessments/:attemptId/submit': { answers: [] }, 'POST /api/quizzes/:id/submit': { attemptId: 999999999, answers: [] },
    'POST /api/students/me/videos/:id/feedback': { helpful: true }, 'POST /api/students/me/videos/:id/check': { answers: [] },
    'PUT /api/personalise/topics/:topicId/approach': { approach: 'story' },
    'POST /api/personalise/topics/:topicId/missions': { approach: 'story', chapter_id: 'c', mission_id: 'm', outcome: 'completed' },
    'POST /api/personalise/topics/:topicId/misconceptions': { misconception_id: 'sql.where_having', mission_id: 'm', approach: 'story', event: 'fired' },
    'PUT /api/admin/class-tests/:id': { title: 'Nothing here', subject_id: 410, topic_ids: [42], task_count: 1, duration_minutes: 10, starts_at: new Date(Date.now() + 864e5).toISOString(), branch: 'ISE', semester: 4 },
  };
  const problems = [];
  for (const r of all.filter((x) => x.p.includes(':'))) {
    const url = r.p.replace('/api', '').replace(/:(\w+)/g, '999999999');
    const res = await api(r.m, url, { token: token(r), body: r.m === 'GET' || r.m === 'DELETE' ? undefined : good[r.key] ?? {} });
    if (res.status !== 404) problems.push(`${r.m} ${url} -> ${res.status} ${res.text.slice(0, 120)}`);
  }
  assert.deepEqual(problems, []);
});

test('wrong types and missing fields in a body never cause a server error', async () => {
  const bodies = [{}, [], { answers: 'x', message: 5, title: {}, name: [], email: {}, password: { a: 1 }, minutes: 'x', topic_id: {}, subject_id: [], enabled: 'maybe', skin_key: 7, approach: 3, starts_at: {}, topic_ids: 'x', body: { x: 1 }, question_id: 'x', url: 9, topicId: {}, attemptId: {}, token: {}, newPassword: {}, misconception_id: {}, mission_id: {}, chapter_id: {}, outcome: {}, event: {}, revision: {}, helpful: 'x', history: 'x', branch: {}, semester: {}, usn: {}, first_name: {}, last_name: {}, age: {}, role: {}, bio: {}, level: {}, kind: {} },
    { answers: [null, 1, 'x', { question_id: {} }], topic_ids: [null, {}], history: [null, 4], messages: [1] }];
  const skip = new Set(['POST /api/auth/logout', 'POST /api/auth/sessions/logout-others']);
  const problems = [];
  for (const r of all.filter((x) => ['POST', 'PUT', 'PATCH'].includes(x.m) && !skip.has(x.key) && x.key !== 'POST /api/ml/atrisk/train')) {
    const real = { ':attemptId': '1', ':topicId': '42', ':studentId': '101', ':id': /videos/.test(r.p) ? String((await aVideo())) : '1' };
    const url = r.p.replace('/api', '').replace(/:(\w+)/g, (m) => real[m] ?? '1');
    if (r.p === '/api/admin/students/:id/reset-device') continue;
    for (const body of bodies) {
      const res = await api(r.m, url, { token: token(r), body });
      if (res.status >= 500) problems.push(`${r.m} ${url} ${JSON.stringify(body).slice(0, 60)} -> ${res.status}`);
    }
  }
  assert.deepEqual(problems, []);
});
let videoId;
const aVideo = async () => (videoId ??= (await db().query('SELECT id FROM videos ORDER BY id LIMIT 1'))[0][0].id);

test('broken JSON, a body over the limit and a broken URL are the caller’s error', async () => {
  await fails('POST', '/auth/login', { raw: '{"email": ' }, 400, /JSON/i);
  await fails('POST', '/auth/login', { raw: JSON.stringify({ email: 'a'.repeat(11 * 1024 * 1024) }) }, 413, /large/i);
  await fails('GET', '/topics/%E0%A4%A', { token: s.token }, 400);
});

test('paging: page 0, negative, huge, text and absurd limits give a sane page', async () => {
  for (const [route, key] of [['/admin/students', 'students'], ['/admin/resources', null], ['/quizzes/history', 'data']]) {
    const t = route.startsWith('/admin') ? a.token : s.token;
    for (const q of ['page=0', 'page=-3', 'page=999999', 'page=abc', 'limit=0', 'limit=-5', 'limit=abc', 'limit=1000000', 'page=1.5&limit=2.5', 'page=99999999999999999999']) {
      const r = await api('GET', `${route}?${q}`, { token: t });
      assert.equal(r.status, 200, `${route}?${q}: ${r.status} ${r.text.slice(0, 120)}`);
      const rows = key ? r.json.data[key] : r.json.data;
      assert.ok(Array.isArray(rows), `${route}?${q}: no list`);
      const p = r.json.data.pagination ?? (key === 'data' ? r.json.data : null);
      if (p) {
        assert.ok(Number.isInteger(p.page) && p.page >= 1, `${route}?${q}: page ${p.page}`);
        assert.ok(Number.isInteger(p.limit) && p.limit >= 1 && p.limit <= 500, `${route}?${q}: limit ${p.limit}`);
        if ('totalPages' in p) assert.ok(Number.isInteger(p.totalPages) && p.totalPages >= 0, `${route}?${q}: totalPages ${p.totalPages}`);
        assert.ok(rows.length <= p.limit);
      }
    }
  }
  const trends = await api('GET', '/performance/trends?limit=-4', { token: s.token });
  assert.equal(trends.status, 200);
});

test('paging: pages do not overlap and together hold everyone', async () => {
  const seen = new Set(); let page = 1; let total;
  for (;;) {
    const d = (await api('GET', `/admin/students?page=${page}&limit=7`, { token: a.token })).json.data;
    total = d.pagination.total;
    for (const x of d.students) { assert.ok(!seen.has(x.id), `student ${x.id} is on two pages`); seen.add(x.id); }
    if (page >= d.pagination.totalPages) break;
    page += 1;
  }
  assert.equal(seen.size, total);
});

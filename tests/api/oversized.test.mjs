// One student can never hold up everybody: lists of empty objects, deep nesting, endless texts and numbers in every
// field a student can send are refused or answered quickly, and the server keeps answering others meanwhile.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, ok } from '../lib/client.mjs';
import { allRight, closeDb, db, student } from '../lib/users.mjs';
import { ask, closeSockets, connect } from '../lib/live.mjs';

let u; let at; let quiz; let video;
before(async () => {
  u = await student();
  at = await ok('POST', '/assessments/topic/42/start', { token: u.token });
  [[quiz]] = await db().query('SELECT id FROM quizzes ORDER BY id LIMIT 1');
  [[video]] = await db().query('SELECT id FROM videos ORDER BY id LIMIT 1');
});
after(async () => { closeSockets(); await closeDb(); });

const list = (el, n) => `[${Array(n).fill(el).join(',')}]`;
// Each stays under the 1 MB a request may have; the last one is over it.
const HOSTILE = {
  'empty objects': list('{}', 300000), objects: list('{"question_id":1,"role":"user","text":"a","selected_option":"A"}', 15000), numbers: list('1', 450000),
  deep: `${'['.repeat(400000)}${']'.repeat(400000)}`, text: JSON.stringify('a@'.repeat(450000)), semicolons: JSON.stringify(`${';'.repeat(900000)}x`), 'too much': JSON.stringify('x'.repeat(2000000)),
};
const GOOD = { message: 'hi', history: [], approach: 'discovery', outcome: 'completed', misconception_id: 'x', event: 'fired', email: 'a@b.co', password: 'Test@12345', question_id: 1, attempt_id: 1, answers: [], context: 'x', topic_id: 42 };
const FIELDS = () => ({
  [`POST /assessments/${at.attempt_id}/submit`]: ['answers', 'use_saved'], [`POST /quizzes/${quiz.id}/submit`]: ['answers'],
  'POST /steve/chat': ['history', 'message'], 'POST /steve/hint': ['message'],
  'POST /personalise/topics/42/missions': ['mission_id', 'duration_ms'], 'POST /personalise/topics/42/misconceptions': ['misconception_id'], 'PUT /personalise/topics/42/approach': ['approach'],
  [`POST /students/me/videos/${video.id}/feedback`]: ['context', 'seconds'], [`POST /students/me/videos/${video.id}/check`]: ['answers'],
  'PUT /students/profile': ['interests'], 'POST /auth/login': ['email', 'password'], 'POST /auth/forgot-password': ['email'],
});

test('every route a student can reach, with hostile lists and texts in its fields', async () => {
  let stop = false; let longest = 0;
  const others = (async () => { while (!stop) { const t = performance.now(); await api('GET', '/health/live'); longest = Math.max(longest, performance.now() - t); await new Promise((r) => setTimeout(r, 15)); } })();
  const slow = [];
  for (const [route, fields] of Object.entries(FIELDS())) {
    const [method, path] = route.split(' ');
    for (const f of fields) for (const [kind, value] of Object.entries(HOSTILE)) {
      if (/steve/.test(path) && !['empty objects', 'objects', 'deep', 'too much'].includes(kind)) continue; // a text is cut to 2,000 characters before Steve sees it
      const rest = { ...GOOD }; delete rest[f];
      const r = await api(method, path, { token: u.token, raw: `${JSON.stringify(rest).slice(0, -1)},"${f}":${value}}` });
      if (r.ms > 3000 || r.status >= 500) slow.push(`${route} ${f} = ${kind}: ${r.status} in ${Math.round(r.ms)} ms`);
      if (kind === 'too much') assert.equal(r.status, 413, `${route} ${f}`);
      assert.ok(r.text.length < 100000, `${route} ${f} = ${kind}: a reply of ${r.text.length} characters`);
    }
  }
  stop = true; await others;
  assert.deepEqual(slow, []);
  assert.ok(longest < 3000, `another request waited ${Math.round(longest)} ms`);
});

test('hostile live answers are refused too, and the honest hand-in still works', async () => {
  const sock = await connect(u.token);
  const send = (response) => ask(sock, 'test:answer', { attemptId: at.attempt_id, questionId: at.questions[0].question_id, index: 0, response });
  for (const kind of ['empty objects', 'numbers', 'text']) {
    const t = performance.now(); const r = await send(JSON.parse(HOSTILE[kind]));
    assert.equal(r.ok, false, kind); assert.match(r.message, /One of your answers/); assert.ok(performance.now() - t < 3000, kind);
  }
  const t = performance.now();
  assert.equal((await send({ task: 'sql_query', sql: `${';'.repeat(90000)}x` })).ok, true);
  assert.ok(performance.now() - t < 1500, `the query check took ${Math.round(performance.now() - t)} ms`);
  const res = await ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: await allRight(at.questions) } });
  assert.equal(res.overall_pct, 100);
});

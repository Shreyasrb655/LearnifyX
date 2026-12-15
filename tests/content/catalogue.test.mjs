// Evaluation items, prompts, videos and hidden topics.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { api, ok } from '../lib/client.mjs';
import { admin, closeDb, db, student } from '../lib/users.mjs';
import { BACKEND } from '../lib/env.mjs';
import { LEANS_ON } from '../lib/prompts.mjs';

const content = (f) => JSON.parse(fs.readFileSync(path.join(BACKEND, 'scripts/content', f), 'utf8'));
let a;
before(async () => { a = await admin(); });
after(closeDb);

test('every evaluation item belongs to a real topic of a real subject, and every topic it covers has one', async () => {
  const [rows] = await db().query('SELECT q.id, q.topic_id, t.id AS t, s.id AS s FROM assessment_questions q LEFT JOIN topics t ON t.id = q.topic_id LEFT JOIN subjects s ON s.id = t.subject_id WHERE q.is_evaluation = 1 AND q.is_active = 1');
  assert.ok(rows.length >= 11);
  for (const r of rows) assert.ok(r.t && r.s, `evaluation item ${r.id} points at topic ${r.topic_id}`);
  const x = await student({ cleared: false });
  const e = await ok('POST', '/assessments/evaluation/start', { token: x.token });
  const topics = new Set(rows.map((r) => r.topic_id));
  for (const q of e.questions) assert.ok(topics.has(q.topic_id ?? rows.find((r) => r.id === q.question_id)?.topic_id), `served item ${q.question_id}`);
});

test('every active question can be read on its own', async () => {
  const [rows] = await db().query('SELECT id, prompt, presentation FROM assessment_questions WHERE is_active = 1');
  const bad = rows.filter((r) => !/^[A-Z0-9"'(]/.test(r.prompt.trim()) || LEANS_ON.test(r.prompt));
  assert.deepEqual(bad.map((r) => `${r.id}: ${r.prompt.slice(0, 60)}`), []);
});

test('every video in the catalogue has a level, pace and style and a well-formed YouTube id', async () => {
  const { videos } = content('videos_ise4.json');
  const [db_] = await db().query('SELECT id, topic_id, youtube_id, level, pace, kind FROM videos');
  for (const v of [...videos, ...db_]) {
    assert.match(v.youtube_id, /^[A-Za-z0-9_-]{11}$/, JSON.stringify(v));
    assert.ok(['basic', 'intermediate', 'advanced'].includes(v.level), `${v.youtube_id} level ${v.level}`);
    assert.ok(['slow', 'normal', 'dense'].includes(v.pace), `${v.youtube_id} pace ${v.pace}`);
    assert.ok(['explainer', 'worked_example', 'deep_dive', 'recap', 'motivation'].includes(v.kind), `${v.youtube_id} style ${v.kind}`);
  }
  assert.equal(db_.length, videos.length);
  const keys = videos.map((v) => `${v.topic_id}/${v.youtube_id}`); assert.equal(new Set(keys).size, keys.length, 'a video is listed twice for a topic');
  const [topics] = await db().query('SELECT id FROM topics'); const ids = new Set(topics.map((t) => t.id));
  for (const v of videos) assert.ok(ids.has(v.topic_id), `${v.youtube_id}: topic ${v.topic_id}`);
});

test('a topic without verified tasks has no topic test, no class test and no evaluation items', async () => {
  const [hidden] = await db().query('SELECT t.id FROM topics t WHERE NOT EXISTS (SELECT 1 FROM assessment_questions q WHERE q.topic_id = t.id AND q.task_verified = 1 AND q.is_active = 1 AND q.is_evaluation = 0)');
  assert.ok(hidden.length > 0);
  const x = await student();
  for (const { id } of hidden) {
    const r = await api('POST', `/assessments/topic/${id}/start`, { token: x.token, body: { pool: 'visual' } });
    assert.ok([400, 404].includes(r.status), `topic ${id}: ${r.status}`);
  }
  const [[{ n }]] = await db().query('SELECT COUNT(*) AS n FROM assessment_attempts WHERE user_id = ?', [x.id]);
  assert.equal(n, 0);
  const opts = await ok('GET', '/admin/class-tests/options', { token: a.token });
  const offered = opts.subjects.flatMap((s) => s.topics.map((t) => t.id));
  assert.ok(offered.length > 0); for (const { id } of hidden) assert.ok(!offered.includes(id), `class tests offer hidden topic ${id}`);
});

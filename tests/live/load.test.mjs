// A light load test: 30 students take one class test at the same time while a teacher watches.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { api, ok } from '../lib/client.mjs';
import { RUN_DIR } from '../lib/env.mjs';
import { admin, answersFor, closeDb, student } from '../lib/users.mjs';
import { ask, classTest, closeSockets, connect, until } from '../lib/live.mjs';

const N = 30;
after(async () => { closeSockets(); await closeDb(); });
const class_ = async (over) => { const out = []; for (let i = 0; i < N; i += 10) out.push(...await Promise.all(Array.from({ length: 10 }, () => student(over)))); return out; };
const p95 = (l) => Math.round([...l].sort((x, y) => x - y)[Math.ceil(l.length * 0.95) - 1]);

test(`${N} students at once: no errors, the monitor is right, quick enough`, async (t) => {
  const a = await admin();
  const users = await class_();
  const ct = await classTest(a);
  const monitor = await connect(a.token);
  await ask(monitor, 'monitor:join', {});
  const times = { join: [], answer: [], submit: [] };
  const call = async (kind, ...args) => { const r = await api(...args); times[kind].push(r.ms); assert.ok(r.status < 300, `${kind}: ${r.status} ${r.text.slice(0, 200)}`); return r.json.data; };
  const score = await Promise.all(users.map(async (u, n) => {
    const at = await call('join', 'POST', `/class-tests/${ct.id}/join`, { token: u.token });
    const s = await connect(u.token);
    assert.equal((await ask(s, 'test:join', { attemptId: at.attempt_id })).ok, true);
    const answers = await answersFor(at.questions, (i) => i < n % 5); // 0 to 4 right
    for (const [i, x] of answers.entries()) {
      const started = performance.now();
      const r = await ask(s, 'test:answer', { attemptId: at.attempt_id, questionId: x.question_id, index: i, response: x.response });
      times.answer.push(performance.now() - started);
      assert.equal(r.ok, true, r.message);
    }
    const res = await call('submit', 'POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers } });
    assert.equal(res.correct_count, n % 5);
    return [at.attempt_id, res.overall_pct];
  }));
  for (const [id, pct] of score) {
    const { card } = await until(monitor, 'live:card', (p) => p.card.attempt_id === id && p.card.status === 'submitted');
    assert.equal(card.final_score, pct); assert.equal(card.answered, 4);
  }
  const { cards } = await ok('GET', '/admin/live-tests', { token: a.token });
  assert.equal(cards.filter((c) => c.class_test_id === ct.id && c.status === 'submitted').length, N);
  const out = { students: N, p95_ms: Object.fromEntries(Object.entries(times).map(([k, v]) => [k, p95(v)])) };
  fs.writeFileSync(path.join(RUN_DIR, 'load.json'), JSON.stringify(out));
  t.diagnostic(`p95: ${JSON.stringify(out.p95_ms)} ms`);
  for (const [k, v] of Object.entries(out.p95_ms)) assert.ok(v < 5000, `${k} p95 is ${v} ms`);
});

test(`first day: ${N} students start and hand in the evaluation at the same moment`, async () => {
  const users = await class_({ cleared: false });
  const res = await Promise.all(users.map(async (u) => {
    const at = await ok('POST', '/assessments/evaluation/start', { token: u.token });
    return ok('POST', `/assessments/${at.attempt_id}/submit`, { token: u.token, body: { answers: await answersFor(at.questions, (i) => i % 2 === 0) } });
  }));
  assert.ok(res.every((r) => r.xp_awarded === 50 && r.newly_earned_badges.length === 1));
});

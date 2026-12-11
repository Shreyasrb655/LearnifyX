// logic-fixes end to end (REST, in-process app on its own port). Creates throwaway users lf_*@test.local
// (audience ISE semester 4 for the evaluation, ISE semester 6 for class tests) and deletes them at the end.
//   node scripts/test_logic_fixes.mjs
import http from 'node:http';
import assert from 'node:assert/strict';
import dotenv from 'dotenv';
dotenv.config({ quiet: true });
const { default: pool } = await import('../src/config/database.js');
const MODE = 'ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';
pool.pool.on('connection', (c) => c.query(`SET SESSION sql_mode = '${MODE}'`));
const { default: app } = await import('../src/app.js');
const server = http.createServer(app);
await new Promise((r) => server.listen(Number(process.env.PORT_X || 5141), r));
const API = `http://localhost:${server.address().port}/api`;
const call = async (m, p, { token, body, headers } = {}) => {
  const r = await fetch(API + p, { method: m, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await r.json(); } catch { /* empty */ } return { status: r.status, json };
};
const made = []; const tests = [];
let passed = 0; const ok = (m) => { passed++; console.log(`  ✓ ${m}`); };
const reg = async (tag, semester = 6, cleared = true) => {
  const st = Date.now(); const email = `lf_${st}_${tag}@test.local`;
  const r = await call('POST', '/auth/register', { body: { first_name: 'Logic', last_name: tag, email, password: 'Test@12345', age: 20, usn: `LF${String(st).slice(-7)}${tag}`, branch: 'ISE', semester } });
  assert.equal(r.status, 201, JSON.stringify(r.json)); made.push(r.json.data.user.id);
  if (cleared) await pool.execute("UPDATE users SET evaluation_cleared_at = NOW(), evaluation_cleared_by = 'script' WHERE id = ?", [r.json.data.user.id]);
  return { id: r.json.data.user.id, email, token: r.json.data.token };
};
const J = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
/** The right response for a served task, from the stored key (the test's stand-in for a student who solves it). */
async function solve(questionId) {
  const [[q]] = await pool.execute('SELECT qtype, correct, presentation FROM assessment_questions WHERE id = ?', [questionId]);
  const key = J(q.correct);
  if (q.qtype !== 'task') return key.value !== undefined ? key.value : key;
  const kind = J(q.presentation).task;
  return { task: kind, ...({ agent_run: { actions: key.actions }, search_order: { expand: key.expand, path: key.path }, normalise: { tables: key.tables }, sql_query: { sql: key.sql } })[kind] };
}
/** A partly right response: the first half of the steps, then stop. */
function half(r) {
  if (r.task === 'agent_run') return { ...r, actions: r.actions.slice(0, Math.ceil(r.actions.length / 2)) };
  if (r.task === 'search_order') return { ...r, expand: r.expand.slice(0, 2), path: [] };
  if (r.task === 'normalise') return { ...r, tables: [r.tables[0], [...new Set(r.tables.slice(1).flat())]] };
  return { ...r, sql: 'SELECT 1' };
}

const run = { classTests: true, evaluation: !process.env.SKIP_EVAL };
try {
  const adm = await reg('adm'); await pool.execute("UPDATE users SET role = 'ADMIN' WHERE id = ?", [adm.id]);
  const admin = (await call('POST', '/auth/login', { body: { email: adm.email, password: 'Test@12345' } })).json.data.token;

  // ---- class tests ----
  const opts = (await call('GET', '/admin/class-tests/options', { token: admin })).json.data;
  const names = opts.subjects.flatMap((s) => s.topics.map((t) => t.name)).sort();
  assert.deepEqual(names, ['Intelligent Agents', 'Normalization', 'Problem Solving and Search', 'SQL and Relational Algebra']);
  ok('picker lists exactly the four built topics');
  const newTest = async (subject, taskCount, title) => {
    const c = await call('POST', '/admin/class-tests', { token: admin, body: { title, subject_id: subject.id, topic_ids: subject.topics.map((t) => t.id), task_count: taskCount, starts_at: new Date(Date.now() + 3600e3).toISOString(), branch: 'ISE', semester: 6 } });
    assert.equal(c.status, 201, JSON.stringify(c.json)); tests.push(c.json.data.id);
    assert.equal(c.json.data.duration_minutes, taskCount * 2);
    await pool.execute('UPDATE class_tests SET starts_at = ? WHERE id = ?', [new Date(Date.now() - 5000), c.json.data.id]);
    return c.json.data.id;
  };
  const hidden = await call('POST', '/admin/class-tests', { token: admin, body: { title: 'hidden topic', subject_id: opts.subjects[0].id, topic_ids: [40], task_count: 1, starts_at: new Date(Date.now() + 3600e3).toISOString(), branch: 'ISE', semester: 6 } });
  assert.equal(hidden.status, 400); ok('a hidden topic is refused');

  const kinds = new Set();
  for (const subject of opts.subjects) {
    const total = subject.topics.reduce((n, t) => n + t.tasks, 0);
    const id = await newTest(subject, total, `lf full ${subject.id} ${Date.now()}`);
    const [A, B, C, D] = [await reg(`a${subject.id}`), await reg(`b${subject.id}`), await reg(`c${subject.id}`), await reg(`d${subject.id}`)];
    const take = async (s, answer) => {
      const j = await call('POST', `/class-tests/${id}/join`, { token: s.token });
      assert.equal(j.status, 201, JSON.stringify(j.json));
      assert.equal(j.json.data.questions.length, total);
      assert.ok(j.json.data.questions.every((q) => q.qtype === 'task' && !('correct' in q)), 'only tasks are served, with no key');
      const answers = [];
      for (const q of j.json.data.questions) { kinds.add(q.presentation.task); const r = await answer(q.question_id); if (r !== undefined) answers.push({ question_id: q.question_id, response: r }); }
      const sub = await call('POST', `/assessments/${j.json.data.attempt_id}/submit`, { token: s.token, body: { answers } });
      assert.equal(sub.status, 200, JSON.stringify(sub.json));
      return { sub: sub.json.data, order: j.json.data.questions.map((q) => q.question_id), attempt: j.json.data.attempt_id };
    };
    const before = (await pool.execute('SELECT COUNT(*) AS n FROM topic_mastery WHERE user_id IN (?, ?, ?, ?)', [A.id, B.id, C.id, D.id]))[0][0].n;
    const a = await take(A, solve);
    assert.equal(a.sub.overall_pct, 100); ok(`${subject.name}: every task solved correctly -> 100%`);
    const b = await take(B, async (q) => half(await solve(q)));
    assert.ok(b.sub.overall_pct > 0 && b.sub.overall_pct < 100, `partial ${b.sub.overall_pct}`); ok(`${subject.name}: half-done answers -> partial marks (${b.sub.overall_pct}%)`);
    const c = await take(C, async () => ({ task: 'agent_run', actions: [] }));
    assert.equal(c.sub.overall_pct, 0); assert.equal(c.sub.answered_count, 0); ok(`${subject.name}: untouched tasks -> 0 answered, 0%`);
    const d = await take(D, async () => undefined);
    assert.equal(d.sub.answered_count, 0); assert.equal(d.sub.overall_pct, 0); ok(`${subject.name}: empty submit -> 0 answered`);
    const after = (await pool.execute('SELECT COUNT(*) AS n FROM topic_mastery WHERE user_id IN (?, ?, ?, ?)', [A.id, B.id, C.id, D.id]))[0][0].n;
    assert.equal(after, before); ok(`${subject.name}: class test leaves knowledge unchanged`);
    assert.deepEqual([...a.order].sort(), [...b.order].sort());
    const res = (await call('GET', `/admin/class-tests/${id}/results`, { token: admin })).json.data;
    assert.equal(res.rows.find((r) => r.student.id === D.id).answered, 0);
    const tr = await call('GET', `/admin/class-tests/${id}/attempts/${b.attempt}/trace`, { token: admin });
    assert.equal(tr.status, 200, JSON.stringify(tr.json)); assert.ok(tr.json.data.tasks.every((t) => t.rubric?.steps.length)); ok(`${subject.name}: teacher trace has step rubrics`);
  }
  assert.deepEqual([...kinds].sort(), ['agent_run', 'normalise', 'search_order', 'sql_query']); ok('all four task kinds were solved');

  if (run.evaluation && process.env.EVAL_PART) await (await import(process.env.EVAL_PART)).default({ call, reg, solve, ok, pool, admin });
  console.log(`\nALL OK (${passed} checks)`);
} catch (e) { console.error('FAIL', e); process.exitCode = 1; }
finally {
  if (tests.length) await pool.query('DELETE FROM class_tests WHERE id IN (?)', [tests]);
  if (made.length) await pool.query("DELETE FROM users WHERE id IN (?) AND email LIKE 'lf\\_%@test.local'", [made]);
  console.log(`  cleaned up ${made.length} users, ${tests.length} class tests`);
  server.close(); await pool.end(); setTimeout(() => process.exit(), 300);
}

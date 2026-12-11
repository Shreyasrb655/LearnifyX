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

  // ---- Part 2: evaluation evidence rules ----
  const S = await reg('eval', 4, false);
  const gated = async () => (await call('GET', '/assessments/mastery', { token: S.token }));
  let g = await gated();
  assert.equal(g.status, 403); assert.equal(g.json.code, 'EVALUATION_REQUIRED'); ok('new student is gated');
  const startEval = async (s = S) => { const r = await call('POST', '/assessments/evaluation/start', { token: s.token }); assert.ok(r.status < 300, JSON.stringify(r.json)); return r.json.data; };
  const submitEval = async (at, ids, s = S) => {
    const answers = [];
    for (const id of ids) answers.push({ question_id: id, response: await solve(id) });
    const r = await call('POST', `/assessments/${at.attempt_id}/submit`, { token: s.token, body: { answers } });
    assert.equal(r.status, 200, JSON.stringify(r.json)); return r.json.data;
  };
  const xp = async () => { const r = (await call('GET', '/rewards', { token: S.token })).json.data; return { xp: r.xp, badges: r.badges.filter((b) => b.earned).length, streak: r.current_streak }; };
  let at = await startEval();
  const M = at.questions.length; const need = Math.ceil(M * 0.6);
  assert.equal(M, 11);
  assert.ok(at.questions.every((q) => q.presentation && !('correct' in q)));
  assert.equal(at.questions.filter((q) => q.qtype === 'task').length, 8); ok(`evaluation is ${M} interactive items (8 tasks, 3 scene)`);
  const before = await xp();
  let r = await submitEval(at, []);
  assert.equal(r.accepted, false); assert.equal(r.needed_count, need);
  assert.equal(r.message, `Answer at least ${need} of ${M} so Steve can personalise your lessons`); ok(`0 answered -> not accepted ("${r.message}")`);
  assert.equal((await gated()).status, 403); ok('gate stays locked');
  assert.deepEqual(await xp(), before); ok('no XP, badge or streak');
  const [[tm0]] = await pool.execute('SELECT COUNT(*) AS n FROM topic_mastery WHERE user_id = ?', [S.id]);
  assert.equal(Number(tm0.n), 0); ok('no knowledge written');
  const again = (await call('GET', `/assessments/${at.attempt_id}`, { token: S.token })).json.data;
  assert.equal(again.accepted, false);
  const tasksFirst = (a) => [...a.questions].sort((x, y) => (x.qtype === 'task' ? 0 : 1) - (y.qtype === 'task' ? 0 : 1) || x.topic_id - y.topic_id).map((q) => q.question_id);
  at = await startEval();
  assert.notEqual(at.attempt_id, again.attempt_id); ok('retake allowed');
  r = await submitEval(at, tasksFirst(at).slice(0, need - 1));
  assert.equal(r.accepted, false); assert.equal((await gated()).status, 403); ok(`${need - 1} of ${M} -> not accepted`);
  at = await startEval();
  r = await call('POST', `/admin/live-tests/${at.attempt_id}/end`, { token: admin });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal((await call('GET', `/assessments/${at.attempt_id}`, { token: S.token })).json.data.accepted, false);
  assert.equal((await gated()).status, 403); ok('teacher ending an empty evaluation -> not accepted either');
  at = await startEval();
  const answeredIds = tasksFirst(at).slice(0, need);
  const answeredTopics = new Set(at.questions.filter((q) => answeredIds.includes(q.question_id)).map((q) => q.topic_id));
  const skipped = [...new Set(at.questions.map((q) => q.topic_id))].filter((id) => !answeredTopics.has(id));
  r = await submitEval(at, answeredIds);
  assert.notEqual(r.accepted, false); assert.ok(r.xp_awarded >= 0);
  assert.equal((await gated()).status, 200); ok(`${need} of ${M} -> accepted, gate open`);
  assert.ok(skipped.length > 0);
  assert.ok(r.topics.filter((t) => skipped.includes(t.topic_id)).every((t) => t.skipped && t.state === 'unassessed'));
  const [tm] = await pool.query('SELECT topic_id FROM topic_mastery WHERE user_id = ? AND topic_id IN (?)', [S.id, skipped]);
  assert.equal(tm.length, 0);
  const [[nul]] = await pool.execute('SELECT SUM(response IS NULL AND is_correct IS NOT NULL) AS bad, SUM(response IS NULL) AS blank FROM assessment_answers WHERE attempt_id = ?', [at.attempt_id]);
  assert.equal(Number(nul.bad), 0); assert.equal(Number(nul.blank), M - need); ok(`skipped topics (${skipped.join(', ')}) stay unassessed; unanswered tasks are not KT evidence`);
  // Final pass A2: the result, the dashboard knowledge (KT state), the roadmap and the lesson profile agree.
  const scored = r.topics.filter((t) => !t.skipped);
  for (const t of scored) {
    const want = t.answered === 1 ? (t.correct ? 70 : 35) : t.correct === t.answered ? 80 : null;
    if (want !== null) assert.equal(t.start.knowledge, want, `${t.name}: ${t.correct}/${t.answered} -> ${t.start.knowledge}`);
    assert.ok(Number.isInteger(t.count) && Number.isInteger(t.correct));
  }
  const again2 = (await call('GET', `/assessments/${at.attempt_id}`, { token: S.token })).json.data;
  assert.deepEqual(again2.topics.filter((t) => !t.skipped).map((t) => [t.topic_id, t.start, t.correct, t.count]), scored.map((t) => [t.topic_id, t.start, t.correct, t.count]));
  ok('result: "x/y correct" and a starting level per topic (80 for 2/2, 70 for 1/1), the same when reopened');
  const roadmap = (await gated()).json.data.subjects.flatMap((x) => x.topics);
  for (const t of scored) assert.equal(roadmap.find((x) => x.topic_id === t.topic_id).starting_level, t.start.level);
  const kt = await call('GET', '/ml/kt/me/state', { token: S.token });
  if (kt.status === 200) {
    for (const t of scored) {
      const k = kt.json.data.topics.find((x) => x.topic_id === t.topic_id);
      assert.deepEqual([k.knowledge, k.level, k.source], [t.start.knowledge, t.start.level, 'evaluation'], t.name);
    }
    for (const id of skipped) assert.equal(kt.json.data.topics.find((x) => x.topic_id === id)?.level ?? 'unassessed', 'unassessed');
    const p1 = (await call('GET', `/personalise/topics/${scored[0].topic_id}/profile`, { token: S.token })).json.data;
    assert.match(JSON.stringify(p1), new RegExp(`"score":${scored[0].start.knowledge}\\b`));
    ok('dashboard knowledge, roadmap and lesson profile show the same starting level; skipped topics read Not assessed');
    // Final pass A3: with the ML service down, the last saved state comes back marked stale, same levels.
    const { ktStateOrFallback, fallbackKtState } = await import('../src/services/ktStateStore.js');
    const down = () => { const e = new Error('down'); e.statusCode = 503; throw e; };
    const asleep = await ktStateOrFallback(S.id, down);
    assert.equal(asleep.stale, true);
    for (const t of kt.json.data.topics) {
      const a2 = asleep.topics.find((x) => x.topic_id === t.topic_id);
      assert.deepEqual([a2.knowledge, a2.level], [t.knowledge, t.level], t.topic_name);
    }
    await pool.execute('DELETE FROM kt_state_cache WHERE user_id = ?', [S.id]);
    const fromEval = await fallbackKtState(S.id);
    assert.deepEqual(fromEval.topics.map((t) => [t.topic_id, t.knowledge, t.level]).sort(), scored.map((t) => [t.topic_id, t.start.knowledge, t.start.level]).sort());
    const N = await reg('none', 4, false);
    await assert.rejects(ktStateOrFallback(N.id, down), (e) => e.statusCode === 503);
    ok('ML service asleep: last saved knowledge (or the evaluation\'s) marked "updating"; no evidence -> still unavailable (Not assessed)');
  } else console.log(`  - ML service not running (${kt.status}): dashboard knowledge check skipped`);
  const prof = await call('GET', `/personalise/topics/${skipped[0]}/profile`, { token: S.token });
  assert.equal(prof.status, 200, JSON.stringify(prof.json));
  assert.match(JSON.stringify(prof.json.data), /not assessed yet/); ok('approach selector says "not assessed yet" for a skipped topic');

  // ---- topic tests are interactive only ----
  const tt = await call('POST', '/assessments/topic/45/start', { token: S.token, body: { pool: 'standard' } });
  assert.ok(tt.status < 300, JSON.stringify(tt.json));
  assert.ok(tt.json.data.questions.length >= 2 && tt.json.data.questions.every((q) => q.qtype === 'task')); ok('topic test serves only tasks, even when asked for the text pool');
  for (const id of [40, 41, 44, 47, 48, 49, 50]) {
    const h = await call('POST', `/assessments/topic/${id}/start`, { token: S.token, body: { pool: 'visual' } });
    assert.equal(h.status, 404, `topic ${id} -> ${h.status}`);
  }
  ok('the seven other topics have no topic test');
  // ---- Part 3.2: one device per student ----
  const REFUSED = 'This account is registered to another device. Ask your teacher to reset it.';
  const A_ID = 'a'.repeat(40); const B_ID = 'b'.repeat(40);
  const W = await reg('dev', 6, true);
  await pool.execute('UPDATE users SET device_hash = NULL, device_label = NULL WHERE id = ?', [W.id]); // "a student with no device yet"
  const loginAs = (email, deviceId, platform = 'Android', headers = {}) => call('POST', '/auth/login', { headers, body: { email, password: 'Test@12345', device_id: deviceId, device: { platform, brands: ['Google Chrome'] } } });
  const me = async (token) => (await call('GET', '/auth/me', { token })).status;
  const a1 = await loginAs(W.email, A_ID);
  assert.equal(a1.status, 200, JSON.stringify(a1.json));
  assert.equal(a1.json.data.device_id, A_ID);
  assert.ok(!('device_hash' in a1.json.data.user));
  const [[reg1]] = await pool.execute('SELECT device_hash, device_label, device_registered_at FROM users WHERE id = ?', [W.id]);
  assert.ok(reg1.device_hash.length === 64 && reg1.device_hash !== A_ID && reg1.device_label === 'Android · Chrome' && reg1.device_registered_at);
  ok('first login registers the device (hash, label, date only)');
  assert.equal(await me(W.token), 401); ok('a new login ends the older session');
  const a2 = await loginAs(W.email, undefined, 'Android', { Cookie: `lx_device=${A_ID}` });
  assert.equal(a2.status, 200); ok('the httpOnly cookie alone is recognised');
  assert.equal(await me(a1.json.data.token), 401);
  for (const other of [B_ID, undefined]) {
    const r = await loginAs(W.email, other, 'Windows');
    assert.equal(r.status, 403); assert.equal(r.json.message, REFUSED);
  }
  assert.equal(await me(a2.json.data.token), 200); ok('another device (or a cleared browser) is refused, the registered one stays signed in');
  assert.equal((await call('POST', '/auth/login', { body: { email: W.email, password: 'wrong-pass1', device_id: B_ID } })).status, 401); ok('a wrong password says nothing about devices');
  const list = (await call('GET', '/admin/students?limit=500', { token: admin })).json.data.students.find((s) => s.id === W.id);
  assert.equal(list.device_label, 'Android · Chrome'); assert.equal(Number(list.refused_logins), 2);
  const lock = (await call('GET', '/admin/device-lock', { token: admin })).json.data;
  assert.ok(lock.enabled && lock.recent.some((e) => e.user_id === W.id && e.type === 'refused' && e.device_label === 'Windows · Chrome'));
  const [[told]] = await pool.execute("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND type = 'device_refused'", [adm.id]);
  assert.ok(Number(told.n) >= 1); ok('the teacher sees the registered device, the refused logins and a notification');
  assert.equal((await call('POST', `/admin/students/${W.id}/reset-device`, { token: a2.json.data.token })).status, 403);
  assert.equal((await call('POST', `/admin/students/${W.id}/reset-device`, { token: admin })).status, 200);
  assert.equal(await me(a2.json.data.token), 401);
  const b1 = await loginAs(W.email, B_ID, 'Windows');
  assert.equal(b1.status, 200); assert.equal((await loginAs(W.email, A_ID)).status, 403);
  const [[logged]] = await pool.execute("SELECT actor_id FROM device_lock_events WHERE user_id = ? AND type = 'reset'", [W.id]);
  assert.equal(logged.actor_id, adm.id); ok('teacher reset (logged): the new device registers, the old one is now refused');
  try {
    assert.equal((await call('PUT', '/admin/device-lock', { token: admin, body: { enabled: false } })).status, 200);
    const x = await loginAs(W.email, A_ID); const y = await loginAs(W.email, B_ID);
    assert.deepEqual([x.status, y.status], [200, 200]);
    assert.deepEqual([await me(x.json.data.token), await me(y.json.data.token)], [200, 200]); ok('lock off: both devices allowed at once');
  } finally {
    await call('PUT', '/admin/device-lock', { token: admin, body: { enabled: true } });
  }
  assert.equal((await loginAs(W.email, A_ID)).status, 403);
  const t1 = await loginAs(adm.email, A_ID); const t2 = await loginAs(adm.email, B_ID);
  assert.deepEqual([t1.status, t2.status, await me(t1.json.data.token)], [200, 200, 200]); ok('lock back on; a teacher account is never locked');

  console.log(`\nALL OK (${passed} checks)`);
} catch (e) { console.error('FAIL', e); process.exitCode = 1; }
finally {
  if (tests.length) await pool.query('DELETE FROM class_tests WHERE id IN (?)', [tests]);
  if (made.length) await pool.query('DELETE FROM device_lock_events WHERE user_id IN (?)', [made]);
  if (made.length) await pool.query('DELETE FROM kt_state_cache WHERE user_id IN (?)', [made]);
  // decision 5: the user's saved knowledge state and device-lock log go too
  if (made.length) await (await import('../src/services/userCleanup.js')).deleteUserSideRows(pool, made);
  if (made.length) await pool.query("DELETE FROM users WHERE id IN (?) AND email LIKE 'lf\\_%@test.local'", [made]);
  console.log(`  cleaned up ${made.length} users, ${tests.length} class tests`);
  server.close(); await pool.end(); setTimeout(() => process.exit(), 300);
}

// Every interactive task: its stored key is the solver's, its right answer scores 100 %, a wrong one does not,
// untouched is "not answered", the prompt stands on its own and the task sits in its own topic.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { closeDb, db } from '../lib/users.mjs';
import { BACKEND } from '../lib/env.mjs';
import { runScript } from '../fixtures/seed.mjs';
import { dbTarget } from '../lib/env.mjs';
import { LEANS_ON } from '../lib/prompts.mjs';

process.env.JWT_SECRET ||= 'x'.repeat(40);
const { TASKS } = await import('../../backend/src/tasks/bank.js');
const { computeKey, gradeTask, taskAnswered, specOf } = await import('../../backend/src/tasks/index.js');
const json = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
after(closeDb);

test('verify_task_keys passes on the test database', async () => {
  const r = await runScript(dbTarget(), 'verify_task_keys.mjs');
  assert.equal(r.code, 0, r.out.slice(-2000));
});

test('task ids are unique', () => assert.equal(new Set(TASKS.map((t) => t.id)).size, TASKS.length));

for (const t of TASKS) {
  test(`task ${t.id}: key, right and wrong answers, prompt, topic`, async () => {
    const [[row]] = await db().query('SELECT q.*, tp.name AS topic FROM assessment_questions q JOIN topics tp ON tp.id = q.topic_id WHERE q.task_key = ?', [t.id]);
    assert.ok(row, 'not loaded'); assert.equal(row.task_verified, 1); assert.equal(row.is_active, 1);
    assert.equal(row.topic, t.topic); assert.equal(Boolean(row.is_evaluation), t.pool === 'eval');
    const pres = json(row.presentation); const key = json(row.correct);
    const { kind, spec } = specOf(pres);
    assert.equal(kind, t.kind);
    assert.deepEqual(await computeKey(kind, spec, { reference: key.sql }), key);
    const right = { agent_run: () => ({ actions: key.actions }), search_order: () => ({ expand: key.expand, path: key.path }), normalise: () => ({ tables: key.tables }), sql_query: () => ({ sql: key.sql }) }[kind]();
    assert.equal((await gradeTask(pres, key, { task: kind, ...right })).partial_score, 1);
    const wrong = { agent_run: () => ({ actions: ['TurnLeft', ...key.actions] }), search_order: () => ({ expand: [...key.expand].reverse(), path: key.path }), normalise: () => ({ tables: [spec.attrs] }), sql_query: () => ({ sql: 'SELECT 1' }) }[kind]();
    assert.ok((await gradeTask(pres, key, { task: kind, ...wrong })).partial_score < 1);
    assert.equal(taskAnswered({ task: kind }), false);
    assert.match(row.prompt.trim(), /^[A-Z0-9"'(]/); assert.match(row.prompt.trim(), /[.?:)]$/); assert.doesNotMatch(row.prompt, LEANS_ON);
    assert.equal(row.prompt.trim(), t.prompt.trim());
  });
}

// Phase 1A: every evaluation item's own right answer is a real attempt by the new rule, in the backend
// file and in its frontend copy, using only what the browser is served (no answer key). Loops over the
// live bank, so a future item that breaks the rule fails here.
test('every evaluation item: its right answer counts as a real attempt (backend and frontend copies)', async () => {
  const server = await import('../../backend/src/tasks/logic/meaningful.js');
  const browser = await import('../../frontend/src/components/tasks/logic/meaningful.js');
  const [rows] = await db().query(
    `SELECT id, qtype, options, presentation, correct FROM assessment_questions
      WHERE is_evaluation = 1 AND is_active = 1 AND presentation IS NOT NULL AND (qtype <> 'task' OR task_verified = 1) ORDER BY id`);
  assert.ok(rows.length >= 11, `only ${rows.length} evaluation items`);
  const offGrid = [];
  for (const r of rows) {
    const key = json(r.correct); const pres = json(r.presentation);
    // What the student's page gets (toPublicQuestion): qtype, options and presentation; never `correct`.
    const served = { qtype: r.qtype, options: json(r.options), presentation: pres };
    let answers;
    if (r.qtype === 'task') {
      const { kind } = specOf(pres);
      answers = [{ task: kind, ...{ agent_run: { actions: key.actions }, search_order: { expand: key.expand, path: key.path }, normalise: { tables: key.tables }, sql_query: { sql: key.sql } }[kind] }];
    } else if (pres.kind === 'having_slider') {
      // A numeric key is a value with a tolerance; the slider can only stop on its steps.
      const { min, max, step } = pres.slider;
      answers = [];
      for (let v = min; v <= max + 1e-9; v += step) if (Math.abs(v - key.value) <= Number(key.tolerance ?? 0) + 1e-9) answers.push(v);
      if (!answers.some((v) => Math.abs(v - key.value) < 1e-9)) offGrid.push(`${r.id}: key ${key.value} ± ${key.tolerance}, step ${step}`);
      assert.ok(answers.length > 0, `question ${r.id}: no slider position is right`);
    } else answers = [key];
    for (const lib of [server, browser]) for (const ans of answers) assert.equal(lib.meaningfulAnswer(served, ans), true, `question ${r.id} (${r.qtype} ${pres.task ?? pres.kind}): ${JSON.stringify(ans)}`);
  }
  if (offGrid.length) console.log(`  note: slider keys between two steps (every right position still counts): ${offGrid.join('; ')}`);
});

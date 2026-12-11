// Recomputes every stored task key with its solver and fails (exit 1) on any mismatch.
//   node scripts/verify_task_keys.mjs [--mark]     --mark sets task_verified=1 on passing tasks (0 on failing ones)
// Checks per task: stored key == solver key; the solver's own answer grades 100%; a wrong answer does not;
// an untouched response is "not answered"; for normalisation the original table is NOT already in the target
// form; the frontend copy of the logic is identical to the backend source. Plus the two sanity cases.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import dotenv from 'dotenv';
dotenv.config({ quiet: true });
const { default: pool } = await import('../src/config/database.js');
const { computeKey, gradeTask, taskAnswered, specOf } = await import('../src/tasks/index.js');
const normalise = await import('../src/tasks/logic/normalise.js');
const agentRun = await import('../src/tasks/logic/agentRun.js');
const searchOrder = await import('../src/tasks/logic/searchOrder.js');
const here = path.dirname(fileURLToPath(import.meta.url));
const mark = process.argv.includes('--mark');
const json = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
let fails = 0; let passed = 0;
const fail = (id, msg) => { fails++; console.log(`  ✗ ${id}: ${msg}`); };

// 0. frontend copy identical
const src = path.join(here, '../src/tasks/logic'); const dst = path.join(here, '../../frontend/src/components/tasks/logic');
for (const f of readdirSync(src)) {
  let same = false; try { same = readFileSync(path.join(src, f), 'utf8') === readFileSync(path.join(dst, f), 'utf8'); } catch { /* missing */ }
  if (!same) fail(`logic/${f}`, 'frontend copy differs: run node scripts/sync_task_logic.mjs');
}

// 1. sanity cases
try {
  const reflex = { w: 3, h: 1, walls: [], dirt: [[1, 0], [2, 0]], start: [0, 0, 'E'], program: 'reflex' };
  assert.deepEqual(agentRun.solve(reflex).actions, ['Forward', 'Suck', 'Forward', 'Suck']);
  const dfs = { algo: 'dfs', start: 'S', goal: 'R', nodes: [], edges: [['S', 'M'], ['S', 'K'], ['M', 'Q'], ['M', 'P'], ['K', 'R']] };
  assert.deepEqual(searchOrder.solve(dfs).expand, ['S', 'M', 'Q', 'P', 'K', 'R']);
  console.log('  ✓ sanity: reflex robot = Forward, Suck, Forward, Suck; DFS = S, M, Q, P, K, R');
} catch (e) { fail('sanity', e.message); }

const [rows] = await pool.query(
  "SELECT id, task_key, presentation, correct FROM assessment_questions WHERE qtype = 'task' AND is_active = 1 ORDER BY id");
for (const r of rows) {
  const id = r.task_key ?? `q${r.id}`;
  const pres = json(r.presentation); const stored = json(r.correct);
  const { kind, spec } = specOf(pres);
  let ok = true;
  try {
    const key = await computeKey(kind, spec, { reference: stored.sql });
    assert.deepEqual(key, stored, 'stored key differs from the solver');
    const right = { agent_run: { actions: key.actions }, search_order: { expand: key.expand, path: key.path }, normalise: { tables: key.tables }, sql_query: { sql: key.sql } }[kind];
    const g = await gradeTask(pres, stored, { task: kind, ...right });
    assert.ok(g.is_correct && g.partial_score === 1, 'the solver\'s own answer is not graded 100%');
    const wrong = { agent_run: { actions: ['NoOp'] }, search_order: { expand: ['ZZ'] }, normalise: { tables: [spec.attrs] }, sql_query: { sql: 'SELECT 1' } }[kind];
    const gw = await gradeTask(pres, stored, { task: kind, ...wrong });
    assert.ok(!gw.is_correct && gw.partial_score < 1, 'a wrong answer was graded correct');
    assert.equal(taskAnswered({ task: kind }), false, 'untouched counts as answered');
    assert.equal(taskAnswered({ task: kind, ...wrong }), true, 'a real action does not count as answered');
    if (kind === 'normalise') assert.ok(!normalise.meets(normalise.normalFormOf(spec.attrs, spec.fds), spec.target), 'the original table already meets the target form');
    if (kind === 'sql_query') assert.ok(key.rows.length > 0 && key.rows.length < spec.schema.length, 'reference query returns nothing');
  } catch (e) { ok = false; fail(id, e.message.split('\n')[0]); }
  if (ok) { passed++; console.log(`  ✓ ${id}`); }
  if (mark) await pool.execute('UPDATE assessment_questions SET task_verified = ? WHERE id = ?', [ok ? 1 : 0, r.id]);
}
console.log(`\n${passed}/${rows.length} tasks verified (${fails} problem${fails === 1 ? '' : 's'})${mark ? ', task_verified updated' : ''}`);
await pool.end();
process.exit(fails ? 1 : 0);

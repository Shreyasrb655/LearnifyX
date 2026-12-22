// Recomputes every stored task key with its solver and fails (exit 1) on any mismatch.
//   node scripts/verify_task_keys.mjs [--mark]     --mark sets task_verified=1 on passing tasks (0 on failing ones)
// Checks per task: stored key == solver key; the solver's own answer grades 100%; a wrong answer does not;
// an untouched response is "not answered"; for normalisation the original table is NOT already in the target
// form; the frontend copy of the logic is identical to the backend source; the task has ONE correct answer
// (uniqueCheck: search ties under other plausible conventions, more than one optimal path, ordered SQL with
// tied sort keys or duplicate rows). Plus the two sanity cases.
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
const { runQuery } = await import('../src/tasks/sqlRunner.js');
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
{ // phase 1B: the topic ranking policy is shared the same way
  const read = (p) => { try { return readFileSync(path.join(here, p), 'utf8'); } catch { return null; } };
  const a = read('../src/services/personalise/rankTopics.js'); const b = read('../../frontend/src/components/dashboard/rankTopics.js');
  if (a === null || a !== b) fail('rankTopics.js', 'frontend copy differs: run node scripts/sync_task_logic.mjs');
}

// 1. sanity cases
try {
  const reflex = { w: 3, h: 1, walls: [], dirt: [[1, 0], [2, 0]], start: [0, 0, 'E'], program: 'reflex' };
  assert.deepEqual(agentRun.solve(reflex).actions, ['Forward', 'Suck', 'Forward', 'Suck']);
  const dfs = { algo: 'dfs', start: 'S', goal: 'R', nodes: [], edges: [['S', 'M'], ['S', 'K'], ['M', 'Q'], ['M', 'P'], ['K', 'R']] };
  assert.deepEqual(searchOrder.solve(dfs).expand, ['S', 'M', 'Q', 'P', 'K', 'R']);
  console.log('  ✓ sanity: reflex robot = Forward, Suck, Forward, Suck; DFS = S, M, Q, P, K, R');
} catch (e) { fail('sanity', e.message); }

// 2. "More than one correct answer the grader would not accept". Returns a list of problems.
// Search: re-solve under other plausible conventions (children in left-to-right picture order instead of
// the listed order; UCS ties broken first-in, last-in or alphabetically; UCS re-reach at equal cost keeps
// or replaces) and demand the same expansions and path; BFS/UCS: exactly one optimal path to the goal.
export function variantSolve(spec, { childOrder = 'listed', tie = 'fifo', reReach = 'keep' } = {}) {
  const pos = Object.fromEntries(spec.nodes.map((n) => [n.id, n]));
  const kidsOf = (id) => {
    const k = spec.edges.filter((e) => e[0] === id).map((e) => ({ id: e[1], cost: e[2] ?? 1 }));
    if (childOrder === 'picture') k.sort((a, b) => pos[a.id].x - pos[b.id].x || pos[a.id].y - pos[b.id].y);
    return k;
  };
  let frontier = [{ id: spec.start, cost: 0, seq: 0 }]; let seq = 1;
  const parent = { [spec.start]: null }; const expanded = [];
  for (let guard = 0; guard < 200; guard++) {
    if (!frontier.length) throw new Error('goal unreachable');
    let pick;
    if (spec.algo === 'bfs') pick = frontier.reduce((a, b) => (b.seq < a.seq ? b : a));
    else if (spec.algo === 'dfs') pick = frontier.reduce((a, b) => (b.seq > a.seq ? b : a));
    else {
      const min = Math.min(...frontier.map((n) => n.cost));
      const tied = frontier.filter((n) => n.cost === min);
      pick = tie === 'alpha' ? tied.sort((a, b) => a.id.localeCompare(b.id))[0] : tie === 'lifo' ? tied.reduce((a, b) => (b.seq > a.seq ? b : a)) : tied.reduce((a, b) => (b.seq < a.seq ? b : a));
    }
    frontier = frontier.filter((n) => n !== pick);
    expanded.push(pick.id);
    if (pick.id === spec.goal) break;
    const closed = new Set(expanded);
    const kids = spec.algo === 'dfs' ? kidsOf(pick.id).reverse() : kidsOf(pick.id);
    for (const c of kids) {
      if (closed.has(c.id)) continue;
      const cost = pick.cost + c.cost; const dup = frontier.find((n) => n.id === c.id);
      if (dup) {
        if (spec.algo === 'ucs' && (cost < dup.cost || (cost === dup.cost && reReach === 'replace'))) { dup.cost = cost; parent[c.id] = pick.id; }
        else if (spec.algo === 'dfs') { frontier = frontier.filter((n) => n !== dup); frontier.push({ id: c.id, cost, seq: seq++ }); parent[c.id] = pick.id; }
        continue;
      }
      frontier.push({ id: c.id, cost, seq: seq++ }); parent[c.id] = pick.id;
    }
  }
  const path = []; for (let n = spec.goal; n != null; n = parent[n]) path.unshift(n);
  return { expand: expanded, path };
}

export function optimalPaths(spec) {
  const out = [];
  const walk = (id, seen, cost) => {
    if (id === spec.goal) { out.push({ path: [...seen], cost }); return; }
    for (const e of spec.edges.filter((x) => x[0] === id)) if (!seen.includes(e[1])) walk(e[1], [...seen, e[1]], cost + (spec.algo === 'ucs' ? (e[2] ?? 1) : 1));
  };
  walk(spec.start, [spec.start], 0);
  const best = Math.min(...out.map((p) => p.cost));
  return out.filter((p) => p.cost === best);
}

export async function uniqueCheck(kind, spec, key) {
  const problems = [];
  if (kind === 'search_order') {
    const variants = [{ childOrder: 'picture' }];
    if (spec.algo === 'ucs') for (const tie of ['fifo', 'lifo', 'alpha']) for (const reReach of ['keep', 'replace']) variants.push({ tie, reReach });
    for (const v of variants) {
      const alt = variantSolve(spec, v);
      if (alt.expand.join() !== key.expand.join() || alt.path.join() !== key.path.join()) problems.push(`another convention (${JSON.stringify(v)}) gives expand ${alt.expand.join('')} path ${alt.path.join('')}`);
    }
    if (spec.algo !== 'dfs') {
      const best = optimalPaths(spec);
      if (best.length > 1) problems.push(`${best.length} optimal paths: ${best.map((p) => p.path.join('')).join(', ')} (cost ${best[0].cost})`);
    }
  }
  if (kind === 'sql_query') {
    const seen = new Set();
    for (const r of key.rows) { const k = JSON.stringify(r); if (seen.has(k)) problems.push('duplicate result rows: DISTINCT would change the answer'); seen.add(k); }
    if (key.ordered) {
      // Rows must be strictly ordered: re-run the reference with every ORDER BY expression and check no ties.
      const m = /\border\s+by\s+(.+)$/i.exec(key.sql);
      if (!m) problems.push('ordered task without ORDER BY');
      else {
        const exprs = m[1].split(',').map((x) => x.trim().replace(/\s+(asc|desc)$/i, ''));
        const tieSql = `SELECT ${exprs.join(', ')}, COUNT(*) AS n FROM (${key.sql.replace(/\border\s+by\s+.+$/i, '')}) GROUP BY ${exprs.join(', ')} HAVING COUNT(*) > 1`;
        const got = await runQuery(spec.schema, tieSql);
        if (got.error) problems.push(`tie check failed to run: ${got.error}`);
        else if (got.rows.length) problems.push(`rows tie on the ORDER BY (${exprs.join(', ')}), so more than one order is right`);
      }
    }
  }
  return problems;
}

// 2b. the uniqueness check itself catches known ties
try {
  const ucsTie = { algo: 'ucs', start: 'S', goal: 'G', nodes: [{ id: 'S', x: 0, y: 0 }, { id: 'A', x: 1, y: 0 }, { id: 'B', x: 1, y: 1 }, { id: 'C', x: 2, y: 0 }, { id: 'G', x: 3, y: 0 }],
    edges: [['S', 'A', 2], ['S', 'B', 5], ['A', 'C', 4], ['A', 'G', 9], ['B', 'C', 1], ['C', 'G', 3]] };
  assert.ok((await uniqueCheck('search_order', ucsTie, searchOrder.solve(ucsTie))).length > 0, 'UCS tie S-A-C-G = S-B-C-G not caught');
  const schema = "CREATE TABLE t (n TEXT, v INTEGER); INSERT INTO t VALUES ('a',1),('b',1),('c',2);";
  const sql = 'SELECT n, v FROM t ORDER BY v';
  const got = await runQuery(schema, sql);
  assert.ok((await uniqueCheck('sql_query', { schema }, { sql, ...got, ordered: true })).length > 0, 'ORDER BY tie not caught');
  console.log('  ✓ sanity: the uniqueness check catches a UCS cost tie and an ORDER BY tie');
} catch (e) { fail('sanity-unique', e.message); }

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
    const many = await uniqueCheck(kind, spec, stored);
    assert.ok(!many.length, `more than one correct answer: ${many.join('; ')}`);
    if (kind === 'sql_query') assert.ok(key.rows.length > 0 && key.rows.length < spec.schema.length, 'reference query returns nothing');
  } catch (e) { ok = false; fail(id, e.message.split('\n')[0]); }
  if (ok) { passed++; console.log(`  ✓ ${id}`); }
  if (mark) await pool.execute('UPDATE assessment_questions SET task_verified = ? WHERE id = ?', [ok ? 1 : 0, r.id]);
}
console.log(`\n${passed}/${rows.length} tasks verified (${fails} problem${fails === 1 ? '' : 's'})${mark ? ', task_verified updated' : ''}`);
await pool.end();
process.exit(fails ? 1 : 0);

// Run with: node --test src/components/scene/scene.test.mjs
// Plays every mission of every scene lesson against the scene logic (no browser): each mission must
// start unsolved and be solved by its intended moves (with selections cleared between missions, as
// the engine does), and the wrong moves must be caught.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluate, getPath } from './engine/conditions.js';
import { CHEER_UPS, VOICE, classifyMove, judgeMove, nextCheerUp, nextStreak, reactionFor } from './engine/reactions.js';
import * as sqlTables from './scenes/SqlTablesScene.logic.js';
import * as sqlFilter from './scenes/SqlFilterScene.logic.js';
import * as sqlJoin from './scenes/SqlJoinScene.logic.js';
import * as sqlSets from './scenes/SqlSetsScene.logic.js';
import * as sqlAggregate from './scenes/SqlAggregateScene.logic.js';
import * as sqlOrder from './scenes/SqlOrderScene.logic.js';
import * as dbFiles from './scenes/DbFilesScene.logic.js';
import * as dbLevels from './scenes/DbLevelsScene.logic.js';
import * as dbModels from './scenes/DbModelsScene.logic.js';
import * as erKeys from './scenes/ErKeysScene.logic.js';
import * as erBuild from './scenes/ErBuildScene.logic.js';
import * as erMap from './scenes/ErMapScene.logic.js';
import * as nfAtomic from './scenes/NfAtomicScene.logic.js';
import * as nfPartial from './scenes/NfPartialScene.logic.js';
import * as nfTransitive from './scenes/NfTransitiveScene.logic.js';
import * as nfBcnf from './scenes/NfBcnfScene.logic.js';
import * as txnAtomic from './scenes/TxnAtomicScene.logic.js';
import * as txnInterleave from './scenes/TxnInterleaveScene.logic.js';
import * as txnLocks from './scenes/TxnLocksScene.logic.js';
import * as searchMap from './scenes/SearchMapScene.logic.js';
import * as searchRun from './scenes/SearchRunScene.logic.js';
import * as informedGrid from './scenes/InformedGridScene.logic.js';
import * as bayesDots from './scenes/BayesDotsScene.logic.js';
import * as mlBoundary from './scenes/MlBoundaryScene.logic.js';
import * as agentPeas from './scenes/AgentPeasScene.logic.js';
import * as agentWorld from './scenes/AgentWorldScene.logic.js';
import * as logicWorld from './scenes/LogicWorldScene.logic.js';

const SCENES = {
  sql_tables: sqlTables, sql_filter: sqlFilter, sql_join: sqlJoin, sql_sets: sqlSets, sql_aggregate: sqlAggregate, sql_order: sqlOrder,
  db_files: dbFiles, db_levels: dbLevels, db_models: dbModels,
  er_keys: erKeys, er_build: erBuild, er_map: erMap,
  nf_atomic: nfAtomic, nf_partial: nfPartial, nf_transitive: nfTransitive, nf_bcnf: nfBcnf,
  txn_atomic: txnAtomic, txn_interleave: txnInterleave, txn_locks: txnLocks,
  search_map: searchMap, search_run: searchRun, informed_grid: informedGrid, bayes_dots: bayesDots, ml_boundary: mlBoundary,
  agent_peas: agentPeas, agent_world: agentWorld, logic_world: logicWorld,
};
const sceneOf = (file) => JSON.parse(readFileSync(new URL(`../../../../backend/scripts/content/${file}`, import.meta.url), 'utf8')).topics[0].scene;
const scene = sceneOf('ise4_dbms_sql_scene.json');

import { SOLUTIONS, WRONG_MOVES, EXPLORE_ONLY } from './scene.solutions.mjs';

const CONTENT_FILES = [
  'ise4_dbms_sql_scene.json',
  'ise4_dbms_intro_scene.json',
  'ise4_dbms_er_scene.json',
  'ise4_dbms_normalization_scene.json',
  'ise4_dbms_transactions_scene.json',
  'ise4_ai_search_scene.json',
  'ise4_ai_informed_scene.json',
  'ise4_ai_bayes_scene.json',
  'ise4_ai_ml_scene.json',
  'ise4_ai_agents_scene.json',
  'ise4_ai_logic_scene.json',
];

const full = (mod, s) => ({ ...s, ...mod.derive(s) });

for (const file of CONTENT_FILES) {
  const sc = sceneOf(file);

  test(`${file}: every mission has a scripted solution and a drawable scene kind`, () => {
    const ids = sc.chapters.flatMap((c) => c.missions.map((m) => m.id));
    assert.deepEqual(ids.filter((id) => !SOLUTIONS[id]), []);
    assert.deepEqual(sc.chapters.filter((c) => !SCENES[c.scene.kind]).map((c) => c.id), []);
  });

  for (const ch of sc.chapters) {
    // Phase 9: the result the engine reports for a move is what Steve reacts to, so it must be right.
    test(`${file} ${ch.id}: a scripted wrong move is judged wrong, the solving move correct`, () => {
      const mod = SCENES[ch.scene.kind];
      const judge = (m, st, a) => {
        const r = mod.reduce(st, a);
        return { state: r.state, result: judgeMove(m, full(mod, r.state), r).result };
      };
      let s = mod.init(ch.scene.config ?? {});
      ch.missions.forEach((m, i) => {
        if (i > 0 && mod.clearSelection) s = mod.clearSelection(s);
        if (m.on_start) s = mod.reduce(s, m.on_start).state;
        const wrong = WRONG_MOVES[m.id];
        assert.ok(wrong || EXPLORE_ONLY.has(m.id), `${m.id}: no scripted wrong move and not marked explore-only`);
        assert.ok(!(wrong && EXPLORE_ONLY.has(m.id)), `${m.id}: both a wrong move and explore-only`);
        if (wrong) {
          let t = s;
          wrong.slice(0, -1).forEach((a) => { t = mod.reduce(t, a).state; });
          assert.equal(judge(m, t, wrong[wrong.length - 1]).result, 'wrong', `${m.id}: the scripted wrong move isn't judged wrong`);
        } else {
          assert.equal((m.wrong ?? []).length, 0, `${m.id} is explore-only but has wrong-conditions`);
        }
        // Playing the solution: no move is wrong, and the move that lands the mission is correct.
        const moves = SOLUTIONS[m.id];
        moves.forEach((a, k) => {
          const r = judge(m, s, a);
          s = r.state;
          assert.notEqual(r.result, 'wrong', `${m.id}: solution move ${k + 1} is judged wrong`);
          if (k === moves.length - 1) assert.equal(r.result, 'correct', `${m.id}: the solving move isn't judged correct`);
        });
      });
    });

    test(`${file} ${ch.id}: each mission starts unsolved and its moves solve it`, () => {
      const mod = SCENES[ch.scene.kind];
      let s = mod.init(ch.scene.config ?? {});
      ch.missions.forEach((m, i) => {
        // The engine clears the previous mission's selections when a new mission opens.
        if (i > 0 && mod.clearSelection) s = mod.clearSelection(s);
        if (m.on_start) s = mod.reduce(s, m.on_start).state;
        assert.equal(evaluate(m.success, full(mod, s)), false, `${m.id} is already solved when it opens`);
        for (const a of SOLUTIONS[m.id]) s = mod.reduce(s, a).state;
        assert.equal(evaluate(m.success, full(mod, s)), true, `${m.id} isn't solved by its moves`);
        // Every path the content mentions exists in the scene's state or derived values.
        const paths = JSON.stringify([m.success, ...(m.wrong ?? []).map((w) => w.when)]).match(/"path":"[^"]+"/g) ?? [];
        for (const p of paths) {
          const path = p.slice(8, -1);
          assert.notEqual(getPath(full(mod, s), path.split('.')[0]), undefined, `${m.id}: unknown path ${path}`);
        }
      });
    });
  }
}

test('the relational algebra always matches the SQL shown', () => {
  const ra = (actions) => {
    const s = actions.reduce((x, a) => sqlFilter.reduce(x, a).state, sqlFilter.init());
    return sqlFilter.relAlgebra({ ...s, ...sqlFilter.derive(s) });
  };
  assert.equal(ra([]), 'employees');
  assert.equal(ra([{ type: 'setThreshold', value: 50000 }]), 'σ salary > 50000 ( employees )');
  assert.equal(ra([{ type: 'fold', col: 'id' }]), 'π name, dept_id, salary ( employees )');
  assert.equal(ra([{ type: 'setThreshold', value: 50000 }, { type: 'fold', col: 'id' }, { type: 'fold', col: 'dept_id' }]), 'π name, salary ( σ salary > 50000 ( employees ) )');
  assert.equal(ra([{ type: 'setThreshold', value: 50000 }, { type: 'setThreshold', value: 40000 }]), 'employees');
});

test('filter narration names the vanished department', () => {
  const s0 = sqlFilter.init();
  const s1 = sqlFilter.reduce(s0, { type: 'setThreshold', value: 46000 }).state;
  const line = sqlFilter.narrate({ type: 'setThreshold' }, full(sqlFilter, s0), full(sqlFilter, s1));
  assert.match(line, /filtered out 2 rows: Asha and Ravi/);
  assert.match(line, /See Sales vanish\?/);
});

test('a wrong join drop is rejected with the right department highlighted', () => {
  const r = sqlJoin.reduce(sqlJoin.init(), { type: 'drop', emp: 1, dept: 20 });
  assert.equal(Object.keys(r.state.placed).length, 0);
  assert.match(r.reject.line, /Keys must match: try Sales/);
  assert.deepEqual(r.reject.highlight, ['dept-10']);
});

test('HAVING at 50,000 drops only Sales; 58,000 leaves only Research', () => {
  let s = sqlAggregate.reduce(sqlAggregate.init(), { type: 'group' }).state;
  s = sqlAggregate.reduce(s, { type: 'setAgg', agg: 'avg' }).state;
  assert.deepEqual(full(sqlAggregate, sqlAggregate.reduce(s, { type: 'setHaving', value: 50000 }).state).keptGroups, ['Engineering', 'Research']);
  assert.deepEqual(full(sqlAggregate, sqlAggregate.reduce(s, { type: 'setHaving', value: 58000 }).state).keptGroups, ['Research']);
});

test('HAVING before AVG is rejected', () => {
  const r = sqlAggregate.reduce(sqlAggregate.init(), { type: 'setHaving', value: 50000 });
  assert.ok(r.reject);
  assert.equal(r.state.having, null);
});

test('clause taps out of run order are rejected and point at the right block', () => {
  const r = sqlOrder.reduce(sqlOrder.init(), { type: 'tapClause', clause: 'SELECT' });
  assert.ok(r.reject);
  assert.deepEqual(r.reject.highlight, ['clause-FROM']);
});

test('set operations give the expected names', () => {
  const run = (...actions) => full(sqlSets, actions.reduce((s, a) => sqlSets.reduce(s, a).state, sqlSets.init())).result;
  assert.deepEqual(run({ type: 'setOp', op: 'union' }).sort(), ['John', 'Karan', 'Meena', 'Priya']);
  assert.deepEqual(run({ type: 'setOp', op: 'intersect' }), ['Karan']);
  assert.deepEqual(run({ type: 'setOp', op: 'except' }), ['Meena', 'John']);
  assert.deepEqual(run({ type: 'setOp', op: 'except' }, { type: 'flip' }), ['Priya']);
});

// Phase 4 point 1. Worked out by hand from the employees table, not with the scene's own function:
// A = salary > 50,000: Meena 62,000, John 51,000, Karan 72,000. B = Research (dept 30): Priya, Karan.
// UNION: Meena, John, Karan, Priya = 4. UNION ALL: 3 + 2 = 5, and Karan, in both, is the only name twice.
test('UNION ALL brings back the duplicate row (Karan) that UNION removes', () => {
  const at = (...actions) => full(sqlSets, actions.reduce((s, a) => sqlSets.reduce(s, a).state, sqlSets.init()));
  const union = at({ type: 'setOp', op: 'union' });
  const all = at({ type: 'setOp', op: 'union' }, { type: 'setOp', op: 'union_all' });
  assert.equal(union.resultCount, 4);
  assert.deepEqual(union.duplicates, []);
  assert.equal(all.resultCount, 5);
  assert.deepEqual([...all.result].sort(), ['John', 'Karan', 'Karan', 'Meena', 'Priya']);
  assert.deepEqual(all.duplicates, ['Karan']);
  assert.equal(all.duplicateCount, 1);
  assert.deepEqual(all.lit, { aOnly: true, both: true, bOnly: true }, 'both circles stay lit: it is still a union');
  // Swapping the sides changes the order of the rows, never how many.
  assert.equal(at({ type: 'setOp', op: 'union_all' }, { type: 'flip' }).resultCount, 5);
  // Back to UNION: Karan once again.
  assert.equal(at({ type: 'setOp', op: 'union_all' }, { type: 'setOp', op: 'union' }).resultCount, 4);
  const line = sqlSets.narrate({ type: 'setOp' }, union, all);
  assert.match(line, /^UNION ALL: 5 rows\. Karan is in both sets, so comes back twice/);
  // The mission's prediction says 5, the number above.
  const m = scene.chapters.find((c) => c.id === 'ch-sets').missions.find((x) => x.id === 'sets-6');
  assert.equal(m.predict.answer, '5');
});

// Phase 4 point 2. The reference data of docs/PHASE4_GAPS.md, worked out by hand: students A, B, C; marks A 80, A 90, B 60.
// marks >= 70: 2 rows. INNER JOIN: 3 rows. LEFT JOIN: 4 rows (C once, with mark NULL). COUNT(mark): A 2, B 1, C 0. COUNT(*) for C: 1.
test('aggregates and LEFT JOIN on the reference data match the hand-worked numbers', () => {
  const { aggregate, leftJoin } = sqlAggregate;
  const students = [{ sid: 'A' }, { sid: 'B' }, { sid: 'C' }];
  const marks = [{ m_sid: 'A', mark: 80 }, { m_sid: 'A', mark: 90 }, { m_sid: 'B', mark: 60 }];
  assert.equal(marks.filter((m) => m.mark >= 70).length, 2);
  const left = leftJoin(students, marks, (s, m) => s.sid === m.m_sid, ['m_sid', 'mark']);
  assert.equal(left.length, 4);
  assert.equal(left.filter((r) => r.mark != null).length, 3, 'the INNER JOIN rows');
  const of = (sid) => left.filter((r) => r.sid === sid);
  assert.deepEqual(['A', 'B', 'C'].map((sid) => aggregate(of(sid), 'count', 'mark')), [2, 1, 0]);
  assert.deepEqual(['A', 'B', 'C'].map((sid) => aggregate(of(sid), 'count_star')), [2, 1, 1]);
  // SUM, AVG, MIN, MAX skip NULL; with nothing left they are NULL, never 0.
  assert.deepEqual(['sum', 'avg', 'min', 'max'].map((f) => aggregate(of('A'), f, 'mark')), [170, 85, 80, 90]);
  assert.deepEqual(['sum', 'avg', 'min', 'max'].map((f) => aggregate(of('C'), f, 'mark')), [null, null, null, null]);
});

// Phase 4 point 2 on the scene's own table, by hand. Sales: Asha 42,000 + Ravi 46,000. Engineering: Meena 62,000 + John 51,000.
// Research: Priya 47,000 + Karan 72,000. Marketing: nobody, so the LEFT JOIN gives it one row of NULLs.
// SUM 88,000 / 113,000 / 119,000; MIN 42,000 / 51,000 / 47,000; MAX 46,000 / 62,000 / 72,000.
// COUNT(*) 2 / 2 / 2 / 1 and COUNT(e.salary) 2 / 2 / 2 / 0.
test('SUM, MIN, MAX and the two COUNTs per department match the hand-worked numbers', () => {
  const at = (...actions) => full(sqlAggregate, actions.reduce((s, a) => sqlAggregate.reduce(s, a).state, sqlAggregate.init()));
  const by = (d, key) => Object.fromEntries(d.groups.map((g) => [g.name, g[key]]));
  const grouped = { type: 'group' };
  assert.deepEqual(by(at(grouped, { type: 'setAgg', agg: 'sum' }), 'value'), { Sales: 88000, Engineering: 113000, Research: 119000 });
  assert.deepEqual(by(at(grouped, { type: 'setAgg', agg: 'min' }), 'value'), { Sales: 42000, Engineering: 51000, Research: 47000 });
  assert.deepEqual(by(at(grouped, { type: 'setAgg', agg: 'max' }), 'value'), { Sales: 46000, Engineering: 62000, Research: 72000 });
  assert.deepEqual(by(at(grouped, { type: 'setAgg', agg: 'avg' }), 'value'), { Sales: 44000, Engineering: 56500, Research: 59500 });
  assert.equal(at(grouped, { type: 'setAgg', agg: 'min' }).groups.toSorted((a, b) => b.value - a.value)[0].name, 'Engineering', 'the agg-7 prediction');
  // Without GROUP BY: one number for all six. SUM 320,000; MIN 42,000; MAX 72,000.
  assert.deepEqual(['sum', 'min', 'max'].map((agg) => at({ type: 'setAgg', agg }).overall), [320000, 42000, 72000]);

  const counts = at({ type: 'startCounts' }, { type: 'toggleCount', which: 'star' }, { type: 'toggleCount', which: 'col' });
  assert.deepEqual(by(counts, 'countStar'), { Sales: 2, Engineering: 2, Research: 2, Marketing: 1 });
  assert.deepEqual(by(counts, 'countCol'), { Sales: 2, Engineering: 2, Research: 2, Marketing: 0 });
  assert.deepEqual(counts.countsDiffer, ['Marketing']);
  assert.equal(sqlAggregate.joinedRows(counts).length, 7, 'six employees and Marketing\'s NULL row');
  // The inner join has no Marketing, so both counts agree everywhere.
  const inner = at(grouped, { type: 'toggleCount', which: 'star' }, { type: 'toggleCount', which: 'col' });
  assert.deepEqual(inner.groups.map((g) => g.name), ['Sales', 'Engineering', 'Research']);
  assert.deepEqual(inner.countsDiffer, []);
  // HAVING AVG > 50,000 with Marketing: its AVG is NULL, so it is dropped like Sales.
  const having = at({ type: 'startCounts' }, { type: 'setAgg', agg: 'avg' }, { type: 'setHaving', value: 50000 });
  assert.deepEqual(having.keptGroups, ['Engineering', 'Research']);
  // The HAVING bar belongs to AVG: switching to MIN takes it away.
  assert.equal(at(grouped, { type: 'setAgg', agg: 'avg' }, { type: 'setHaving', value: 50000 }, { type: 'setAgg', agg: 'min' }).having, null);
  // A COUNT before GROUP BY is refused.
  assert.ok(sqlAggregate.reduce(sqlAggregate.init(), { type: 'toggleCount', which: 'star' }).reject);
  const line = sqlAggregate.narrate({ type: 'toggleCount' }, counts, counts);
  assert.equal(line, 'Marketing: COUNT(*) is 1, COUNT(e.salary) is 0. COUNT(*) counts the row; COUNT(e.salary) skips the NULL.');
  const m = scene.chapters.find((c) => c.id === 'ch-agg').missions;
  assert.equal(m.find((x) => x.id === 'agg-6').predict.answer, 'one-zero');
  assert.equal(m.find((x) => x.id === 'agg-7').predict.answer, 'engineering');
});

// Phase 4 point 3, by hand. WHERE salary > 45,000 drops Asha. Sales = Ravi 46,000; Engineering = (62,000 + 51,000) / 2 = 56,500;
// Research = (47,000 + 72,000) / 2 = 59,500. HAVING AVG > 50,000 keeps Engineering and Research. DESC: Research, Engineering.
// LIMIT 1 after ORDER BY keeps Research (ASC: Engineering). Run order: FROM, WHERE, GROUP BY, HAVING, SELECT, ORDER BY, LIMIT.
test('LIMIT 1 runs last, after ORDER BY, and keeps the top row of the sorted result', () => {
  const play = (...actions) => {
    let s = actions.reduce((x, a) => sqlOrder.reduce(x, a).state, sqlOrder.init());
    s = sqlOrder.reduce(s, { type: 'play' }).state;
    for (let i = 0; i < 10; i++) s = sqlOrder.reduce(s, { type: 'tick', auto: true }).state;
    return full(sqlOrder, s);
  };
  const desc = play({ type: 'startLimit' }, { type: 'toggleLimit' });
  assert.deepEqual(desc.runOrder, ['FROM', 'WHERE', 'GROUP BY', 'HAVING', 'SELECT', 'ORDER BY', 'LIMIT']);
  assert.equal(desc.stage, 6, 'the run stops on its seventh clause, LIMIT');
  assert.deepEqual(sqlOrder.stageRows(5, 'desc', 1).rows.map((r) => [r.a, r.b]), [['Research', '59,500'], ['Engineering', '56,500']], 'ORDER BY still sees both rows');
  assert.deepEqual(desc.resultRows, ['Research']);
  assert.equal(desc.limitRan, true);
  const asc = play({ type: 'setSort', dir: 'asc' }, { type: 'toggleLimit' });
  assert.deepEqual(asc.resultRows, ['Engineering']);
  // Without LIMIT: both rows, six clauses, as before.
  const off = play({ type: 'startLimit' });
  assert.deepEqual(off.resultRows, ['Research', 'Engineering']);
  assert.equal(off.runOrder.length, 6);
  assert.equal(off.limitRan, false);
  // Tapping the run order with LIMIT on: LIMIT is the seventh tap, and tapping it before ORDER BY is refused.
  let s = sqlOrder.reduce(sqlOrder.init(), { type: 'toggleLimit' }).state;
  for (const clause of ['FROM', 'WHERE', 'GROUP BY', 'HAVING', 'SELECT']) s = sqlOrder.reduce(s, { type: 'tapClause', clause }).state;
  const early = sqlOrder.reduce(s, { type: 'tapClause', clause: 'LIMIT' });
  assert.ok(early.reject);
  assert.deepEqual(early.reject.highlight, ['clause-ORDER-BY']);
  s = sqlOrder.reduce(s, { type: 'tapClause', clause: 'ORDER BY' }).state;
  s = sqlOrder.reduce(s, { type: 'tapClause', clause: 'LIMIT' }).state;
  assert.equal(full(sqlOrder, s).tapsDone, true);
  // Steve's lines: what he says for these moves.
  const before = full(sqlOrder, sqlOrder.reduce(sqlOrder.init(), { type: 'startLimit' }).state);
  const on = full(sqlOrder, sqlOrder.reduce(before, { type: 'toggleLimit' }).state);
  assert.equal(sqlOrder.narrate({ type: 'toggleLimit' }, before, on), 'LIMIT 1 is on. Press play and watch where it runs.');
  const lastTick = { ...desc, played: false, playing: true, stage: 5 };
  assert.equal(sqlOrder.narrate({ type: 'tick' }, lastTick, desc), 'Done: ORDER BY sorts, then LIMIT runs last and keeps the top row: Research.');
  const m = scene.chapters.find((c) => c.id === 'ch-order').missions.find((x) => x.id === 'order-6');
  assert.equal(m.predict.answer, 'research');
});

test('search: BFS, DFS and UCS return their documented paths', () => {
  const run = (mode) => full(searchRun, searchRun.reduce(searchRun.init({ mode }), { type: 'run' }).state);
  assert.deepEqual(run('bfs').path, ['S', 'B', 'G']);
  assert.deepEqual(run('dfs').path, ['S', 'A', 'D', 'G']);
  const u = run('ucs');
  assert.deepEqual(u.path, ['S', 'B', 'E', 'H', 'G']);
  assert.equal(u.pathCost, 6);
  assert.equal(u.goalFirstG, 11);
});

test('search: a wrong expansion is rejected and points at the right node', () => {
  const s = searchRun.reduce(searchRun.init({ mode: 'bfs' }), { type: 'reset', mode: 'bfs', pre: 2 }).state;
  const r = searchRun.reduce(s, { type: 'expand', node: 'C' });
  assert.ok(r.reject);
  assert.deepEqual(r.reject.highlight, ['node-B']);
  assert.match(r.reject.line, /OLDEST/);
});

test('search map: a road that does not exist is rejected', () => {
  const s = searchMap.reduce(searchMap.init(), { type: 'task', task: 'path' }).state;
  const r = searchMap.reduce(s, { type: 'tapNode', node: 'G' });
  assert.ok(r.reject);
  assert.equal(r.state.path.length, 1);
});

test('informed: the documented costs and explored counts hold', () => {
  const run = (cfg, patch = {}) => full(informedGrid, { ...informedGrid.init(cfg), ...patch });
  const hook = ['5,0', '5,1', '5,2', '5,3', '5,4', '5,5', '6,5', '7,5', '8,5'];
  assert.equal(run({ walls: hook }).exploredCount, 35);
  assert.equal(run({ walls: hook }, { h: 'zero' }).exploredCount, 43);
  assert.deepEqual([run({ walls: hook, goal: '8,1' }).pathCost, run({ walls: hook, goal: '8,1' }, { algo: 'greedy' }).pathCost], [18, 22]);
  const mud = [];
  for (let x = 3; x <= 6; x += 1) for (let y = 1; y <= 5; y += 1) mud.push(`${x},${y}`);
  const honest = run({ mud });
  const lying = run({ mud }, { h: 'over' });
  assert.deepEqual([honest.pathCost, honest.exploredCount, lying.pathCost, lying.exploredCount], [15, 29, 25, 16]);
  assert.equal(lying.isOptimal, false);
});

test('informed: the goal cannot be dropped on a wall', () => {
  const s = informedGrid.init({ walls: ['5,5'] });
  const r = informedGrid.reduce(s, { type: 'moveGoal', cell: '5,5' });
  assert.ok(r.reject);
  assert.equal(r.state.goal, '9,3');
});

test('bayes: the documented posteriors hold', () => {
  const at = (cfg) => full(bayesDots, { ...bayesDots.init(cfg), tested: true });
  assert.equal(at({ prev: 20, sens: 90, fpr: 10 }).posteriorPct, 69.2);
  assert.equal(at({ prev: 10, sens: 90, fpr: 10 }).posteriorPct, 50);
  assert.equal(at({ prev: 50, sens: 90, fpr: 10 }).posteriorPct, 90);
  assert.equal(at({ prev: 10, sens: 100, fpr: 10 }).posteriorPct, 52.6);
  assert.equal(at({ prev: 1, sens: 99, fpr: 1 }).posteriorPct, 50);
  const rare = at({ pop: 1000, prev: 0.1, sens: 99, fpr: 1 });
  assert.deepEqual([rare.tp, rare.fp, rare.posteriorPct], [1, 10, 9]);
  assert.equal(full(bayesDots, { ...bayesDots.init({ pop: 1000, prev: 0.1, sens: 99, fpr: 1 }), tested: true, retested: true }).posterior2Pct, 90.8);
});

test('bayes: tapping a true positive is rejected', () => {
  const s = { ...bayesDots.init(), tested: true };
  const r = bayesDots.reduce(s, { type: 'tapDot', i: 4 });
  assert.ok(r.reject);
  assert.match(r.reject.line, /TRUE positive/);
});

test('ml: the documented metrics hold', () => {
  const at = (cfg, patch = {}) => full(mlBoundary, { ...mlBoundary.init(cfg), ...patch });
  assert.equal(at({ data: 'tilted', t: 5 }).accuracy, 0.85);
  assert.equal(at({ data: 'tilted', t: 6, tilt: -30, allowTilt: true }).accuracy, 1);
  const rare = at({ data: 'rare', t: 10 });
  assert.deepEqual([rare.accuracy, rare.recall, rare.flagged], [0.8, 0, 0]);
  const memo = at({ data: 'noisy', t: 3 }, { model: 'memorize', showTest: true });
  assert.deepEqual([memo.accuracy, memo.testAccuracy], [1, 0.4]);
  assert.equal(at({ data: 'noisy', t: 3 }, { showTest: true }).testAccuracy, 0.8);
});

test('ml: tapping a correctly classified email is rejected', () => {
  const r = mlBoundary.reduce({ ...mlBoundary.init({ data: 'tilted', t: 5 }) }, { type: 'tapPoint', i: 0 });
  assert.ok(r.reject);
  assert.deepEqual(r.state.tapped, []);
});

test('agents: reflex loops, model-based cleans and stops', () => {
  const room = { walls: ['2,1', '3,1', '2,2'], dirt: ['4,0', '1,2', '3,2', '4,3', '0,3'] };
  const reflex = full(agentWorld, agentWorld.reduce(agentWorld.init({ ...room, agent: 'reflex' }), { type: 'run', n: 200 }).state);
  assert.equal(reflex.stopped, false);
  assert.equal(reflex.cleanedCount, 3);
  const model = full(agentWorld, agentWorld.reduce(agentWorld.init({ ...room, agent: 'model' }), { type: 'run', n: 200 }).state);
  assert.deepEqual([model.stopped, model.allClean, model.steps], [true, true, 30]);
});

test('agents: a card in the wrong PEAS slot bounces with the reason', () => {
  const r = agentPeas.reduce(agentPeas.init(), { type: 'place', card: 'clean-pct', slot: 'S' });
  assert.ok(r.reject);
  assert.match(r.reject.line, /PERFORMANCE/);
  assert.deepEqual(r.state.placed, {});
});

test('logic: parser precedence and the forall trap', () => {
  const { parse, show, evalIn } = logicWorld;
  assert.equal(show(parse('!Red(a) & Blue(a) | Big(a) -> Small(a)')), '((¬Red(a) ∧ Blue(a)) ∨ Big(a)) → Small(a)');
  const world = [{ id: 'a', shape: 'square', color: 'red', size: 'big' }, { id: 'b', shape: 'circle', color: 'blue', size: 'small' }];
  assert.equal(evalIn(parse('forall x (Square(x) -> Red(x))'), world), true);
  assert.equal(evalIn(parse('forall x (Square(x) & Red(x))'), world), false);
  assert.equal(evalIn(parse('exists x (Square(x) -> Blue(x))'), world), true);
  assert.equal(evalIn(parse('!forall x Blue(x)'), world), evalIn(parse('exists x !Blue(x)'), world));
});

test('conditions grammar', () => {
  const st = { a: { b: 3 }, list: ['x', 'y'], flag: false };
  assert.equal(evaluate({ path: 'a.b', op: 'gte', value: 3 }, st), true);
  assert.equal(evaluate({ path: 'list', op: 'set_eq', value: ['y', 'x'] }, st), true);
  assert.equal(evaluate({ all: [{ path: 'flag', op: 'falsy' }, { not: { path: 'list', op: 'includes', value: 'z' } }] }, st), true);
  assert.equal(evaluate({ any: [{ path: 'a.b', op: 'lt', value: 3 }, { path: 'list', op: 'len_eq', value: 3 }] }, st), false);
});

// ---------------- Phase 9: result -> reaction (engine/reactions.js) ----------------

test('reactions: wrong -> encourage, correct -> celebrate, neutral -> idle', () => {
  const ok = reactionFor('correct');
  assert.equal(ok.pose, 'celebrate');
  assert.equal(ok.mood, 'celebrate');
  assert.equal(ok.bubble, 'success');
  assert.deepEqual(ok.effects, { glow: 'mint', confetti: true, hearts: false, xp: false });
  assert.equal(reactionFor('correct', { finale: true }).effects.xp, true);

  const no = reactionFor('wrong');
  assert.equal(no.pose, 'encourage');
  assert.deepEqual(no.beats.map((b) => [b.pose, b.mood]), [['oops', 'oops'], ['encourage', 'cheerup']]);
  assert.equal(no.beats[1].ms, 400);
  assert.equal(no.bubble, 'nudge');
  assert.deepEqual(no.effects, { glow: 'coral', confetti: false, hearts: true, xp: false });
  // Never the celebrate look on a wrong move, at any streak.
  for (const streak of [1, 2, 3, 4]) {
    const r = reactionFor('wrong', { streak });
    assert.ok(r.beats.every((b) => b.mood !== 'celebrate' && b.pose !== 'celebrate' && b.mood !== 'happy'), `streak ${streak}`);
    assert.equal(r.effects.confetti, false);
  }

  const calm = reactionFor('neutral');
  assert.deepEqual([calm.pose, calm.mood, calm.bubble], ['talk', 'idle', 'plain']);
  assert.deepEqual([reactionFor('neutral', { gesture: 'idle' }).pose, reactionFor('neutral', { gesture: 'idle' }).mood], ['idle', 'idle']);
  assert.equal(reactionFor('neutral', { gesture: 'celebrate' }).pose, 'talk', 'neutral can never borrow a result pose');
  assert.deepEqual(calm.effects, { glow: null, confetti: false, hearts: false, xp: false });
});

test('reactions: voice is softer and slower for a correction', () => {
  assert.deepEqual(reactionFor('wrong').voice, { rate: 0.95, pitch: 1.0 });
  assert.deepEqual(reactionFor('correct').voice, { rate: 1.0, pitch: 1.1 });
  assert.deepEqual(VOICE.neutral, { rate: 1.02, pitch: 1.05 });
});

test('reactions: help escalates on repeated wrongs and resets', () => {
  assert.equal(reactionFor('wrong', { streak: 1 }).help, null);
  assert.equal(reactionFor('wrong', { streak: 2 }).help, 'hint');
  assert.equal(reactionFor('wrong', { streak: 2 }).beats[1].pose, 'lean');
  assert.equal(reactionFor('wrong', { streak: 3 }).help, 'offer-demo');
  let st = 0;
  st = nextStreak(st, 'wrong');
  st = nextStreak(st, 'neutral');
  st = nextStreak(st, 'wrong');
  assert.equal(st, 2);
  assert.equal(nextStreak(st, 'correct'), 0);
});

test('reactions: classifyMove precedence', () => {
  assert.equal(classifyMove({ success: true, reject: { line: 'x' } }), 'correct');
  assert.equal(classifyMove({ reject: { line: 'x' }, ok: true }), 'wrong');
  assert.equal(classifyMove({ wrongHit: true }), 'wrong');
  assert.equal(classifyMove({ ok: true }), 'correct');
  assert.equal(classifyMove({}), 'neutral');
});

test('reactions: the bug case (ML mission 2) - right dot correct, wrong dot wrong', () => {
  const sc = sceneOf('ise4_ai_ml_scene.json');
  const m = sc.chapters[0].missions[1];
  assert.equal(m.id, 'ml-2');
  let s = mlBoundary.reduce(mlBoundary.init(sc.chapters[0].scene.config), m.on_start).state;
  const tap = (i) => {
    const r = mlBoundary.reduce(s, { type: 'tapPoint', i });
    return { r, res: judgeMove(m, full(mlBoundary, r.state), r).result };
  };
  assert.equal(tap(0).res, 'wrong');
  const right = tap(11);
  assert.equal(right.res, 'correct');
  assert.equal(reactionFor(tap(0).res).pose, 'encourage');
  assert.equal(reactionFor(right.res).pose, 'celebrate');
});

test('reactions: cheer-up lines never repeat back to back', () => {
  assert.ok(CHEER_UPS.length >= 4 && CHEER_UPS.length <= 6);
  let last = -1;
  for (let k = 0; k < 500; k += 1) {
    const i = nextCheerUp(last);
    assert.ok(i >= 0 && i < CHEER_UPS.length);
    assert.notEqual(i, last);
    last = i;
  }
  for (const r of [0, 0.2, 0.5, 0.99]) for (let l = 0; l < CHEER_UPS.length; l += 1) assert.notEqual(nextCheerUp(l, () => r), l);
});

// Phase 4 point 4, by hand. The start: S1 Riya D1 ISE Dr. Rao, S2 Arjun D1 ISE Dr. Rao, S3 Diya D2 CSE Dr. Iyer (3 rows).
// Split: students(usn, name, dept_id) 3 rows, depts(dept_id, dept_name, hod) 2 rows (D1 once). Join on dept_id:
// S1 and S2 meet D1, S3 meets D2 = 3 rows, the same 3: none lost, none extra. A join without the key would pair 3 x 2 = 6.
test('3NF: joining the split tables again gives back exactly the rows we started with', () => {
  const at = (...actions) => full(nfTransitive, actions.reduce((s, a) => nfTransitive.reduce(s, a).state, nfTransitive.init()));
  const arrows = [{ type: 'drawArrow', arrow: 'arrow-usn-dept' }, { type: 'drawArrow', arrow: 'arrow-dept-name' }];
  const split = at(...arrows, { type: 'split' });
  assert.deepEqual(split.students.map((r) => `${r.usn} ${r.name} ${r.dept_id}`), ['S1 Riya D1', 'S2 Arjun D1', 'S3 Diya D2']);
  assert.deepEqual(split.depts.map((r) => `${r.dept_id} ${r.dept_name} ${r.hod}`), ['D1 ISE Dr. Rao', 'D2 CSE Dr. Iyer']);
  assert.equal(split.lossless, false, 'nothing is joined yet');
  const back = at(...arrows, { type: 'split' }, { type: 'rejoin' });
  assert.deepEqual(back.joinedRows.map((r) => `${r.usn} ${r.name} ${r.dept_id} ${r.dept_name} ${r.hod}`),
    ['S1 Riya D1 ISE Dr. Rao', 'S2 Arjun D1 ISE Dr. Rao', 'S3 Diya D2 CSE Dr. Iyer']);
  assert.deepEqual([back.joinedCount, back.lostCount, back.extraCount, back.lossless], [3, 0, 0, true]);
  // With the new HOD first: the start and the join both say Dr. Menon for ISE, still 3 rows and lossless.
  const menon = at({ type: 'updateHod' }, ...arrows, { type: 'split' }, { type: 'rejoin' });
  assert.deepEqual(menon.joinedRows.map((r) => r.hod), ['Dr. Menon', 'Dr. Menon', 'Dr. Iyer']);
  assert.equal(menon.lossless, true);
  // Joining before the split is refused.
  assert.ok(nfTransitive.reduce(nfTransitive.init(), { type: 'rejoin' }).reject);
  // compareRows sees a lost row and an extra one: a join that drops S3 and repeats S1.
  const { STUDENT_ROWS, COLUMNS, compareRows, joinOn } = nfTransitive;
  const bad = compareRows(STUDENT_ROWS, [STUDENT_ROWS[0], STUDENT_ROWS[0], STUDENT_ROWS[1]], COLUMNS);
  assert.deepEqual([bad.lost.map((r) => r.usn), bad.extra.length], [['S3'], 1]);
  // joinOn on the reference data of docs/PHASE4_GAPS.md: students A, B, C and marks A 80, A 90, B 60 join into 3 rows.
  assert.equal(joinOn([{ sid: 'A' }, { sid: 'B' }, { sid: 'C' }], [{ sid: 'A', mark: 80 }, { sid: 'A', mark: 90 }, { sid: 'B', mark: 60 }], 'sid').length, 3);
  assert.equal(nfTransitive.narrate({ type: 'rejoin' }, split, back), 'Joined on dept_id: 3 rows, the same 3 we started with. None lost, none extra: the split lost nothing.');
  const m = sceneOf('ise4_dbms_normalization_scene.json').chapters.find((c) => c.id === 'ch-3nf').missions.at(-1);
  assert.deepEqual([m.id, m.added_later, m.predict.answer], ['3nf-5', true, '3']);
});

// Phase 4 point 6, by hand. The reflex room: 6 x 4, no walls, dirt at 3,0 5,2 2,2 1,1; the robot starts at 0,0 facing E.
// Simple reflex, 40 steps: forward to 3,0, Suck (step 4); on to 5,0, bump (7), turn S (8); 5,2 Suck (11); 5,3, bump (13), turn W (14);
// along the bottom to 0,3, bump (20), turn N (21); up to 0,0, bump (25), turn E (26); along the top to 5,0, bump (32), turn S (33);
// down to 5,3, bump (37), turn W (38); 4,3 and 3,3 (40). 2 Sucks + 6 turns, so 32 moves forward (bumps included); cleaned 2.
// Random turns, 40 steps, from its fixed seed (each step written out): T F T B T F B T T T F F F S T B T F F T B T T B T B T F T B T F T F F T B T F F
// (T turn, F forward, B forward into a wall, S suck): 13 F + 8 B = 21 moves forward, 18 turns, 1 Suck (3,0 at step 14).
// Score = 10 x cleaned - cost x moves: cost 0: 20 against 10; cost 1: -12 against -11; cost 2: -44 against -32; cost 3: -76 against -53.
test('agents: the price of a move decides which robot scores better', () => {
  const room = { dirt: ['3,0', '5,2', '2,2', '1,1'] };
  let s = agentWorld.init({ ...room, agent: 'random' }); const log = [];
  for (let i = 0; i < 40; i++) { s = agentWorld.reduce(s, { type: 'step' }).state; log.push(s.lastAction === 'Suck' ? 'S' : s.lastAction === 'Forward' ? 'F' : s.lastAction === 'Forward (bump!)' ? 'B' : 'T'); }
  assert.equal(log.join(' '), 'T F T B T F B T T T F F F S T B T F F T B T T B T B T F T B T F T F F T B T F F');
  const at = (cost) => full(agentWorld, agentWorld.reduce(agentWorld.init({ ...room, agent: 'reflex' }), { type: 'setMoveCost', cost }).state);
  const table = (cost) => at(cost).scores.map((r) => [r.agent, r.cleaned, r.moves, r.score]);
  assert.deepEqual(table(0), [['reflex', 2, 32, 20], ['random', 1, 21, 10]]);
  assert.deepEqual(table(1), [['reflex', 2, 32, -12], ['random', 1, 21, -11]]);
  assert.deepEqual(table(2), [['reflex', 2, 32, -44], ['random', 1, 21, -32]]);
  assert.deepEqual(table(3), [['reflex', 2, 32, -76], ['random', 1, 21, -53]]);
  assert.deepEqual([0, 1, 2, 3].map((c) => at(c).winner), ['reflex', 'random', 'random', 'random']);
  // No price set: no race, no winner; an unknown price is ignored; the price stays when the robot changes.
  assert.deepEqual([full(agentWorld, agentWorld.init(room)).winner, full(agentWorld, agentWorld.init(room)).scores], [null, []]);
  assert.equal(agentWorld.reduce(agentWorld.init(room), { type: 'setMoveCost', cost: 7 }).state.moveCost, null);
  assert.equal(agentWorld.reduce(at(2), { type: 'setAgent', agent: 'random' }).state.moveCost, 2);
  assert.equal(agentWorld.narrate({ type: 'setMoveCost' }, at(0), at(1)), 'A move costs 1. The random-turn robot wins: -12 against -11.');
  const m = sceneOf('ise4_ai_agents_scene.json').chapters.find((c) => c.id === 'ch-agent-reflex').missions.at(-1);
  assert.deepEqual([m.id, m.added_later, m.predict.answer], ['agent-cost', true, 'random']);
});

// Phase 4 point 7, by hand. P → Q is false only when P is true and Q is false: tt T, tf F, ft T, ff T.
// The world: c starts big blue triangle; s3 is Big(c) -> Red(c), so P = Big(c), Q = Red(c).
// startTable makes both false: c small (big is P, so the other size), c stays blue (its own colour, not red): the row ff.
// Switch Q: c red, row ft. Switch P: c big red, row tt. Switch Q: c big blue, row tf (where the chapter started).
test('logic: all four rows of P → Q, and only P true with Q false is false', () => {
  const props = sceneOf('ise4_ai_logic_scene.json').chapters.find((c) => c.id === 'ch-logic-props');
  const go = (s, a) => logicWorld.reduce(s, a).state;
  const c = (s) => s.objects.find((o) => o.id === 'c');
  assert.deepEqual([logicWorld.impliesRow('tt'), logicWorld.impliesRow('tf'), logicWorld.impliesRow('ft'), logicWorld.impliesRow('ff')], [true, false, true, true]);
  let s = go(logicWorld.init(props.scene.config), { type: 'startTable', stmt: 's3' });
  assert.deepEqual([c(s).size, c(s).color, full(logicWorld, s).table.current], ['small', 'blue', 'ff']);
  // Nothing shows before a guess, and the statement's own light is hidden too.
  assert.deepEqual([full(logicWorld, s).table.shownCount, full(logicWorld, s).table.hideCurrent], [0, true]);
  s = go(s, { type: 'guessRow', row: 'ff', value: false });
  assert.equal(go(s, { type: 'guessRow', row: 'ff', value: true }).table.guesses.ff, false); // a guess cannot be changed
  let d = full(logicWorld, s);
  assert.deepEqual(d.table.rows.find((r) => r.row === 'ff'), { row: 'ff', p: false, q: false, guess: false, value: true, right: false });
  assert.equal(d.table.wrongGuesses, 1);
  // Guessed but not yet visited: still hidden.
  s = go(s, { type: 'guessRow', row: 'tf', value: false });
  assert.equal(full(logicWorld, s).table.rows.find((r) => r.row === 'tf').value, null);
  s = go(s, { type: 'switchSide', side: 'q' });
  assert.deepEqual([c(s).color, full(logicWorld, s).table.current, full(logicWorld, s).truth.s3], ['red', 'ft', true]);
  s = go(s, { type: 'guessRow', row: 'ft', value: true });
  s = go(s, { type: 'switchSide', side: 'p' });
  assert.deepEqual([c(s).size, c(s).color, full(logicWorld, s).table.current, full(logicWorld, s).truth.s3], ['big', 'red', 'tt', true]);
  s = go(s, { type: 'guessRow', row: 'tt', value: true });
  assert.equal(full(logicWorld, s).tableDone, false);
  const before = full(logicWorld, s);
  s = go(s, { type: 'switchSide', side: 'q' });
  d = full(logicWorld, s);
  assert.deepEqual([c(s).size, c(s).color, d.table.current, d.truth.s3], ['big', 'blue', 'tf', false]);
  assert.deepEqual(d.table.rows.map((r) => [r.row, r.value]), [['tt', true], ['tf', false], ['ft', true], ['ff', true]]);
  assert.deepEqual([d.tableDone, d.table.shownCount, d.table.falseRows, d.table.wrongGuesses], [true, 4, ['tf'], 1]);
  assert.equal(logicWorld.narrate({ type: 'switchSide', side: 'q' }, before, d), 'All four rows: only Big(c) true with Red(c) false makes Big(c) → Red(c) false.');
  // Tapping the world moves through the rows too; without the table nothing changes; a statement that is not P → Q is refused.
  const plain = logicWorld.init(props.scene.config);
  assert.equal(go(plain, { type: 'switchSide', side: 'p' }), plain);
  assert.equal(go(plain, { type: 'startTable', stmt: 's2' }), plain);
  const tapped = go(go(go(plain, { type: 'startTable', stmt: 's3' }), { type: 'setTool', tool: 'size' }), { type: 'tapObject', id: 'c' });
  assert.deepEqual(tapped.table.visited, ['ff', 'tf']);
  const m = props.missions.at(-1);
  assert.deepEqual([m.id, m.added_later, m.predict.answer], ['logic-rows', true, 'tf']);
});

// Phase 4, the changed example for overfitting, by hand. The emails "odd": 14 training, 8 new.
// Memorizer (nearest training email) on the new ones: 7.2,4.6 and 8,5.4 are nearest 7.6,5 (normal), so both
// spam are missed; 2.8,3.4 and 2,2.8 are nearest 2.4,3.2 (spam), so both normal are flagged; the other four
// are nearest an email of their own kind. 4 of 8 = 50%; on training it is 14 of 14.
// Line x > t: at t = 5 the two odd training emails are wrong, 12 of 14; every new email is right, 8 of 8.
// At t = 3 the new normal email 3.4,6 is flagged: 7 of 8. All 8 need 3.4 <= t < 6.8.
test('ml: the changed example for overfitting, by hand', () => {
  const at = (cfg, acts = []) => full(mlBoundary, acts.reduce((s, a) => mlBoundary.reduce(s, a).state, mlBoundary.init({ data: 'odd', ...cfg })));
  const memo = at({ t: 3, model: 'memorize', showTest: true });
  assert.deepEqual([memo.model, memo.showTest, memo.accuracy, memo.testAccuracy], ['memorize', true, 1, 0.5]);
  const line = (t) => at({ t, model: 'memorize', showTest: true }, [{ type: 'setModel', model: 'line' }]);
  assert.deepEqual([line(5).accuracy, line(5).testAccuracy, line(5).errors], [12 / 14, 1, [6, 13]]);
  assert.equal(line(3).testAccuracy, 7 / 8);
  assert.deepEqual([3.3, 3.4, 6.7, 6.8].map((t) => line(t).testAccuracy), [7 / 8, 1, 1, 7 / 8]);
  assert.deepEqual([memo.lineTestAccuracy, memo.memorizeTestAccuracy], [7 / 8, 0.5]);
  // Without the new options a scene still starts as before.
  assert.deepEqual([mlBoundary.init({ data: 'noisy' }).model, mlBoundary.init({ data: 'noisy' }).showTest], ['line', false]);
});

// Phase 4, the changed example for PEAS: a self-driving taxi, 8 cards, 2 to each slot. Passenger rating is P:
// the taxi is scored by it after the trip and does not act on it. A taxi has no "switch on" view.
test('agents: the PEAS changed example is a taxi with its own cards', () => {
  let s = agentPeas.init({ agent: 'taxi' });
  const wrong = agentPeas.reduce(agentPeas.reduce(s, { type: 'select', card: 'rating' }).state, { type: 'place', slot: 'S' });
  assert.equal(wrong.reject.line, 'Not Sensors. The passenger rates the trip afterwards to score the taxi; it does not steer by it: a PERFORMANCE measure.');
  assert.equal(agentPeas.reduce(s, { type: 'select', card: 'wheels' }).state.selected, null); // a robot card is not a taxi card
  for (const [card, slot] of [['cameras', 'S'], ['gps', 'S'], ['steering', 'A'], ['pedals', 'A'], ['safe-arrival', 'P'], ['rating', 'P'], ['roads', 'E'], ['pedestrians', 'E']]) {
    s = agentPeas.reduce(agentPeas.reduce(s, { type: 'select', card }).state, { type: 'place', slot }).state;
  }
  const d = full(agentPeas, s);
  assert.deepEqual([d.sensors, d.actuators, d.performance, d.environment, d.placedCount, d.allPlaced],
    [['cameras', 'gps'], ['steering', 'pedals'], ['safe-arrival', 'rating'], ['roads', 'pedestrians'], 8, true]);
  assert.equal(agentPeas.reduce(s, { type: 'switchOn' }).state.on, false);
  assert.deepEqual([agentPeas.init().agent, agentPeas.init({ agent: 'nope' }).agent], ['robot', 'robot']);
});

// Phase 4, the Normalization changed examples, by hand.
// 1NF clubs: Kabir {Chess, Drama, Music}, Meera {Chess}, Tara {Music, Coding}: lists in K1 and K3; 3 + 1 + 2 = 6 rows.
// 2NF projects: P1's budget 200,000 is in W1, W3, W4 (3 rows); split: employees E1 Asha, E2 Ravi, E3 Neha;
//   projects P1 200,000, P2 500,000; works_on keeps all 4 rows with their hours.
// 3NF staff: B1 Pune Ms. Kale in X1, X3, X4 (3 rows); a new manager rewrites 3 rows; the split and join give 4 rows back.
test('normalization: the changed examples run on other data, counted by hand', () => {
  const go = (mod, s, acts) => acts.reduce((x, a) => mod.reduce(x, a).state, s);
  let s = nfAtomic.init({ case: 'clubs' });
  assert.equal(nfAtomic.reduce(s, { type: 'split' }).reject.line, 'Flag every cell that holds a list first, then split.');
  assert.ok(nfAtomic.reduce(s, { type: 'flagCell', row: 'K2' }).reject);
  s = go(nfAtomic, s, [{ type: 'flagCell', row: 'K1' }, { type: 'flagCell', row: 'K3' }, { type: 'split' }]);
  let d = full(nfAtomic, s);
  assert.deepEqual([d.rowCount, d.listsFound, nfAtomic.atomicRows(s).map((r) => r.phone)], [6, true, ['Chess', 'Drama', 'Music', 'Chess', 'Music', 'Coding']]);
  assert.equal(go(nfAtomic, s, [{ type: 'addPhone' }]).phoneAdded, false);
  // The original chapter still splits without flags into 5 rows.
  assert.equal(full(nfAtomic, go(nfAtomic, nfAtomic.init(), [{ type: 'split' }])).rowCount, 5);

  s = nfPartial.init({ case: 'projects' });
  assert.equal(nfPartial.reduce(s, { type: 'tapFeeRow', row: 'W2' }).reject.line, 'That row is for project P2. Find every row that writes P1\'s budget.');
  s = go(nfPartial, s, ['W1', 'W3'].map((row) => ({ type: 'tapFeeRow', row })));
  assert.equal(full(nfPartial, s).feeAllFound, false);
  s = go(nfPartial, s, [{ type: 'tapFeeRow', row: 'W4' }]);
  assert.deepEqual([full(nfPartial, s).feeDupCount, full(nfPartial, s).feeAllFound], [3, true]);
  assert.deepEqual(nfPartial.splitTables(s).map((t) => [t.name, t.rows]), [
    ['employees', ['E1 · Asha', 'E2 · Ravi', 'E3 · Neha']], ['projects', ['P1 · 200,000', 'P2 · 500,000']],
    ['works_on', ['E1 P1 · 10', 'E1 P2 · 6', 'E2 P1 · 12', 'E3 P1 · 8']]]);
  assert.deepEqual(nfPartial.splitTables(nfPartial.init()).map((t) => t.rows), [['S1 · Riya', 'S2 · Arjun'], ['C1 · 4,500', 'C2 · 5,000'], ['S1 C1 · 88', 'S1 C2 · 74', 'S2 C1 · 91']]);

  s = nfTransitive.init({ case: 'staff' });
  assert.ok(nfTransitive.reduce(s, { type: 'tapDupRow', row: 'X2' }).reject);
  s = go(nfTransitive, s, ['X1', 'X3', 'X4'].map((row) => ({ type: 'tapDupRow', row })));
  assert.deepEqual([full(nfTransitive, s).dupCount, full(nfTransitive, s).dupAllFound], [3, true]);
  s = go(nfTransitive, s, [{ type: 'updateHod' }]);
  assert.deepEqual(['X1', 'X2', 'X3', 'X4'].map((r) => full(nfTransitive, s).hodOf(r)), ['Mr. Shah', 'Mr. Dias', 'Mr. Shah', 'Mr. Shah']);
  s = go(nfTransitive, s, [{ type: 'drawArrow', arrow: 'arrow-usn-dept' }, { type: 'drawArrow', arrow: 'arrow-dept-name' }, { type: 'split' }, { type: 'rejoin' }]);
  d = full(nfTransitive, s);
  assert.deepEqual([d.depts.map((x) => `${x.dept_id} ${x.dept_name} ${x.hod}`), d.joinedCount, d.lossless], [['B1 Pune Mr. Shah', 'B2 Goa Mr. Dias'], 4, true]);
  assert.equal(full(nfTransitive, nfTransitive.init()).dupAllFound, false);
});

// Phase 4, the ER changed examples, by hand.
// Keys, timetable R1 Mon 9:00 Lab1 DBMS · R2 Mon 9:00 Lab2 AI · R3 Mon 11:00 Lab1 AI · R4 Tue 9:00 Lab1 DBMS.
// Every single column repeats (Mon x3, 9:00 x3, Lab1 x3, DBMS x2, AI x2) and every pair repeats:
// day+slot R1 R2, day+room R1 R3, day+course R2 R3, slot+room R1 R4, slot+course R1 R4, room+course R1 R4.
// So the smallest keys take 3 columns: day+slot+room, day+slot+course and day+room+course are unique; slot+room+course
// is not (R1 and R4 are both 9:00 Lab1 DBMS). All four columns are unique but not minimal.
// ER: Department 1 — N Doctor. Library: 3 entity tables + borrows + writes = 5.
test('ER: the changed examples run on other data, checked by hand', () => {
  const cols = ['day', 'slot', 'room', 'course'];
  const at = (set) => full(erKeys, set.reduce((s, col) => erKeys.reduce(s, { type: 'toggleCol', col }).state, erKeys.init({ case: 'timetable' })));
  assert.deepEqual(cols.map((c) => at([c]).unique), [false, false, false, false]);
  const pairs = [['day', 'slot'], ['day', 'room'], ['day', 'course'], ['slot', 'room'], ['slot', 'course'], ['room', 'course']];
  assert.deepEqual(pairs.map((p) => at(p).clashes), [['R1', 'R2'], ['R1', 'R3'], ['R2', 'R3'], ['R1', 'R4'], ['R1', 'R4'], ['R1', 'R4']]);
  const triples = [['day', 'slot', 'room'], ['day', 'slot', 'course'], ['day', 'room', 'course'], ['slot', 'room', 'course']];
  assert.deepEqual(triples.map((t) => [at(t).unique, at(t).minimal]), [[true, true], [true, true], [true, true], [false, false]]);
  assert.deepEqual([at(cols).unique, at(cols).minimal], [true, false]);
  assert.equal(erKeys.reduce(erKeys.init({ case: 'timetable' }), { type: 'toggleCol', col: 'usn' }).state.keySet.length, 0);
  assert.deepEqual([full(erKeys, erKeys.reduce(erKeys.init(), { type: 'toggleCol', col: 'usn' }).state).minimal], [true]);

  let s = erBuild.init({ case: 'hospital' });
  s = erBuild.reduce(erBuild.reduce(s, { type: 'setCard', side: 'left', value: '1' }).state, { type: 'setCard', side: 'right', value: 'N' }).state;
  assert.deepEqual([full(erBuild, s).oneToMany, full(erBuild, s).mn], [true, false]);
  assert.equal(erBuild.narrate({ type: 'tapShape', shape: 'shape-student' }, full(erBuild, s), full(erBuild, erBuild.reduce(s, { type: 'tapShape', shape: 'shape-student' }).state)).split(' is ')[0], 'Department');

  s = erMap.init({ case: 'library' });
  assert.ok(erMap.reduce(s, { type: 'countTables' }).reject);
  s = [{ type: 'makeTable', entity: 'Member' }, { type: 'makeTable', entity: 'Book' }, { type: 'makeTable', entity: 'Author' }, { type: 'makeJunction', rel: 'borrows' }]
    .reduce((x, a) => erMap.reduce(x, a).state, s);
  assert.deepEqual([full(erMap, s).tableCount, erMap.reduce(s, { type: 'countTables' }).reject.highlight], [4, ['make-junction-writes']]);
  s = erMap.reduce(erMap.reduce(s, { type: 'makeJunction', rel: 'writes' }).state, { type: 'countTables' }).state;
  assert.deepEqual([full(erMap, s).tableCount, s.counted], [5, true]);
  assert.equal(erMap.reduce(erMap.init({ case: 'library' }), { type: 'makeTable', entity: 'Dept' }).state.tables.length, 0);
});

// Phase 4, the Introduction to DBMS changed examples, by hand.
// Files, loans: L1 Meera, L2 Tara, L3 Kabir, L4 Meera, L5 Kabir. Only Tara has one row, so only deleting L2 loses a member.
// Levels, hospital: 2 views (external), 1 schema (conceptual), hash index and sort order (internal): 2 + 1 + 2 = 5.
// Models, library tree: Meera {Dune, Emma}, Kabir {Dune}, Tara {Odyssey, Dune}: Dune 3 times, Emma and Odyssey once.
test('intro: the changed examples run on other data, counted by hand', () => {
  let s = dbFiles.init({ case: 'library' });
  for (const row of ['L1', 'L3', 'L4', 'L5']) assert.ok(dbFiles.reduce(s, { type: 'deleteRow', row }).reject, row);
  s = dbFiles.reduce(s, { type: 'deleteRow', row: 'L2' }).state;
  assert.deepEqual([s.deleted, full(dbFiles, s).lostStudent], ['L2', true]);
  assert.equal(dbFiles.reduce(dbFiles.init({ case: 'library' }), { type: 'switchView', view: 'db' }).state.view, 'file');
  assert.deepEqual([full(dbFiles, dbFiles.reduce(dbFiles.init(), { type: 'deleteRow', row: 'O5' }).state).lostStudent], [true]);

  const placed = [['card-doctor-view', 'external'], ['card-billing-view', 'external'], ['card-patient', 'conceptual'], ['card-hash', 'internal'], ['card-sorted', 'internal']]
    .reduce((x, [card, level]) => dbLevels.reduce(x, { type: 'place', card, level }).state, dbLevels.init({ case: 'hospital' }));
  const d = full(dbLevels, placed);
  assert.deepEqual([d.placedCount, d.allPlaced, d.perLevel], [5, true, { external: 2, conceptual: 1, internal: 2 }]);
  assert.equal(dbLevels.reduce(dbLevels.init({ case: 'hospital' }), { type: 'place', card: 'card-sorted', level: 'conceptual' }).reject.line,
    'How the records lie on disk is storage. No user query mentions it. Which level is that?');
  assert.equal(full(dbLevels, dbLevels.init()).cards.length, 3);

  let m = dbModels.init({ case: 'library' });
  const nodes = dbModels.CASES.library.tree.flatMap((t) => t.courses);
  assert.deepEqual(['Dune', 'Emma', 'Odyssey'].map((b) => nodes.filter((x) => x === b).length), [3, 1, 1]);
  assert.ok(dbModels.reduce(m, { type: 'tapNode', node: 'tree-Meera-Emma' }).reject);
  m = ['Meera', 'Kabir'].reduce((x, who) => dbModels.reduce(x, { type: 'tapNode', node: `tree-${who}-Dune` }).state, m);
  assert.equal(full(dbModels, m).dupAllFound, false);
  m = dbModels.reduce(m, { type: 'tapNode', node: 'tree-Tara-Dune' }).state;
  assert.deepEqual([full(dbModels, m).dupCount, full(dbModels, m).dupAllFound], [3, true]);
  assert.equal(dbModels.reduce(m, { type: 'setModel', model: 'tables' }).state.model, 'tree');
});

// Phase 4, BCNF by hand. teaching: R1 Asha DBMS Dr. Rao · R2 Ravi DBMS Dr. Rao · R3 Asha AI Dr. Iyer · R4 Neha DBMS Dr. Sen · R5 Ravi AI Dr. Iyer.
// {student, course} -> instructor holds: the five pairs Asha-DBMS, Ravi-DBMS, Asha-AI, Neha-DBMS, Ravi-AI are all different.
// instructor -> course holds: Rao DBMS (R1, R2), Iyer AI (R3, R5), Sen DBMS (R4). course -> instructor does not: DBMS has Rao and Sen.
// Keys: {student, course} decides instructor; {student, instructor} decides course through instructor -> course. No single column
// is a key, {course, instructor} lacks student. So every column is part of a key: 3NF. instructor is not a key (Dr. Rao: R1 and R2): not BCNF.
// Dr. Iyer moves to ML: R3 and R5 change (2 rows). Split: teaches Rao DBMS, Iyer AI, Sen DBMS (3 rows); takes keeps all 5 pairs; joined on
// instructor the 5 rows come back (lossless). Add Asha-Dr. Sen: takes has 6 rows, no pair repeats; teaches is unchanged; joined, Asha has
// DBMS with Dr. Rao (R1) and with Dr. Sen (new): {student, course} -> instructor is broken, and no single table could see it.
// addresses: A1 MG Road Pune 411001 · A2 FC Road Pune 411004 · A3 MG Road Bengaluru 560001 · A4 Brigade Road Bengaluru 560001 ·
// A5 JM Road Pune 411004. zips after the split: 411001 Pune, 411004 Pune, 560001 Bengaluru (3 rows). MG Road + 411004: MG Road, Pune twice.
test('BCNF: the dependencies, keys, normal forms, split and the lost dependency, counted by hand', () => {
  const go = (s, acts) => acts.reduce((x, a) => nfBcnf.reduce(x, a).state, s);
  const T = nfBcnf.CASES.teaching.rows; const cols = nfBcnf.COLUMNS;
  assert.deepEqual([nfBcnf.holds(['student', 'course'], ['instructor'], T), nfBcnf.holds(['instructor'], ['course'], T), nfBcnf.holds(['course'], ['instructor'], T)], [true, true, false]);
  assert.deepEqual(nfBcnf.counterexample(['course'], ['instructor'], T).map((r) => r.id), ['R1', 'R4']);
  const fds = [{ lhs: ['student', 'course'], rhs: ['instructor'] }, { lhs: ['instructor'], rhs: ['course'] }];
  assert.deepEqual([...nfBcnf.closure(['student', 'instructor'], fds)].sort(), ['course', 'instructor', 'student']);
  assert.deepEqual([...nfBcnf.closure(['course', 'instructor'], fds)].sort(), ['course', 'instructor']);
  assert.deepEqual(nfBcnf.keysOf(cols, fds), [['student', 'course'], ['student', 'instructor']]);
  assert.deepEqual(nfBcnf.normalForms(cols, fds), { third: true, bcnf: false });
  assert.deepEqual(nfBcnf.normalForms(cols, [fds[0]]), { third: true, bcnf: true }, 'without instructor -> course it would be BCNF');
  assert.equal(nfBcnf.NOT_KEY, 'fd-det');

  let s = nfBcnf.init();
  let r = nfBcnf.reduce(s, { type: 'drawArrow', arrow: 'fd-wrong' });
  assert.deepEqual([r.reject.line, r.reject.highlight], ['DBMS has two instructors: Dr. Rao and Dr. Sen. course does not decide instructor.', ['bcnf-row-R1', 'bcnf-row-R4']]);
  assert.ok(nfBcnf.reduce(s, { type: 'pickDeterminant', arrow: 'fd-det' }).reject, 'arrows first');
  assert.ok(nfBcnf.reduce(s, { type: 'split' }).reject, 'the determinant first');
  s = go(s, [{ type: 'drawArrow', arrow: 'fd-key' }]); assert.equal(full(nfBcnf, s).arrowsDone, false);
  s = go(s, [{ type: 'drawArrow', arrow: 'fd-det' }]); let d = full(nfBcnf, s);
  assert.deepEqual([d.arrowsDone, d.in3nf, d.inBcnf, d.keys], [true, true, false, [['student', 'course'], ['student', 'instructor']]]);
  r = nfBcnf.reduce(s, { type: 'pickDeterminant', arrow: 'fd-key' }); assert.equal(r.reject.line, '{student, course} is a key: every row has its own pair. A key may decide anything.');
  s = go(s, [{ type: 'pickDeterminant', arrow: 'fd-det' }, { type: 'updateCourse' }]); d = full(nfBcnf, s);
  assert.deepEqual([d.detFound, d.changedRows], [true, 2]);
  assert.ok(nfBcnf.reduce(s, { type: 'addRow' }).reject, 'split first');
  s = go(s, [{ type: 'split' }]); d = full(nfBcnf, s);
  assert.deepEqual([d.teaches.map((x) => `${x.instructor} ${x.course}`), d.takesCount, d.lossless, d.clash], [['Dr. Rao DBMS', 'Dr. Iyer ML', 'Dr. Sen DBMS'], 5, true, []]);
  s = go(s, [{ type: 'addRow' }]); d = full(nfBcnf, s);
  assert.deepEqual([d.takesCount, d.teachesCount, new Set(d.takes.map((x) => `${x.student}|${x.instructor}`)).size, d.clash, d.lostShown],
    [6, 3, 6, [{ student: 'Asha', course: 'DBMS', instructors: ['Dr. Rao', 'Dr. Sen'] }], true]);
  // Without the course change the split gives AI for Dr. Iyer, and the join still gives all 5 rows.
  d = full(nfBcnf, go(nfBcnf.init(), [...SOLUTIONS['bcnf-1'], ...SOLUTIONS['bcnf-2'], { type: 'split' }]));
  assert.deepEqual([d.teaches.map((x) => `${x.instructor} ${x.course}`), d.lossless], [['Dr. Rao DBMS', 'Dr. Iyer AI', 'Dr. Sen DBMS'], true]);

  s = nfBcnf.init({ case: 'address' });
  assert.equal(nfBcnf.reduce(s, { type: 'drawArrow', arrow: 'fd-wrong' }).reject.line, 'Pune has two zips: 411001 and 411004. city does not decide zip.');
  assert.equal(nfBcnf.reduce(s, { type: 'updateCourse' }).state.updated, false, 'no course change in this case');
  s = go(s, [{ type: 'drawArrow', arrow: 'fd-key' }, { type: 'drawArrow', arrow: 'fd-det' }, { type: 'pickDeterminant', arrow: 'fd-det' }, { type: 'split' }]); d = full(nfBcnf, s);
  assert.deepEqual([d.in3nf, d.inBcnf, d.teaches.map((x) => `${x.instructor} ${x.course}`), d.lossless], [true, false, ['411001 Pune', '411004 Pune', '560001 Bengaluru'], true]);
  d = full(nfBcnf, go(s, [{ type: 'addRow' }])); assert.deepEqual(d.clash, [{ student: 'MG Road', course: 'Pune', instructors: ['411001', '411004'] }]);
  assert.equal(nfBcnf.init({ case: 'nope' }).case, 'teaching');
});

// ---------- Phase 4 corrections: moves in another order than the intended one ----------
const stepOf = (file, id) => sceneOf(file).chapters.flatMap((c) => c.missions).find((m) => m.id === id);
/** Approach steps too, by id. */
const taughtOf = (file, id) => {
  const look = (o) => { if (!o || typeof o !== 'object') return null; if (o.id === id && o.success) return o; for (const v of Object.values(o)) { const r = look(v); if (r) return r; } return null; };
  return look(JSON.parse(readFileSync(new URL(`../../../../backend/scripts/content/${file}`, import.meta.url), 'utf8')));
};
const presses = (mod, s, ...actions) => actions.reduce((x, a) => mod.reduce(x, a).state, s);
const early = (mod, m, s, a) => mod.tooEarly(m, full(mod, s), a)?.line ?? null;

test('3NF: a move that belongs to a later step waits for it, so the HOD can always be changed', () => {
  const N = 'ise4_dbms_normalization_scene.json'; const [rows, chain, hod, cut, join] = ['3nf-1', '3nf-2', '3nf-3', '3nf-4', '3nf-5'].map((id) => stepOf(N, id));
  const draw = ['arrow-usn-dept', 'arrow-dept-name'].map((arrow) => ({ type: 'drawArrow', arrow })); const s = presses(nfTransitive, nfTransitive.init({}), ...SOLUTIONS['3nf-1'], ...draw);
  // What is held back: once the table is split, the HOD cannot change any more and the step could not be finished.
  assert.equal(evaluate(hod.success, full(nfTransitive, presses(nfTransitive, s, { type: 'split' }, { type: 'updateHod' }))), false);
  assert.match(early(nfTransitive, hod, s, { type: 'split' }), /change the HOD first/); assert.match(early(nfTransitive, chain, s, { type: 'split' }), /arrows first/);
  for (const a of [draw[0], { type: 'updateHod' }, { type: 'split' }, { type: 'rejoin' }]) assert.match(early(nfTransitive, rows, nfTransitive.init({}), a), /rows that repeat/, a.type);
  assert.match(early(nfTransitive, cut, s, { type: 'rejoin' }), /split the table first/i);
  // The step's own move, and every earlier one, is free; so is the split in the problem-first challenge, which starts with it.
  for (const [m, a] of [[rows, { type: 'tapDupRow', row: 'T3' }], [chain, draw[0]], [hod, { type: 'updateHod' }], [hod, draw[0]], [cut, { type: 'split' }], [cut, { type: 'updateHod' }], [join, { type: 'rejoin' }]]) assert.equal(early(nfTransitive, m, s, a), null, `${m.id} ${a.type}`);
  assert.match(early(nfTransitive, hod, nfTransitive.init({ case: 'staff' }), { type: 'split' }), /change the manager first.*Pune/);
});

test('P4-01 BCNF: "Split" before the course change is held back; the change, the split and the new row then work', () => {
  const N = 'ise4_dbms_normalization_scene.json'; const steps = [1, 2, 3, 4, 5].map((n) => stepOf(N, `bcnf-${n}`));
  const moves = [{ type: 'drawArrow', arrow: 'fd-key' }, { type: 'pickDeterminant', arrow: 'fd-det' }, { type: 'updateCourse' }, { type: 'split' }, { type: 'addRow' }];
  let s = presses(nfBcnf, nfBcnf.init({}), moves[0], { type: 'drawArrow', arrow: 'fd-det' }, moves[1]);
  const gone = full(nfBcnf, presses(nfBcnf, s, { type: 'split' }, { type: 'updateCourse' })); assert.equal(evaluate(steps[2].success, gone), false, 'what the reviewer saw: after the split the course cannot change');
  assert.match(early(nfBcnf, steps[2], s, { type: 'split' }), /change the course first/);
  s = presses(nfBcnf, s, { type: 'updateCourse' }); assert.equal(evaluate(steps[2].success, full(nfBcnf, s)), true);
  s = presses(nfBcnf, s, { type: 'split' }); assert.equal(evaluate(steps[3].success, full(nfBcnf, s)), true);
  s = presses(nfBcnf, s, { type: 'addRow' }); assert.equal(evaluate(steps[4].success, full(nfBcnf, s)), true);
  // Step n holds back exactly the moves of later steps, in every way of teaching, and says something for each.
  steps.forEach((m, i) => moves.forEach((a, k) => assert.equal(early(nfBcnf, m, nfBcnf.init({}), a) !== null, k > i, `${m.id} ${a.type}`)));
  for (const id of ['we-bcnf-3', 'pf-bcnf-3', 'st-bcnf-3']) assert.match(early(nfBcnf, taughtOf('ise4_dbms_normalization_approaches.json', id), nfBcnf.init({}), { type: 'split' }), /course first/, id);
  for (const id of ['pf-bcnf-4', 'we-tr-bcnf', 'pf-tr-bcnf']) assert.equal(early(nfBcnf, taughtOf('ise4_dbms_normalization_approaches.json', id), nfBcnf.init({}), { type: 'split' }), null, `${id} asks for the split itself`);
});

test('P4-02 LIMIT: only the top average finishes the step; ASC, no direction and an old run do not', () => {
  const run = (s) => presses(sqlOrder, s, { type: 'play' }, ...Array(7).fill({ type: 'tick', auto: true }));
  const start = presses(sqlOrder, sqlOrder.init(), { type: 'startLimit' }); const A = 'ise4_dbms_sql_approaches.json';
  const asc = { type: 'setSort', dir: 'asc' }; const desc = { type: 'setSort', dir: 'desc' }; const limit = { type: 'toggleLimit' };
  for (const m of [stepOf('ise4_dbms_sql_scene.json', 'order-6'), taughtOf(A, 'we-sql-order-limit'), taughtOf(A, 'pf-sql-order-x2')]) {
    const judge = (before, after) => judgeMove(m, full(sqlOrder, after), { prev: full(sqlOrder, before) });
    for (const s of [presses(sqlOrder, start, asc, limit), presses(sqlOrder, start, limit, asc), presses(sqlOrder, start, desc, limit)]) { // the third: DESC switched off
      const last = presses(sqlOrder, s, { type: 'play' }, ...Array(6).fill({ type: 'tick', auto: true })); const done = run(s); const r = judge(last, done);
      assert.deepEqual([full(sqlOrder, done).resultRows, r.success, r.result], [['Engineering'], false, 'wrong'], m.id); assert.match(r.why.line, /LIMIT 1 kept Engineering \(56,500\)\. Choose DESC/);
      // DESC now: the run from before no longer answers; the step is finished by playing the changed query.
      const changed = presses(sqlOrder, done, desc); assert.deepEqual([full(sqlOrder, changed).limitRan, changed.stage, judge(done, changed).success], [false, -1, false]);
      assert.deepEqual([full(sqlOrder, run(changed)).resultRows, judge(changed, run(changed)).success], [['Research'], true], m.id);
    }
    assert.equal(judge(start, run(start)).success, false, 'without LIMIT it is not finished'); assert.equal(judge(start, run(presses(sqlOrder, start, limit))).success, true, m.id);
    assert.equal(early(sqlOrder, m, start, limit), null);
  }
  // A direction changed while the query runs stops that run. Everywhere else LIMIT waits, so "six clauses" and "ORDER BY last" stay true.
  const half = presses(sqlOrder, start, limit, { type: 'play' }, { type: 'tick' }, asc); assert.deepEqual([half.playing, half.stage, half.played], [false, -1, false]);
  for (const id of ['order-1', 'order-3', 'order-4', 'order-5']) assert.match(early(sqlOrder, stepOf('ise4_dbms_sql_scene.json', id), sqlOrder.init(), limit), /six clauses/, id);
  for (const id of ['we-sql-order-try', 'pf-sql-order-1', 'pf-sql-order-t1', 'st-sql-order-a']) assert.match(early(sqlOrder, taughtOf(A, id), sqlOrder.init(), limit), /six clauses/, id);
  assert.deepEqual([sqlOrder.clearSelection(run(presses(sqlOrder, start, limit))).limit, sqlOrder.clearSelection(run(sqlOrder.init())).played], [null, true]);
});

test('P4-05 MIN: Marketing is in the answer only when LEFT JOIN keeps it; the SELECT line is the query on the screen', () => {
  const at = (...a) => full(sqlAggregate, presses(sqlAggregate, sqlAggregate.init(), ...a)); const values = (d) => Object.fromEntries(d.groups.map((g) => [g.name, g.value]));
  const min = { type: 'setAgg', agg: 'min' }; const join = { type: 'toggleLeftJoin' }; const group = { type: 'group' }; const A = 'ise4_dbms_sql_approaches.json';
  assert.deepEqual(values(at(group, min)), { Sales: 42000, Engineering: 51000, Research: 47000 }); // absent, not NULL
  for (const agg of ['sum', 'min', 'max', 'avg']) { const d = at({ type: 'startCounts' }, { type: 'setAgg', agg }); assert.equal(values(d).Marketing, null, agg); assert.ok(d.groups.some((g) => g.name === 'Marketing')); }
  for (const m of [stepOf('ise4_dbms_sql_scene.json', 'agg-7'), taughtOf(A, 'we-sql-agg-min'), taughtOf(A, 'pf-sql-agg-x3')]) {
    assert.match(m.steve.success, /Marketing (is )?NULL/); const inner = judgeMove(m, at(group, min), { prev: at(group) });
    assert.deepEqual([inner.success, inner.result, inner.why.highlight], [false, 'wrong', ['left-join-btn']], m.id); assert.match(inner.why.line, /not in the result at all/);
    assert.equal(judgeMove(m, at(group, min, join), { prev: at(group, min) }).success, true); assert.equal(judgeMove(m, at(min, join), { prev: at(join) }).success, false, 'one MIN for everyone is not it');
  }
  assert.deepEqual([[], [{ type: 'setAgg', agg: 'sum' }], [group], [group, min], [{ type: 'startCounts' }, min, { type: 'toggleCount', which: 'star' }, { type: 'toggleCount', which: 'col' }]].map((a) => sqlAggregate.selectLine(at(...a))), [
    'SELECT e.name, e.salary', 'SELECT SUM(e.salary)', 'SELECT d.dept_name', 'SELECT d.dept_name, MIN(e.salary)', 'SELECT d.dept_name, MIN(e.salary), COUNT(*), COUNT(e.salary)']);
  const on = at({ type: 'startCounts' }); assert.match(sqlAggregate.narrate(group, on, at({ type: 'startCounts' }, group)), /seven loose rows/); assert.match(sqlAggregate.narrate(group, at(group), at()), /six loose rows/);
});

test('P4-04 logic table: changing the world by hand does not say the answer of a row that is not guessed yet', () => {
  const m = stepOf('ise4_ai_logic_scene.json', 'logic-rows') ?? sceneOf('ise4_ai_logic_scene.json').chapters.flatMap((c) => c.missions).find((x) => JSON.stringify(x.on_start ?? '').includes('startTable'));
  const config = sceneOf('ise4_ai_logic_scene.json').chapters.find((c) => c.missions.some((x) => x.id === m.id)).scene.config;
  const start = presses(logicWorld, logicWorld.init(config), ...[m.on_start].flat(), { type: 'setTool', tool: 'size' }); const tap = { type: 'tapObject', id: 'c' };
  const big = presses(logicWorld, start, tap); const said = logicWorld.narrate(tap, full(logicWorld, start), full(logicWorld, big));
  assert.equal(full(logicWorld, big).truth.s3, false); assert.equal(full(logicWorld, big).table.current, 'tf'); assert.match(said, /c is now big/); assert.doesNotMatch(said, /s3|TRUE|false/); assert.match(said, /Guess this row/);
  const guessed = presses(logicWorld, start, { type: 'guessRow', row: 'tf', value: true }); const shown = presses(logicWorld, guessed, tap);
  assert.match(logicWorld.narrate(tap, full(logicWorld, guessed), full(logicWorld, shown)), /s3 turned false/, 'after the guess it is said');
});

test('agents: the step is finished by the price it asks for, whose scores Steve then says', () => {
  const A = 'ise4_ai_agents_approaches.json'; const D = 'ise4_ai_agents_scene.json'; const { config } = sceneOf(D).chapters.find((c) => c.id === 'ch-agent-reflex').scene;
  for (const m of [stepOf(D, 'agent-cost'), taughtOf(A, 'we-agent-cost'), taughtOf(A, 'pf-agent-cost')]) {
    const at = (cost) => full(agentWorld, presses(agentWorld, agentWorld.init(config), { type: 'setMoveCost', cost }));
    assert.deepEqual([0, 1, 2, 3].map((cost) => evaluate(m.success, at(cost))), [false, true, false, false], m.id); assert.match(m.goal, /1 point/); assert.match(m.steve.success, /-11 to -12/);
  }
});

test('ORDER BY without a direction is ASC, in the rows, the note and what Steve says', () => {
  const s = sqlOrder.init(); assert.deepEqual(sqlOrder.derive(s).finalOrder, ['Engineering', 'Research']); // 56,500 before 59,500
  assert.match(sqlOrder.stageRows(5, null).note, /lowest first \(no direction written means ASC\)/); assert.deepEqual(sqlOrder.stageRows(5, 'desc').rows.map((r) => r.a), ['Research', 'Engineering']);
  const on = sqlOrder.reduce(s, { type: 'setSort', dir: 'desc' }).state; const off = sqlOrder.reduce(on, { type: 'setSort', dir: 'desc' }).state; assert.equal(off.sortDir, null);
  assert.match(sqlOrder.narrate({ type: 'setSort' }, full(sqlOrder, on), full(sqlOrder, off)), /sorts ASC, lowest first: Engineering, then Research/);
});

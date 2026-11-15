// Run with: node --test src/components/scene/scene.test.mjs
// Plays every mission of the SQL scene lesson against the scene logic (no browser): each mission must
// start unsolved and be solved by its intended moves, and the wrong moves must be caught.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluate, getPath } from './engine/conditions.js';
import * as sqlTables from './scenes/SqlTablesScene.logic.js';
import * as sqlFilter from './scenes/SqlFilterScene.logic.js';
import * as sqlJoin from './scenes/SqlJoinScene.logic.js';
import * as sqlSets from './scenes/SqlSetsScene.logic.js';
import * as sqlAggregate from './scenes/SqlAggregateScene.logic.js';
import * as sqlOrder from './scenes/SqlOrderScene.logic.js';

const SCENES = { sql_tables: sqlTables, sql_filter: sqlFilter, sql_join: sqlJoin, sql_sets: sqlSets, sql_aggregate: sqlAggregate, sql_order: sqlOrder };
const content = JSON.parse(readFileSync(new URL('../../../../backend/scripts/content/ise4_dbms_sql_scene.json', import.meta.url), 'utf8'));
const scene = content.topics[0].scene;

// The moves a student makes to solve each mission, in order.
const SOLUTIONS = {
  'tables-1': [{ type: 'tapRow', id: 2 }],
  'tables-2': [{ type: 'tapCol', col: 'salary' }],
  'tables-3': [{ type: 'pickKey', col: 'id' }],
  'tables-4': [{ type: 'follow', id: 3 }],
  'filter-1': [{ type: 'setThreshold', value: 47000 }],
  'filter-2': [{ type: 'setThreshold', value: 50000 }],
  'filter-3': [{ type: 'fold', col: 'id' }, { type: 'fold', col: 'dept_id' }],
  'filter-4': [{ type: 'fold', col: 'salary' }],
  'filter-5': [{ type: 'setThreshold', value: 60000 }],
  'join-1': [{ type: 'drop', emp: 1, dept: 10 }],
  'join-2': [[2, 10], [3, 20], [4, 20], [5, 30], [6, 30]].map(([emp, dept]) => ({ type: 'drop', emp, dept })),
  'join-3': [{ type: 'drop', emp: 7, dept: 40 }],
  'join-4': [{ type: 'run', mode: 'inner' }],
  'join-5': [{ type: 'run', mode: 'left' }],
  'sets-1': [{ type: 'setOp', op: 'union' }],
  'sets-2': [{ type: 'setOp', op: 'intersect' }],
  'sets-3': [{ type: 'setOp', op: 'except' }],
  'sets-4': [{ type: 'flip' }],
  'sets-5': [{ type: 'tryCompat' }],
  'agg-1': [{ type: 'group' }],
  'agg-2': [{ type: 'setAgg', agg: 'avg' }],
  'agg-3': [{ type: 'setHaving', value: 50000 }],
  'agg-4': [{ type: 'tryWhereAvg' }],
  'agg-5': [{ type: 'setHaving', value: 58000 }],
  'order-1': [{ type: 'play' }, ...Array(6).fill({ type: 'tick', auto: true })],
  'order-2': ['FROM', 'WHERE', 'GROUP BY', 'HAVING', 'SELECT', 'ORDER BY'].map((clause) => ({ type: 'tapClause', clause })),
  'order-3': [{ type: 'setSort', dir: 'desc' }],
  'order-4': [{ type: 'tryAlias', where: 'order' }],
  'order-5': [{ type: 'tryAlias', where: 'where' }],
};

const full = (mod, s) => ({ ...s, ...mod.derive(s) });

test('every mission has a scripted solution', () => {
  const ids = scene.chapters.flatMap((c) => c.missions.map((m) => m.id));
  assert.deepEqual(ids.filter((id) => !SOLUTIONS[id]), []);
});

for (const ch of scene.chapters) {
  test(`${ch.id}: each mission starts unsolved and its moves solve it`, () => {
    const mod = SCENES[ch.scene.kind];
    let s = mod.init(ch.scene.config ?? {});
    for (const m of ch.missions) {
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
    }
  });
}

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

test('conditions grammar', () => {
  const st = { a: { b: 3 }, list: ['x', 'y'], flag: false };
  assert.equal(evaluate({ path: 'a.b', op: 'gte', value: 3 }, st), true);
  assert.equal(evaluate({ path: 'list', op: 'set_eq', value: ['y', 'x'] }, st), true);
  assert.equal(evaluate({ all: [{ path: 'flag', op: 'falsy' }, { not: { path: 'list', op: 'includes', value: 'z' } }] }, st), true);
  assert.equal(evaluate({ any: [{ path: 'a.b', op: 'lt', value: 3 }, { path: 'list', op: 'len_eq', value: 3 }] }, st), false);
});

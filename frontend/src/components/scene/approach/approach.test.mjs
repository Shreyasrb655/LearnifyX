// Run with: node --test src/components/scene/approach/approach.test.mjs
// Phase 11 harness: plays every step of every approach (and every misconception mini-lesson) against
// the scene logic, in the order the engine runs them. Discovery is the scene itself and stays covered
// by scene.test.mjs; here its misconception triggers are checked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluate, getPath } from '../engine/conditions.js';
import { judgeMove } from '../engine/reactions.js';
import * as bayesDots from '../scenes/BayesDotsScene.logic.js';
import * as sqlTables from '../scenes/SqlTablesScene.logic.js';
import * as sqlFilter from '../scenes/SqlFilterScene.logic.js';
import * as sqlJoin from '../scenes/SqlJoinScene.logic.js';
import * as sqlSets from '../scenes/SqlSetsScene.logic.js';
import * as sqlAggregate from '../scenes/SqlAggregateScene.logic.js';
import * as sqlOrder from '../scenes/SqlOrderScene.logic.js';
import * as txnAtomic from '../scenes/TxnAtomicScene.logic.js';
import * as txnInterleave from '../scenes/TxnInterleaveScene.logic.js';
import * as txnLocks from '../scenes/TxnLocksScene.logic.js';
import * as dbFiles from '../scenes/DbFilesScene.logic.js';
import * as dbLevels from '../scenes/DbLevelsScene.logic.js';
import * as dbModels from '../scenes/DbModelsScene.logic.js';
import * as erKeys from '../scenes/ErKeysScene.logic.js';
import * as erBuild from '../scenes/ErBuildScene.logic.js';
import * as erMap from '../scenes/ErMapScene.logic.js';
import * as nfAtomic from '../scenes/NfAtomicScene.logic.js';
import * as nfPartial from '../scenes/NfPartialScene.logic.js';
import * as nfTransitive from '../scenes/NfTransitiveScene.logic.js';
import * as searchMap from '../scenes/SearchMapScene.logic.js';
import * as searchRun from '../scenes/SearchRunScene.logic.js';
import * as informedGrid from '../scenes/InformedGridScene.logic.js';
import * as mlBoundary from '../scenes/MlBoundaryScene.logic.js';
import * as agentPeas from '../scenes/AgentPeasScene.logic.js';
import * as agentWorld from '../scenes/AgentWorldScene.logic.js';
import * as logicWorld from '../scenes/LogicWorldScene.logic.js';
import { SOLUTIONS as DISC_SOLUTIONS, WRONG_MOVES as DISC_WRONG, EXPLORE_ONLY as DISC_EXPLORE } from '../scene.solutions.mjs';
import {
  APPROACH_ORDER, applyActions, availableApproaches, buildPlan, chipMisconception, nextMissionIndex, openTheory, specOf, stepKind, trackMisconception, clearMisconception,
} from './approachPlan.js';

const SCENES = {
  bayes_dots: bayesDots, sql_tables: sqlTables, sql_filter: sqlFilter, sql_join: sqlJoin, sql_sets: sqlSets, sql_aggregate: sqlAggregate, sql_order: sqlOrder,
  txn_atomic: txnAtomic, txn_interleave: txnInterleave, txn_locks: txnLocks,
  db_files: dbFiles, db_levels: dbLevels, db_models: dbModels, er_keys: erKeys, er_build: erBuild, er_map: erMap,
  nf_atomic: nfAtomic, nf_partial: nfPartial, nf_transitive: nfTransitive, search_map: searchMap, search_run: searchRun,
  informed_grid: informedGrid, ml_boundary: mlBoundary, agent_peas: agentPeas, agent_world: agentWorld, logic_world: logicWorld,
};
const content = (file) => JSON.parse(readFileSync(new URL(`../../../../../backend/scripts/content/${file}`, import.meta.url), 'utf8')).topics[0];
const TOPICS = [
  { name: 'Bayes', scene: content('ise4_ai_bayes_scene.json').scene, approaches: content('ise4_ai_bayes_approaches.json').approaches },
  { name: 'SQL', scene: content('ise4_dbms_sql_scene.json').scene, approaches: content('ise4_dbms_sql_approaches.json').approaches },
  { name: 'Transactions', scene: content('ise4_dbms_transactions_scene.json').scene, approaches: content('ise4_dbms_transactions_approaches.json').approaches },
  ...['dbms_intro', 'dbms_er', 'dbms_normalization', 'ai_agents', 'ai_search', 'ai_informed', 'ai_logic', 'ai_ml'].map((k) => ({
    name: k, scene: content(`ise4_${k}_scene.json`).scene, approaches: content(`ise4_${k}_approaches.json`).approaches,
  })),
];
const full = (mod, s) => ({ ...s, ...mod.derive(s) });

// Index of a dot in a group ('tp', 'fn', 'fp', 'tn') for the current state: wrong taps without magic numbers.
const dotOf = (s, kind) => bayesDots.groups(s).g.findIndex((k) => k === kind);
const tapNonFp = (s) => ({ type: 'tapDot', i: Math.max(dotOf(s, 'tp'), dotOf(s, 'tn')) });
const tapTp = (s) => ({ type: 'tapDot', i: dotOf(s, 'tp') });
const guess = (value) => [{ type: 'setGuess', value, live: true }, { type: 'checkGuess' }];
const A = (type, extra = {}) => ({ type, ...extra });
const ops = (...xs) => xs.map((op) => A('runOp', { op }));
const lk = (txn, res) => A('lock', { txn, res });
const ul = (txn, res) => A('unlock', { txn, res });
const drop = (emp, dept) => A('drop', { emp, dept });
const fold = (...cols) => cols.map((col) => A('fold', { col }));
const RUN_ORDER = ['FROM', 'WHERE', 'GROUP BY', 'HAVING', 'SELECT', 'ORDER BY'].map((clause) => A('tapClause', { clause }));
const GROUP_AVG = [A('group'), A('setAgg', { agg: 'avg' })];
const DEADLOCK = [lk('T1', 'x'), lk('T2', 'y'), lk('T1', 'y'), lk('T2', 'x')];
const MC = { wh: 'sql.where_having', on: 'sql.join_no_on', pc: 'txn.partial_commit', is: 'txn.interleave_safe' };

// The moves that solve each mission.
const SOLUTIONS = {
  'we-1-try': [{ type: 'showDisease' }, { type: 'applyTest' }, { type: 'group' }, ...guess(67)],
  'we-1-vary': [{ type: 'applyTest' }, { type: 'group' }, ...guess(50)],
  'we-2-try': [{ type: 'setPrev', value: 30, live: true }, ...guess(79)],
  'we-2-vary': [{ type: 'setPrev', value: 5, live: true }, ...guess(32)],
  'we-3-try': [{ type: 'applyTest' }, ...guess(67)],
  'we-3-vary': [{ type: 'setPop', pop: 1000, prev: 0.1 }, ...guess(9)],
  'pf-1': [{ type: 'showDisease' }, { type: 'applyTest' }, { type: 'group' }, ...guess(54)],
  'pf-1-t1': [{ type: 'group' }],
  'pf-1-t2': [{ type: 'pickGiven', pile: 'positives' }],
  'pf-1-x': [{ type: 'applyTest' }, ...guess(74)],
  'pf-2': [{ type: 'setPrev', value: 33, live: true }],
  'pf-2-t1': [{ type: 'setPrev', value: 10, live: true }],
  'pf-2-x': [{ type: 'setFpr', value: 8, live: true }],
  'pf-3': [{ type: 'applyTest' }, ...guess(9)],
  'pf-3-t1': [{ type: 'applyTest' }],
  'pf-3-t2': [{ type: 'tapDot', i: 65 }],
  'pf-3-x': [{ type: 'retest' }, ...guess(91)],
  'st-1a': [{ type: 'showDisease' }],
  'st-1b': [{ type: 'applyTest' }],
  'st-1c': [{ type: 'group' }],
  'st-1d': guess(69),
  'st-2a': [{ type: 'setPrev', value: 40, live: true }],
  'st-2b': [{ type: 'setPrev', value: 5, live: true }],
  'st-2c': guess(32),
  'st-3a': [{ type: 'applyTest' }],
  'st-3b': [{ type: 'group' }],
  'st-3c': guess(9),
  'mc-inv-1': [{ type: 'pickGiven', pile: 'positives' }],
  'mc-inv-2': guess(69),
  'mc-br-1': [{ type: 'setPrev', value: 1, live: true }],
  'mc-br-2': guess(8),
  // --- SQL ---
  'we-sql-filter-try': [A('setThreshold', { value: 60000, live: true })],
  'we-sql-filter-vary': [A('setThreshold', { value: 45000, live: true }), ...fold('id', 'dept_id', 'salary')],
  'we-sql-join-try': [drop(2, 10), drop(4, 20), drop(6, 30)],
  'we-sql-join-vary': [A('run', { mode: 'inner' })],
  'we-sql-agg-try': [...GROUP_AVG, A('setHaving', { value: 45000, live: true })],
  'we-sql-agg-vary': [...GROUP_AVG, A('setHaving', { value: 57000, live: true })],
  'we-sql-order-try': RUN_ORDER,
  'we-sql-order-vary': [A('setSort', { dir: 'desc' }), A('tryAlias', { where: 'order' })],
  'pf-sql-filter-1': [A('setThreshold', { value: 50000, live: true }), ...fold('id', 'dept_id', 'salary')],
  'pf-sql-filter-t1': [A('setThreshold', { value: 43000, live: true })],
  'pf-sql-filter-t2': fold('id', 'dept_id'),
  'pf-sql-filter-x': [A('setThreshold', { value: 46000, live: true })],
  'pf-sql-join-1': [A('run', { mode: 'left' })],
  'pf-sql-join-t1': [drop(1, 10)],
  'pf-sql-join-t2': [A('run', { mode: 'inner' })],
  'pf-sql-join-x': [A('run', { mode: 'cross' })],
  'pf-sql-agg-1': [...GROUP_AVG, A('setHaving', { value: 50000, live: true })],
  'pf-sql-agg-t1': [A('group')],
  'pf-sql-agg-t2': [A('tryWhereAvg')],
  'pf-sql-agg-x': [...GROUP_AVG, A('setHaving', { value: 57000, live: true })],
  'pf-sql-order-1': RUN_ORDER,
  'pf-sql-order-t1': [A('play'), ...Array(6).fill(A('tick', { auto: true }))],
  'pf-sql-order-x': [A('setSort', { dir: 'desc' }), A('tryAlias', { where: 'order' })],
  'st-sql-filter-a': [A('setThreshold', { value: 50000, live: true })],
  'st-sql-filter-b': fold('id', 'dept_id'),
  'st-sql-filter-c': fold('salary'),
  'st-sql-join-a': [drop(1, 10), drop(3, 20)],
  'st-sql-join-b': [drop(7, 40)],
  'st-sql-join-c': [A('run', { mode: 'left' })],
  'st-sql-agg-a': [A('group')],
  'st-sql-agg-b': [A('setAgg', { agg: 'avg' })],
  'st-sql-agg-c': [A('setHaving', { value: 50000, live: true })],
  'st-sql-order-a': RUN_ORDER,
  'st-sql-order-b': [A('setSort', { dir: 'desc' })],
  'st-sql-order-c': [A('tryAlias', { where: 'order' })],
  'mc-wh-1': [A('tryWhereAvg')],
  'mc-wh-2': [...GROUP_AVG, A('setHaving', { value: 50000, live: true })],
  'mc-on-1': [A('run', { mode: 'cross' })],
  'mc-on-2': [A('run', { mode: 'inner' })],
  'we-sql-tables-try': [A('tapRow', { id: 4 }), A('tapCol', { col: 'name' })],
  'we-sql-tables-vary': [A('follow', { id: 6 })],
  'we-sql-sets-try': [A('setOp', { op: 'intersect' })],
  'we-sql-sets-vary': [A('flip'), A('setOp', { op: 'except' })],
  'pf-sql-tables-1': [A('pickKey', { col: 'id' })],
  'pf-sql-tables-t1': [A('tapRow', { id: 1 })],
  'pf-sql-tables-t2': [A('tapCol', { col: 'salary' })],
  'pf-sql-tables-x': [A('follow', { id: 3 })],
  'pf-sql-sets-1': [A('setOp', { op: 'except' })],
  'pf-sql-sets-t1': [A('setOp', { op: 'union' })],
  'pf-sql-sets-t2': [A('setOp', { op: 'intersect' })],
  'pf-sql-sets-x': [A('tryCompat')],
  'st-sql-tables-a': [A('tapRow', { id: 2 })],
  'st-sql-tables-b': [A('pickKey', { col: 'id' })],
  'st-sql-tables-c': [A('follow', { id: 2 })],
  'st-sql-sets-a': [A('setOp', { op: 'union' })],
  'st-sql-sets-b': [A('setOp', { op: 'intersect' })],
  'st-sql-sets-c': [A('setOp', { op: 'except' })],
  // --- Transactions ---
  'we-txn-acid-try': [A('runStep'), A('runStep'), A('commit')],
  'we-txn-acid-vary': [A('rollback')],
  'we-txn-inter-try': ops('R2', 'W2', 'R1', 'W1'),
  'we-txn-inter-vary': [...ops('R1', 'W1', 'R2'), A('abortT1')],
  'we-txn-locks-try': [lk('T1', 'x'), A('work', { txn: 'T1' }), ul('T1', 'x')],
  'we-txn-locks-vary': [lk('T2', 'y'), lk('T1', 'y')],
  'pf-txn-acid-1': [A('rollback')],
  'pf-txn-acid-t1': [A('runStep'), A('runStep'), A('commit')],
  'pf-txn-acid-t2': [A('runStep'), A('crash')],
  'pf-txn-acid-x': [A('runStep'), A('runStep'), A('commit'), A('crash')],
  'pf-txn-inter-1': ops('R1', 'W1', 'R2', 'W2'),
  'pf-txn-inter-t1': ops('R1', 'W1', 'R2', 'W2'),
  'pf-txn-inter-t2': ops('R1', 'R2', 'W1', 'W2'),
  'pf-txn-inter-x': [...ops('R1', 'W1', 'R2'), A('abortT1')],
  'pf-txn-locks-1': DEADLOCK,
  'pf-txn-locks-t1': [lk('T1', 'x'), A('work', { txn: 'T1' }), ul('T1', 'x')],
  'pf-txn-locks-t2': [lk('T1', 'x'), lk('T2', 'x')],
  'pf-txn-locks-x': [lk('T1', 'x'), ul('T1', 'x'), lk('T1', 'y')],
  'st-txn-acid-a': [A('runStep')],
  'st-txn-acid-b': [A('crash')],
  'st-txn-acid-c': [A('rollback')],
  'st-txn-inter-a': ops('R1', 'R2', 'W1', 'W2'),
  'st-txn-inter-b': ops('R1', 'W1', 'R2', 'W2'),
  'st-txn-inter-c': ops('R2', 'W2', 'R1', 'W1'),
  'st-txn-locks-a': [lk('T1', 'x'), A('work', { txn: 'T1' }), ul('T1', 'x')],
  'st-txn-locks-b': [lk('T1', 'x'), lk('T2', 'x')],
  'st-txn-locks-c': DEADLOCK,
  'mc-pc-1': [A('runStep'), A('crash')],
  'mc-pc-2': [A('rollback')],
  'mc-is-1': ops('R1', 'R2', 'W1', 'W2'),
  'mc-is-2': ops('R1', 'W1', 'R2', 'W2'),
};

// A wrong move for each mission (a function of the opening state when it depends on the crowd), and
// the misconception it must fire (null = a wrong move with no misconception tag).
const WRONG_MOVES = {
  'we-1-try': [[{ type: 'showDisease' }, { type: 'applyTest' }, ...guess(80)], 'bayes.inverse'],
  'we-1-vary': [[{ type: 'applyTest' }, ...guess(90)], 'bayes.inverse'],
  'we-2-try': [guess(69), null],
  'we-2-vary': [[{ type: 'setPrev', value: 5, live: true }, ...guess(90)], 'bayes.inverse'],
  'we-3-try': [[{ type: 'applyTest' }, ...guess(99)], 'bayes.base_rate'],
  'we-3-vary': [[{ type: 'setPop', pop: 1000, prev: 0.1 }, ...guess(99)], 'bayes.base_rate'],
  'pf-1': [[{ type: 'applyTest' }, ...guess(80)], 'bayes.inverse'],
  'pf-1-t1': [(s) => [tapTp(s)], null],
  'pf-1-t2': [[{ type: 'pickGiven', pile: 'sick' }], 'bayes.inverse'],
  'pf-1-x': [[{ type: 'applyTest' }, ...guess(80)], 'bayes.inverse'],
  'pf-2': [[{ type: 'setPrev', value: 40, live: true }], null],
  'pf-2-t1': [(s) => [tapTp(s)], null],
  'pf-2-x': [[{ type: 'setSens', value: 100, live: true }], 'bayes.inverse'],
  'pf-3': [[{ type: 'applyTest' }, ...guess(99)], 'bayes.base_rate'],
  'pf-3-t1': [[{ type: 'tapDot', i: 0 }], null],
  'pf-3-t2': [(s) => [tapTp(s)], null],
  'pf-3-x': [guess(9), null],
  'st-1a': [[{ type: 'tapDot', i: 0 }], null],
  'st-1b': [[{ type: 'group' }], null],
  'st-1c': [(s) => [tapTp(s)], null],
  'st-1d': [guess(90), 'bayes.inverse'],
  'st-2a': [(s) => [tapTp(s)], null],
  'st-2b': [(s) => [tapTp(s)], null],
  'st-2c': [guess(90), 'bayes.inverse'],
  'st-3a': [[{ type: 'group' }], null],
  'st-3b': [(s) => [tapNonFp(s)], null],
  'st-3c': [guess(99), 'bayes.base_rate'],
  'mc-inv-1': [[{ type: 'pickGiven', pile: 'sick' }], null],
  'mc-inv-2': [guess(90), null],
  'mc-br-1': [(s) => [tapTp({ ...s, tested: true })].map((a) => a), null],
  'mc-br-2': [[{ type: 'setPrev', value: 1, live: true }, ...guess(90)], null],
  // --- SQL ---
  'we-sql-filter-try': [[A('setThreshold', { value: 65000, live: true })], null],
  'we-sql-filter-vary': [fold('name'), null],
  'we-sql-join-try': [[drop(2, 20)], null],
  'we-sql-join-vary': [[A('run', { mode: 'cross' })], MC.on],
  'we-sql-agg-try': [[A('tryWhereAvg')], MC.wh],
  'we-sql-agg-vary': [[A('tryWhereAvg')], MC.wh],
  'we-sql-order-try': [[A('tapClause', { clause: 'SELECT' })], null],
  'we-sql-order-vary': [[A('tryAlias', { where: 'where' })], null],
  'pf-sql-filter-1': [fold('name'), null],
  'pf-sql-filter-t2': [fold('name'), null],
  'pf-sql-filter-x': [[A('setThreshold', { value: 50000, live: true })], null],
  'pf-sql-join-1': [[A('run', { mode: 'cross' })], MC.on],
  'pf-sql-join-t1': [[drop(1, 20)], null],
  'pf-sql-join-t2': [[A('run', { mode: 'cross' })], MC.on],
  'pf-sql-agg-1': [[A('tryWhereAvg')], MC.wh],
  'pf-sql-agg-t1': [[A('setHaving', { value: 50000 })], null],
  'pf-sql-agg-t2': [[A('setHaving', { value: 50000 })], null],
  'pf-sql-agg-x': [[A('tryWhereAvg')], MC.wh],
  'pf-sql-order-1': [[A('tapClause', { clause: 'SELECT' })], null],
  'pf-sql-order-t1': [[A('tapClause', { clause: 'SELECT' })], null],
  'pf-sql-order-x': [[A('tryAlias', { where: 'where' })], null],
  'st-sql-filter-a': [[A('setThreshold', { value: 55000, live: true })], null],
  'st-sql-filter-b': [fold('name'), null],
  'st-sql-filter-c': [fold('name'), null],
  'st-sql-join-a': [[drop(1, 20)], null],
  'st-sql-join-b': [[drop(1, 20)], null],
  'st-sql-join-c': [[A('run', { mode: 'cross' })], MC.on],
  'st-sql-agg-a': [[A('setHaving', { value: 50000 })], null],
  'st-sql-agg-b': [[A('setHaving', { value: 50000 })], null],
  'st-sql-agg-c': [[A('tryWhereAvg')], MC.wh],
  'st-sql-order-a': [[A('tapClause', { clause: 'SELECT' })], null],
  'st-sql-order-b': [[A('setSort', { dir: 'asc' })], null],
  'st-sql-order-c': [[A('tryAlias', { where: 'where' })], null],
  'mc-wh-1': [[A('setHaving', { value: 50000 })], null],
  'mc-wh-2': [[A('tryWhereAvg')], null],
  'mc-on-1': [[drop(1, 20)], null],
  'mc-on-2': [[drop(1, 20)], null],
  'we-sql-tables-try': [[A('tapCol', { col: 'dept_id' })], null],
  'we-sql-tables-vary': [[A('follow', { id: 2 })], null],
  'we-sql-sets-try': [[A('setOp', { op: 'except' })], null],
  'we-sql-sets-vary': [[A('setOp', { op: 'except' })], null],
  'pf-sql-tables-1': [[A('pickKey', { col: 'name' })], null],
  'pf-sql-tables-t2': [[A('tapCol', { col: 'name' })], null],
  'pf-sql-tables-x': [[A('follow', { id: 2 })], null],
  'pf-sql-sets-1': [[A('setOp', { op: 'union' })], null],
  'pf-sql-sets-t2': [[A('setOp', { op: 'except' })], null],
  'st-sql-tables-a': [[A('tapRow', { id: 3 })], null],
  'st-sql-tables-b': [[A('pickKey', { col: 'name' })], null],
  'st-sql-tables-c': [[A('follow', { id: 3 })], null],
  'st-sql-sets-b': [[A('setOp', { op: 'except' })], null],
  'st-sql-sets-c': [[A('flip'), A('setOp', { op: 'except' })], null],
  // --- Transactions ---
  'we-txn-acid-try': [[A('runStep'), A('commit')], MC.pc],
  'we-txn-acid-vary': [[A('commit')], MC.pc],
  'we-txn-inter-try': [ops('R2', 'R1', 'W2', 'W1'), MC.is],
  'we-txn-inter-vary': [[A('abortT1')], null],
  'we-txn-locks-try': [[A('work', { txn: 'T1' })], null],
  'we-txn-locks-vary': [[A('work', { txn: 'T2' })], null],
  'pf-txn-acid-1': [[A('commit')], MC.pc],
  'pf-txn-acid-t1': [[A('commit')], MC.pc],
  'pf-txn-acid-t2': [[A('runStep'), A('runStep'), A('crash')], null],
  'pf-txn-acid-x': [[A('commit')], MC.pc],
  'pf-txn-inter-1': [ops('R1', 'R2', 'W1', 'W2'), MC.is],
  'pf-txn-inter-t1': [ops('R1', 'R2', 'W1', 'W2'), MC.is],
  'pf-txn-inter-t2': [ops('W1'), null],
  'pf-txn-inter-x': [[A('abortT1')], null],
  'pf-txn-locks-1': [[A('work', { txn: 'T1' })], null],
  'pf-txn-locks-t1': [[A('work', { txn: 'T2' })], null],
  'pf-txn-locks-t2': [[A('work', { txn: 'T2' })], null],
  'pf-txn-locks-x': [[A('work', { txn: 'T1' })], null],
  'st-txn-acid-a': [[A('commit')], MC.pc],
  'st-txn-acid-b': [[A('runStep'), A('crash')], null],
  'st-txn-acid-c': [[A('commit')], MC.pc],
  'st-txn-inter-a': [ops('W1'), null],
  'st-txn-inter-b': [ops('R1', 'R2', 'W1', 'W2'), MC.is],
  'st-txn-inter-c': [ops('R2', 'R1', 'W2', 'W1'), MC.is],
  'st-txn-locks-a': [[A('work', { txn: 'T2' })], null],
  'st-txn-locks-b': [[A('work', { txn: 'T2' })], null],
  'st-txn-locks-c': [[A('work', { txn: 'T1' })], null],
  'mc-pc-1': [[A('runStep'), A('runStep'), A('crash')], null],
  'mc-pc-2': [[A('commit')], null],
  'mc-is-1': [ops('W1'), null],
  'mc-is-2': [ops('R1', 'R2', 'W1', 'W2'), null],
};

// Missions where no move can be wrong (pure exploration): no scene reject applies and no wrong rule.
const EXPLORE_ONLY = new Set(['pf-sql-filter-t1', 'pf-sql-join-x', 'pf-sql-tables-t1', 'pf-sql-sets-t1', 'pf-sql-sets-x', 'st-sql-sets-a']);

const MCS = new Set(TOPICS.flatMap((t) => Object.keys(t.approaches.misconceptions)));

/** Play moves through the judge like the engine: returns the last result and the misconceptions fired. */
function play(mod, mission, s0, moves) {
  let s = s0;
  const fired = [];
  let last = null;
  moves.forEach((a) => {
    const prev = s;
    const r = mod.reduce(s, a);
    s = r.state;
    last = judgeMove(mission, full(mod, s), { reject: r.reject, ok: r.ok, prev: full(mod, prev) });
    const mc = last.why?.mc ?? (r.reject ? mission.reject_mc?.[a.type] : null);
    if (last.result === 'wrong' && mc) fired.push(mc);
  });
  return { state: s, last, fired };
}

/** Run one mission: unsolved on open, the wrong move is caught (and fires its misconception), the solution lands. */
function runMission(mod, m, s0, config = {}) {
  let s = s0;
  if (m.on_start) s = applyActions(mod, s, m.on_start, config);
  assert.equal(evaluate(m.success, full(mod, s)), false, `${m.id} is already solved when it opens`);
  // A re-used discovery mission (m.from) is played with that mission's own scripted moves.
  const w = WRONG_MOVES[m.id] ?? (m.from && DISC_WRONG[m.from] ? [DISC_WRONG[m.from], 'any'] : undefined);
  if (EXPLORE_ONLY.has(m.id) || (m.from && DISC_EXPLORE.has(m.from) && !WRONG_MOVES[m.id])) {
    assert.ok(!w, `${m.id}: explore-only but has a scripted wrong move`);
    assert.equal((m.wrong ?? []).length, 0, `${m.id}: explore-only but has wrong-conditions`);
  } else {
    assert.ok(w, `${m.id}: no scripted wrong move`);
    const moves = typeof w[0] === 'function' ? w[0](s) : w[0];
    const bad = play(mod, m, s, moves);
    assert.equal(bad.last.result, 'wrong', `${m.id}: the scripted wrong move isn't judged wrong`);
    if (w[1] === 'any') assert.ok(!bad.fired.length || MCS.has(bad.fired.at(-1)), `${m.id}: fired an unknown misconception ${bad.fired.at(-1)}`);
    else assert.equal(bad.fired.at(-1) ?? null, w[1], `${m.id}: fired ${bad.fired.at(-1)} instead of ${w[1]}`);
  }
  const sol = SOLUTIONS[m.id] ?? DISC_SOLUTIONS[m.from];
  assert.ok(sol, `${m.id}: no scripted solution`);
  const good = play(mod, m, s, sol);
  assert.equal(good.fired.length, 0, `${m.id}: the solution fired a misconception`);
  assert.equal(good.last.result, 'correct', `${m.id}: the solving move isn't judged correct`);
  assert.equal(good.last.success, true, `${m.id}: isn't solved by its moves`);
  const paths = JSON.stringify([m.success, ...(m.wrong ?? []).map((x) => x.when)]).match(/"path":"[^"]+"/g) ?? [];
  for (const p of paths) assert.notEqual(getPath(full(mod, good.state), p.slice(8, -1).split('.')[0]), undefined, `${m.id}: unknown path ${p}`);
  return good.state;
}

/** Run a player step and return the scene state it leaves behind. */
function runPlayer(mod, st, s0, config = {}) {
  let s = s0;
  const apply = (a) => { if (a) s = applyActions(mod, s, a, config); };
  switch (stepKind(st)) {
    case 'worked':
      apply(st.setup);
      st.script.forEach((b, i) => {
        apply(b.action);
        if (b.check) assert.equal(evaluate(b.check, full(mod, s)), true, `${st.id}: beat ${i + 1} doesn't reach what it narrates`);
      });
      if (st.expect) assert.equal(getPath(full(mod, s), st.expect.path), st.expect.value, `${st.id}: the worked example doesn't end where it says`);
      break;
    case 'panels':
      assert.ok(st.panels.length >= 2 && st.panels.length <= 3);
      st.panels.forEach((p) => apply(p.setup));
      break;
    case 'summary': {
      assert.ok(st.slides.length >= 1 && st.slides.every((x) => x.ms >= 5000), `${st.id}: slides need 5 s or more`);
      st.slides.forEach((x) => apply(x.setup));
      break;
    }
    case 'drill':
      assert.ok(st.questions.length >= 1 && st.questions.length <= 10, `${st.id}: 1-10 questions a step`);
      for (const q of st.questions) {
        apply(q.setup);
        const chip = q.chips.find((c) => c.id === q.answer);
        assert.ok(chip, `${q.id}: answer chip missing`);
        if (q.check) {
          const v = getPath(full(mod, s), q.check.path);
          if ('near' in q.check) {
            assert.ok(Math.abs(v - q.check.near) <= 1.5, `${st.id}/${q.id}: the scene says ${v}, the answer says ${q.check.near}`);
            const shown = Number(String(chip.label).replace(/,/g, '').match(/\d+(\.\d+)?/)?.[0]);
            if (Number.isFinite(shown) && /^\D*\d/.test(chip.label)) assert.ok(Math.abs(shown - q.check.near) <= 1.5 || shown < 10, `${q.id}: chip "${chip.label}" doesn't match ${q.check.near}`);
          } else assert.deepEqual(v, q.check.value, `${st.id}/${q.id}: the scene says ${JSON.stringify(v)}, the question expects ${JSON.stringify(q.check.value)}`);
        }
      }
      break;
    default:
      assert.fail(`unknown step kind ${stepKind(st)}`);
  }
  return s;
}

/** Walk a chapter in engine order (problem-first: the short path skips theory). Returns the step ids played. */
function walk(chapter, { failChallenge = false } = {}) {
  let spec = specOf(chapter, 0);
  let mod = SCENES[spec.kind];
  let s = mod.init(spec.config ?? {});
  let i = 0;
  let ctx = {};
  const seen = [];
  let opened = false;
  for (let guard = 0; i >= 0 && guard < 30; guard += 1) {
    const st = chapter.missions[i];
    seen.push(st.id);
    // A step on its own scene starts that scene fresh, as the engine does.
    const sp = specOf(chapter, i);
    if (sp !== spec) {
      spec = sp;
      mod = SCENES[spec.kind];
      assert.ok(mod, `${st.id}: scene kind ${spec.kind} has no logic in the harness`);
      s = mod.init(spec.config ?? {});
    } else if (i > 0 && mod.clearSelection) s = mod.clearSelection(s);
    if (failChallenge && st.challenge && !st.extra && !opened) {
      // Two wrong moves on the challenge open the theory missions; the flow comes back afterwards.
      const o = openTheory(chapter, i, ctx);
      assert.ok(o, `${chapter.id}: a failed challenge has no theory to open`);
      opened = true;
      ({ index: i, ctx } = o);
      continue;
    }
    // Back at the challenge after the theory: the engine starts its scene fresh.
    if (st.challenge && seen.indexOf(st.id) < seen.length - 1) s = mod.init(spec.config ?? {});
    s = stepKind(st) === 'mission' ? runMission(mod, st, s, spec.config ?? {}) : runPlayer(mod, st, s, spec.config ?? {});
    if (st.why) assert.ok(st.why.chips.some((c) => c.id === st.why.answer), `${st.id}: why has no right chip`);
    ({ index: i, ctx } = nextMissionIndex(chapter, i, ctx));
  }
  return seen;
}

for (const topic of TOPICS) {
  const lesson = { scene: topic.scene, approaches: topic.approaches };

  test(`${topic.name}: all five approaches are available`, () => {
    assert.deepEqual(availableApproaches(lesson), APPROACH_ORDER);
  });

  test(`${topic.name}: discovery is the scene, unchanged, with its triggers mapped`, () => {
    const plan = buildPlan(lesson, 'discovery', SCENES);
    assert.deepEqual(plan.chapters.map((c) => c.id), topic.scene.chapters.map((c) => c.id));
    assert.strictEqual(plan.chapters[0], topic.scene.chapters[0]);
    for (const t of topic.approaches.triggers) {
      const m = topic.scene.chapters.flatMap((c) => c.missions).find((x) => x.id === t.mission);
      assert.equal(chipMisconception(plan, m, m.predict.chips.find((c) => c.id === t.chip)), t.misconception);
      assert.equal(chipMisconception(plan, m, m.predict.chips.find((c) => c.id === m.predict.answer)), null);
    }
  });

  // Approaches change HOW, never WHAT: every scene (concept) of the discovery lesson is taught in every approach.
  test(`${topic.name}: every approach covers every concept of the topic`, () => {
    const kinds = new Set(topic.scene.chapters.map((c) => c.scene.kind));
    for (const approach of APPROACH_ORDER.filter((a) => a !== 'discovery')) {
      const used = new Set(buildPlan(lesson, approach, SCENES).chapters.flatMap((c) => [c.scene.kind, ...c.missions.map((m) => m.scene?.kind).filter(Boolean)]));
      assert.deepEqual([...kinds].filter((k) => !used.has(k)), [], `${approach} skips some of the topic's scenes`);
    }
  });

  for (const approach of APPROACH_ORDER.filter((a) => a !== 'discovery')) {
    const plan = buildPlan(lesson, approach, SCENES);
    if (approach === 'recap_drill') {
      test(`${topic.name} recap_drill: a two-minute recap, then 8-10 drill questions in all`, () => {
        const steps = plan.chapters.flatMap((c) => c.missions);
        const ms = steps.filter((x) => x.kind === 'summary').reduce((n, x) => n + x.slides.reduce((k, y) => k + y.ms, 0), 0);
        const qs = steps.filter((x) => x.kind === 'drill').reduce((n, x) => n + x.questions.length, 0);
        assert.ok(ms >= 90000 && ms <= 150000, `recap is ${ms} ms`);
        assert.ok(qs >= 8 && qs <= 10, `${qs} drill questions`);
        const firstDrill = steps.findIndex((x) => x.kind === 'drill');
        assert.ok(steps.slice(firstDrill).every((x) => x.kind !== 'summary'), 'the drill comes after the whole recap');
      });
    }
    test(`${topic.name} ${approach}: the plan has every chapter`, () => {
      assert.equal(plan.approach, approach);
      assert.equal(plan.chapters.length, topic.approaches.approaches[approach].chapters.length);
    });
    for (const ch of plan.chapters) {
      test(`${topic.name} ${approach} ${ch.id}: every step plays`, () => {
        const seen = walk(ch);
        if (approach === 'problem_first') {
          assert.ok(!seen.some((id) => ch.missions.find((m) => m.id === id).gate === 'theory'), 'theory ran without a failed challenge');
        } else {
          assert.deepEqual(seen, ch.missions.map((m) => m.id));
        }
      });
      if (approach === 'problem_first') {
        test(`${topic.name} ${approach} ${ch.id}: two misses open the theory, then the challenge again`, () => {
          const seen = walk(ch, { failChallenge: true });
          const theory = ch.missions.filter((m) => m.gate === 'theory').map((m) => m.id);
          const first = ch.missions[0].id;
          assert.deepEqual(seen.slice(0, 1 + theory.length + 1), [first, ...theory, first]);
          assert.equal(seen.at(-1), ch.missions.find((m) => m.extra).id);
        });
      }
    }
  }

  for (const [id, mc] of Object.entries(buildPlan(lesson, 'story', SCENES).misconceptions)) {
    test(`${topic.name} misconception ${id}: its mini-lesson plays`, () => {
      assert.ok(mc.chapter.missions.length >= 1 && mc.chapter.missions.length <= 2);
      walk(mc.chapter);
    });
  }

  test(`${topic.name}: every misconception is reachable from a tagged wrong move in every new approach`, () => {
    const ids = Object.keys(topic.approaches.misconceptions);
    // Discovery's content is unchanged, so it only reaches what its triggers map (checked above).
    for (const approach of APPROACH_ORDER.filter((a) => a !== 'discovery' || topic.name === 'Bayes')) {
      const plan = buildPlan(lesson, approach, SCENES);
      const tags = new Set();
      for (const ch of plan.chapters) {
        for (const m of ch.missions) {
          (m.wrong ?? []).forEach((w) => w.mc && tags.add(w.mc));
          Object.values(m.reject_mc ?? {}).forEach((x) => tags.add(x));
          (m.predict?.chips ?? []).forEach((c) => { const x = chipMisconception(plan, m, c); if (x) tags.add(x); });
          (m.why?.chips ?? []).forEach((c) => c.mc && tags.add(c.mc));
          (m.questions ?? []).forEach((q) => q.chips.forEach((c) => c.mc && tags.add(c.mc)));
        }
      }
      assert.deepEqual(ids.filter((x) => !tags.has(x)), [], `${approach} can never fire some misconceptions`);
    }
  });
}

test('remediation: the same misconception twice triggers its mini-lesson, then the count resets', () => {
  let counts = {};
  let r = trackMisconception(counts, 'bayes.inverse');
  assert.equal(r.remediate, false);
  ({ counts } = r);
  r = trackMisconception(counts, 'bayes.base_rate');
  assert.equal(r.remediate, false);
  ({ counts } = r);
  r = trackMisconception(counts, 'bayes.inverse');
  assert.equal(r.remediate, true);
  counts = clearMisconception(r.counts, 'bayes.inverse');
  assert.equal(trackMisconception(counts, 'bayes.inverse').remediate, false);
});

test('bayes answer bar: what each wrong answer means', () => {
  const at = (cfg, g) => bayesDots.guessKind({ ...bayesDots.init(cfg), tested: true }, g);
  assert.equal(at({ prev: 20, sens: 90, fpr: 10 }, 69), 'posterior');
  assert.equal(at({ prev: 20, sens: 90, fpr: 10 }, 90), 'sensitivity');
  assert.equal(at({ prev: 15, sens: 80, fpr: 12 }, 88), 'base_rate');
  assert.equal(at({ prev: 1, sens: 99, fpr: 1 }, 99), 'base_rate');
  assert.equal(at({ prev: 20, sens: 90, fpr: 10 }, 20), 'prior');
  // a check only counts on the move that made it
  let s = { ...bayesDots.init({ prev: 20, sens: 90, fpr: 10 }), tested: true, guess: 90 };
  s = bayesDots.reduce(s, { type: 'checkGuess' }).state;
  assert.equal(bayesDots.derive(s).guessKind, 'sensitivity');
  s = bayesDots.reduce(s, { type: 'group' }).state;
  assert.equal(bayesDots.derive(s).guessKind, null);
});

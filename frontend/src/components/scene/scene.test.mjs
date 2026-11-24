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
  nf_atomic: nfAtomic, nf_partial: nfPartial, nf_transitive: nfTransitive,
  txn_atomic: txnAtomic, txn_interleave: txnInterleave, txn_locks: txnLocks,
  search_map: searchMap, search_run: searchRun, informed_grid: informedGrid, bayes_dots: bayesDots, ml_boundary: mlBoundary,
  agent_peas: agentPeas, agent_world: agentWorld, logic_world: logicWorld,
};
const sceneOf = (file) => JSON.parse(readFileSync(new URL(`../../../../backend/scripts/content/${file}`, import.meta.url), 'utf8')).topics[0].scene;
const scene = sceneOf('ise4_dbms_sql_scene.json');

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
  // --- Intro to DBMS ---
  'files-1': ['O1', 'O2', 'O3'].map((row) => ({ type: 'tapPhone', row })),
  'files-2': [{ type: 'editPhone', row: 'O2' }],
  'files-3': [{ type: 'deleteRow', row: 'O5' }],
  'files-4': [{ type: 'editPhone', row: 'S1' }],
  'levels-1': [{ type: 'place', card: 'card-view', level: 'external' }],
  'levels-2': [{ type: 'place', card: 'card-schema', level: 'conceptual' }, { type: 'place', card: 'card-index', level: 'internal' }],
  'levels-3': [{ type: 'tapLevel', level: 'internal' }],
  'levels-4': [{ type: 'addAttr' }, { type: 'keepView' }],
  'models-1': [{ type: 'tapNode', node: 'tree-Riya-DBMS' }, { type: 'tapNode', node: 'tree-Arjun-DBMS' }],
  'models-2': [{ type: 'setModel', model: 'tables' }, { type: 'tapTable', name: 'enrols' }],
  'models-3': [{ type: 'setModel', model: 'tree' }, { type: 'tryMN' }],
  'models-4': [{ type: 'setModel', model: 'tables' }, { type: 'tapPair', id: 'N1' }, { type: 'tapPair', id: 'N3' }],
  // --- Relational model & ER ---
  'keys-1': [{ type: 'toggleCol', col: 'usn' }],
  'keys-2': [{ type: 'toggleCol', col: 'usn' }, { type: 'toggleCol', col: 'name' }],
  'keys-3': [{ type: 'toggleCol', col: 'name' }],
  'keys-4': [{ type: 'toggleCol', col: 'email' }],
  'er-1': [{ type: 'tapShape', shape: 'shape-enrols' }],
  'er-2': [{ type: 'setCard', side: 'left', value: 'M' }, { type: 'setCard', side: 'right', value: 'N' }],
  'er-3': [{ type: 'markWeak', shape: 'shape-installment' }],
  'er-4': [{ type: 'addLikes' }],
  'map-1': ['Dept', 'Student', 'Course'].map((entity) => ({ type: 'makeTable', entity })),
  'map-2': [{ type: 'placeFk', table: 'Student' }],
  'map-3': [{ type: 'makeJunction' }],
  'map-4': [{ type: 'countTables' }],
  // --- Normalization ---
  '1nf-1': [{ type: 'flagCell', row: 'A1' }, { type: 'flagCell', row: 'A3' }],
  '1nf-2': [{ type: 'split' }],
  '1nf-3': [{ type: 'toggleKeyCol', col: 'order_id' }, { type: 'toggleKeyCol', col: 'phone' }],
  '1nf-4': [{ type: 'addPhone' }],
  '2nf-1': [{ type: 'tapKeyCol', col: 'usn' }, { type: 'tapKeyCol', col: 'course_id' }],
  '2nf-2': [{ type: 'assignDep', attr: 'student_name', target: 'usn' }, { type: 'assignDep', attr: 'fee', target: 'course_id' }, { type: 'assignDep', attr: 'marks', target: 'both' }],
  '2nf-3': [{ type: 'tapFeeRow', row: 'E1' }, { type: 'tapFeeRow', row: 'E3' }],
  '2nf-4': [{ type: 'split' }],
  '3nf-1': [{ type: 'tapDupRow', row: 'T1' }, { type: 'tapDupRow', row: 'T2' }],
  '3nf-2': [{ type: 'drawArrow', arrow: 'arrow-usn-dept' }, { type: 'drawArrow', arrow: 'arrow-dept-name' }],
  '3nf-3': [{ type: 'updateHod' }],
  '3nf-4': [{ type: 'split' }],
  // --- Transactions ---
  'acid-1': [{ type: 'runStep' }, { type: 'runStep' }, { type: 'commit' }],
  'acid-2': [{ type: 'runStep' }, { type: 'crash' }],
  'acid-3': [{ type: 'rollback' }],
  'acid-4': [{ type: 'runStep' }, { type: 'runStep' }, { type: 'commit' }, { type: 'crash' }],
  'inter-1': ['R1', 'W1', 'R2', 'W2'].map((op) => ({ type: 'runOp', op })),
  'inter-2': ['R1', 'R2', 'W1', 'W2'].map((op) => ({ type: 'runOp', op })),
  'inter-3': [...['R1', 'W1', 'R2'].map((op) => ({ type: 'runOp', op })), { type: 'abortT1' }],
  'inter-4': ['R1', 'W1', 'R2', 'W2'].map((op) => ({ type: 'runOp', op })),
  'locks-1': [{ type: 'lock', txn: 'T1', res: 'x' }, { type: 'work', txn: 'T1' }, { type: 'unlock', txn: 'T1', res: 'x' }],
  'locks-2': [{ type: 'lock', txn: 'T1', res: 'x' }, { type: 'lock', txn: 'T2', res: 'x' }],
  'locks-3': [{ type: 'lock', txn: 'T1', res: 'x' }, { type: 'lock', txn: 'T2', res: 'y' }, { type: 'lock', txn: 'T1', res: 'y' }, { type: 'lock', txn: 'T2', res: 'x' }],
  'locks-4': [{ type: 'lock', txn: 'T1', res: 'x' }, { type: 'unlock', txn: 'T1', res: 'x' }, { type: 'lock', txn: 'T1', res: 'y' }],
  // --- AI: Problem Solving and Search ---
  'srch-map-1': ['A', 'B'].map((node) => ({ type: 'tapNode', node })),
  'srch-map-2': ['B', 'G'].map((node) => ({ type: 'tapNode', node })),
  'srch-map-3': ['B', 'E', 'H', 'G'].map((node) => ({ type: 'tapNode', node })),
  'srch-map-4': ['C', 'D', 'S'].map((node) => ({ type: 'tapNode', node })),
  'srch-run-1': Array(7).fill({ type: 'step' }),
  'srch-run-2': [{ type: 'setMode', mode: 'dfs' }, { type: 'run' }],
  'srch-run-3': [{ type: 'toggleExplored' }, { type: 'run' }],
  'srch-run-4': ['B', 'C', 'D'].map((node) => ({ type: 'expand', node })),
  'srch-ucs-1': [{ type: 'run' }],
  'srch-ucs-2': ['S', 'A', 'B'].map((node) => ({ type: 'expand', node })),
  'srch-ucs-3': Array(4).fill({ type: 'step' }),
  'srch-ucs-4': [{ type: 'run' }],
  // --- AI: Informed Search ---
  'inf-1': ['1,3', '2,3', '3,3'].map((cell) => ({ type: 'inspect', cell })),
  'inf-2': [{ type: 'moveGoal', cell: '9,5', live: true }, { type: 'moveGoal', cell: '9,6', live: true }],
  'inf-3': [{ type: 'setTool', tool: 'wall' }, ...['6,2', '6,3', '6,4', '6,5', '6,6'].map((cell) => ({ type: 'toggleWall', cell, on: true }))],
  'inf-4': [{ type: 'inspect', cell: '0,3' }],
  'inf-5': [{ type: 'setH', h: 'zero' }],
  'inf-6': [{ type: 'setH', h: 'manhattan' }, { type: 'moveGoal', cell: '8,1' }],
  'inf-7': [{ type: 'setAlgo', algo: 'greedy' }],
  'inf-8': [{ type: 'setAlgo', algo: 'astar' }],
  'inf-9': [{ type: 'inspect', cell: '4,3' }],
  'inf-10': [{ type: 'setTool', tool: 'wall' }, { type: 'toggleWall', cell: '4,0' }, { type: 'toggleWall', cell: '4,6' }],
  'inf-11': [{ type: 'setH', h: 'over' }],
  'inf-12': [{ type: 'setH', h: 'manhattan' }],
  // --- AI: Reasoning under Uncertainty ---
  'bayes-1': [{ type: 'showDisease' }],
  'bayes-2': [{ type: 'applyTest' }],
  'bayes-3': [7, 11, 64, 78, 82, 88, 89, 99].map((i) => ({ type: 'tapDot', i })),
  'bayes-4': [{ type: 'group' }],
  'bayes-5': [{ type: 'setPrev', value: 15, live: true }, { type: 'setPrev', value: 10, live: true }],
  'bayes-6': [{ type: 'setPrev', value: 50, live: true }],
  'bayes-7': [{ type: 'setSens', value: 95, live: true }, { type: 'setSens', value: 100, live: true }],
  'bayes-8': [{ type: 'setFpr', value: 1, live: true }],
  'bayes-9': [{ type: 'applyTest' }],
  'bayes-10': [{ type: 'tapDot', i: 65 }],
  'bayes-11': [{ type: 'setPop', pop: 1000, prev: 0.1 }],
  'bayes-12': [{ type: 'retest' }],
  // --- AI: Machine Learning ---
  'ml-1': [{ type: 'setT', value: 3, live: true }, { type: 'setT', value: 4, live: true }],
  'ml-2': [11, 12, 14].map((i) => ({ type: 'tapPoint', i })),
  'ml-3': [{ type: 'setTilt', value: -30, live: true }, { type: 'setT', value: 6, live: true }],
  'ml-4': [{ type: 'setT', value: 10, live: true }],
  'ml-5': [{ type: 'setT', value: 10, live: true }],
  'ml-6': [{ type: 'setT', value: 7, live: true }],
  'ml-7': [{ type: 'setT', value: 3.5, live: true }],
  'ml-8': [{ type: 'setT', value: 8, live: true }],
  'ml-9': [{ type: 'setModel', model: 'memorize' }],
  'ml-10': [{ type: 'showTest' }],
  'ml-11': [{ type: 'setModel', model: 'line' }],
  'ml-12': [{ type: 'setT', value: 5, live: true }],
  // --- AI: Intelligent Agents ---
  'agent-1': [['dirt-sensor', 'S'], ['bump-sensor', 'S']].map(([card, slot]) => ({ type: 'place', card, slot })),
  'agent-2': [{ type: 'select', card: 'wheels' }, { type: 'place', slot: 'A' }, { type: 'place', card: 'suction', slot: 'A' }],
  'agent-3': [['clean-pct', 'P'], ['battery', 'P'], ['room', 'E'], ['furniture', 'E']].map(([card, slot]) => ({ type: 'place', card, slot })),
  'agent-4': [{ type: 'switchOn' }],
  'agent-5': Array(4).fill({ type: 'step' }),
  'agent-6': [{ type: 'run', n: 20 }, { type: 'run', n: 20 }],
  'agent-7': [{ type: 'setAgent', agent: 'random' }, { type: 'run', n: 100 }, { type: 'run', n: 20 }],
  'agent-8': [{ type: 'run', n: 100 }],
  'agent-9': [{ type: 'run', n: 20 }],
  'agent-10': [{ type: 'run', n: 20 }],
  'agent-11': [{ type: 'setAgent', agent: 'reflex' }, { type: 'run', n: 20 }, { type: 'run', n: 20 }],
  'agent-12': [{ type: 'run', n: 20 }, { type: 'run', n: 20 }],
  // --- AI: Knowledge Representation and Logic ---
  'logic-1': [{ type: 'tapObject', id: 'a' }, { type: 'tapObject', id: 'a' }],
  'logic-2': [{ type: 'setTool', tool: 'shape' }, { type: 'tapObject', id: 'b' }, { type: 'setTool', tool: 'color' }, { type: 'tapObject', id: 'b' }],
  'logic-3': [{ type: 'setTool', tool: 'size' }, { type: 'tapObject', id: 'c' }],
  'logic-4': [{ type: 'tapObject', id: 'd' }, { type: 'tapObject', id: 'd' }],
  'logic-5': [{ type: 'tapObject', id: 'b' }],
  'logic-6': [{ type: 'tapObject', id: 'c' }, { type: 'tapObject', id: 'e' }, { type: 'tapObject', id: 'e' }],
  'logic-7': [{ type: 'tapObject', id: 'a' }],
  'logic-8': [{ type: 'tapObject', id: 'a' }],
  'logic-9': [{ type: 'setConn', conn: 'imp' }],
  'logic-10': [{ type: 'tapObject', id: 'a' }],
  'logic-11': [{ type: 'setConn', conn: 'and' }],
  'logic-12': [{ type: 'setConn', conn: 'and' }, { type: 'setQuant', quant: 'exists' }],
};

// Phase 9: one scripted WRONG move per mission, played at the mission's opening state. The last move
// is the one judged (earlier ones only set the scene up). The engine must call it 'wrong'.
const WRONG_MOVES = {
  'tables-2': [{ type: 'tapCol', col: 'name' }],
  'tables-3': [{ type: 'pickKey', col: 'name' }],
  'tables-4': [{ type: 'follow', id: 2 }],
  'filter-2': [{ type: 'setThreshold', value: 70000 }],
  'filter-3': [{ type: 'fold', col: 'name' }],
  'filter-5': [{ type: 'setThreshold', value: 70000 }],
  'join-1': [{ type: 'drop', emp: 1, dept: 20 }],
  'join-2': [{ type: 'drop', emp: 1, dept: 20 }],
  'join-3': [{ type: 'drop', emp: 1, dept: 20 }],
  'join-4': [{ type: 'drop', emp: 1, dept: 20 }],
  'join-5': [{ type: 'drop', emp: 1, dept: 20 }],
  'sets-2': [{ type: 'setOp', op: 'except' }],
  'agg-1': [{ type: 'setHaving', value: 50000 }],
  'agg-2': [{ type: 'setHaving', value: 50000 }],
  'agg-3': [{ type: 'setHaving', value: 70000 }],
  'agg-5': [{ type: 'setHaving', value: 70000 }],
  'order-1': [{ type: 'tapClause', clause: 'SELECT' }],
  'order-2': [{ type: 'tapClause', clause: 'SELECT' }],
  'order-3': [{ type: 'tapClause', clause: 'SELECT' }],
  'order-4': [{ type: 'tapClause', clause: 'SELECT' }],
  'order-5': [{ type: 'tapClause', clause: 'SELECT' }],
  'files-1': [{ type: 'tapPhone', row: 'O4' }],
  'files-2': [{ type: 'tapPhone', row: 'O4' }],
  'files-3': [{ type: 'tapPhone', row: 'O4' }],
  'files-4': [{ type: 'tapPhone', row: 'O4' }],
  'levels-1': [{ type: 'place', card: 'card-view', level: 'internal' }],
  'levels-2': [{ type: 'place', card: 'card-view', level: 'internal' }],
  'levels-3': [{ type: 'place', card: 'card-view', level: 'internal' }],
  'levels-4': [{ type: 'place', card: 'card-view', level: 'internal' }],
  'models-1': [{ type: 'tapNode', node: 'tree-Riya-OS' }],
  'models-2': [{ type: 'tapNode', node: 'tree-Riya-OS' }],
  'models-3': [{ type: 'tapNode', node: 'tree-Riya-OS' }],
  'models-4': [{ type: 'tapNode', node: 'tree-Riya-OS' }],
  'er-1': [{ type: 'tapShape', shape: 'shape-student' }],
  'er-2': [{ type: 'markWeak', shape: 'shape-loan' }],
  'er-3': [{ type: 'markWeak', shape: 'shape-loan' }],
  'er-4': [{ type: 'markWeak', shape: 'shape-loan' }],
  'map-1': [{ type: 'placeFk', table: 'Dept' }],
  'map-2': [{ type: 'placeFk', table: 'Dept' }],
  'map-3': [{ type: 'placeFk', table: 'Dept' }],
  'map-4': [{ type: 'placeFk', table: 'Dept' }],
  '1nf-1': [{ type: 'flagCell', row: 'A2' }],
  '1nf-2': [{ type: 'flagCell', row: 'A2' }],
  '1nf-3': [{ type: 'flagCell', row: 'A2' }],
  '1nf-4': [{ type: 'flagCell', row: 'A2' }],
  '2nf-1': [{ type: 'tapKeyCol', col: 'marks' }],
  '2nf-2': [{ type: 'tapKeyCol', col: 'marks' }],
  '2nf-3': [{ type: 'tapKeyCol', col: 'marks' }],
  '2nf-4': [{ type: 'tapKeyCol', col: 'marks' }],
  '3nf-1': [{ type: 'tapDupRow', row: 'T3' }],
  '3nf-2': [{ type: 'tapDupRow', row: 'T3' }],
  '3nf-3': [{ type: 'tapDupRow', row: 'T3' }],
  '3nf-4': [{ type: 'tapDupRow', row: 'T3' }],
  'acid-1': [{ type: 'commit' }],
  'acid-2': [{ type: 'commit' }],
  'acid-3': [{ type: 'commit' }],
  'acid-4': [{ type: 'commit' }],
  'inter-1': [{ type: 'runOp', op: 'W1' }],
  'inter-2': [{ type: 'runOp', op: 'W1' }],
  'inter-3': [{ type: 'runOp', op: 'W1' }],
  'inter-4': [{ type: 'runOp', op: 'W1' }],
  'locks-1': [{ type: 'work', txn: 'T1' }],
  'locks-2': [{ type: 'work', txn: 'T1' }],
  'locks-3': [{ type: 'work', txn: 'T1' }],
  'locks-4': [{ type: 'work', txn: 'T1' }],
  'srch-map-1': [{ type: 'tapNode', node: 'G' }],
  'srch-map-2': [{ type: 'tapNode', node: 'G' }],
  'srch-map-3': [{ type: 'tapNode', node: 'G' }],
  'srch-map-4': [{ type: 'tapNode', node: 'G' }],
  'srch-run-1': [{ type: 'expand', node: 'A' }],
  'srch-run-3': [{ type: 'expand', node: 'A' }],
  'srch-run-4': [{ type: 'expand', node: 'A' }],
  'srch-ucs-1': [{ type: 'expand', node: 'A' }],
  'srch-ucs-2': [{ type: 'expand', node: 'A' }],
  'srch-ucs-3': [{ type: 'expand', node: 'A' }],
  'srch-ucs-4': [{ type: 'expand', node: 'A' }],
  'inf-1': [{ type: 'moveGoal', cell: '0,3' }],
  'inf-2': [{ type: 'moveGoal', cell: '0,3' }],
  'inf-3': [{ type: 'moveGoal', cell: '0,3' }],
  'inf-4': [{ type: 'moveGoal', cell: '0,3' }],
  'inf-5': [{ type: 'moveGoal', cell: '0,3' }],
  'inf-6': [{ type: 'moveGoal', cell: '0,3' }],
  'inf-7': [{ type: 'moveGoal', cell: '0,3' }],
  'inf-8': [{ type: 'moveGoal', cell: '0,3' }],
  'inf-9': [{ type: 'moveGoal', cell: '0,3' }],
  'inf-10': [{ type: 'moveGoal', cell: '0,3' }],
  'inf-11': [{ type: 'moveGoal', cell: '0,3' }],
  'inf-12': [{ type: 'moveGoal', cell: '0,3' }],
  'bayes-1': [{ type: 'tapDot', i: 4 }],
  'bayes-2': [{ type: 'tapDot', i: 4 }],
  'bayes-3': [{ type: 'tapDot', i: 4 }],
  'bayes-4': [{ type: 'tapDot', i: 4 }],
  'bayes-5': [{ type: 'tapDot', i: 4 }],
  'bayes-6': [{ type: 'tapDot', i: 0 }],
  'bayes-7': [{ type: 'tapDot', i: 0 }],
  'bayes-8': [{ type: 'tapDot', i: 0 }],
  'bayes-9': [{ type: 'tapDot', i: 4 }],
  'bayes-10': [{ type: 'tapDot', i: 4 }],
  'bayes-11': [{ type: 'tapDot', i: 4 }],
  'bayes-12': [{ type: 'tapDot', i: 4 }],
  'ml-1': [{ type: 'tapPoint', i: 0 }],
  'ml-2': [{ type: 'tapPoint', i: 0 }],
  'ml-3': [{ type: 'tapPoint', i: 0 }],
  'ml-4': [{ type: 'tapPoint', i: 0 }],
  'ml-5': [{ type: 'tapPoint', i: 0 }],
  'ml-6': [{ type: 'tapPoint', i: 10 }],
  'ml-7': [{ type: 'tapPoint', i: 0 }],
  'ml-8': [{ type: 'tapPoint', i: 0 }],
  'ml-9': [{ type: 'tapPoint', i: 0 }],
  'ml-10': [{ type: 'tapPoint', i: 0 }],
  'ml-11': [{ type: 'tapPoint', i: 0 }],
  'ml-12': [{ type: 'tapPoint', i: 0 }],
  'agent-1': [{ type: 'place', card: 'clean-pct', slot: 'S' }],
  'agent-2': [{ type: 'place', card: 'clean-pct', slot: 'S' }],
  'agent-3': [{ type: 'place', card: 'clean-pct', slot: 'S' }],
  'agent-4': [{ type: 'place', card: 'clean-pct', slot: 'S' }],
  'logic-12': [{ type: 'setQuant', quant: 'exists' }],
  'filter-4': [{ type: 'setThreshold', value: 70000 },{ type: 'fold', col: 'salary' }],
  'sets-3': [{ type: 'flip' },{ type: 'setOp', op: 'except' }],
  'logic-3': [{ type: 'setTool', tool: 'color' },{ type: 'tapObject', id: 'c' },{ type: 'tapObject', id: 'c' }],
};

// Missions that are pure exploration: no move in them can be wrong (no scene reject applies and the
// content has no wrong-conditions), so they only ever get 'correct' or 'neutral'.
const EXPLORE_ONLY = new Set([
  'tables-1', 'filter-1', 'sets-1', 'sets-4', 'sets-5', 'agg-4', 'keys-1', 'keys-2', 'keys-3', 'keys-4', 'srch-run-2',
  'agent-5', 'agent-6', 'agent-7', 'agent-8', 'agent-9', 'agent-10', 'agent-11', 'agent-12',
  'logic-1', 'logic-2', 'logic-4', 'logic-5', 'logic-6', 'logic-7', 'logic-8', 'logic-9', 'logic-10', 'logic-11',
]);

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

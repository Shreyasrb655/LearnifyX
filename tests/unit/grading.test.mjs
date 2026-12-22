// Grading: every question type ever stored, every interactive task kind, and the partial-credit rubric.
import '../lib/unit-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { gradeAnswer, QTYPES } = await import('../../backend/src/services/grading.js');
const { computeKey, gradeTask, taskAnswered, toPresentation, TASK_KINDS } = await import('../../backend/src/tasks/index.js');
const { checkQuery } = await import('../../backend/src/tasks/logic/sqlTask.js');
const normal = await import('../../backend/src/tasks/logic/normalise.js');

const check = (qtype, correct, rows) => { for (const [response, ok, partial = ok ? 1 : 0] of rows) assert.deepEqual(gradeAnswer(qtype, correct, response), { is_correct: ok, partial_score: partial }, `${qtype} ${JSON.stringify(response)}`); };

test('the six old question types are all still gradable', () => assert.deepEqual([...QTYPES].sort(), ['code_output', 'fill_blank', 'mcq', 'multi', 'numeric', 'ordering']));
test('mcq', () => check('mcq', 'B', [['B', true], [' b ', true], ['C', false], ['', false], [null, false], [undefined, false], [{}, false]]));
test('multi: marks for overlap, minus extras', () => check('multi', ['A', 'C'], [[['C', 'A'], true], [['A', 'A', 'C'], true], [['A'], false, 0.5], [['A', 'B', 'C'], false, 2 / 3], [['B'], false, 0], [[], false]]));
test('fill_blank: any accepted answer, spaces and case ignored', () => check('fill_blank', ['3NF', 'third normal form'], [['3nf', true], ['  Third  Normal   FORM ', true], [['3NF'], true], ['2NF', false], ['   ', false]]));
test('numeric: tolerance, decimals, never a blank as zero', () => check('numeric', { value: 0, tolerance: 0.1 }, [['0', true], [{ value: 0.1 }, true], [-0.1, true], [0.11, false], [{ value: '' }, false], [{ value: null }, false], ['abc', false], ['Infinity', false]]));
test('numeric: 0.1 + 0.2 counts as 0.3', () => check('numeric', { value: 0.3, tolerance: 0 }, [[0.1 + 0.2, true]]));
test('code_output: trailing spaces and line ends ignored, inner spaces not', () => check('code_output', 'a b\nc', [['a b  \r\nc\n', true], ['a  b\nc', false]]));
test('ordering: marks for items in place, less for extra items', () => check('ordering', ['A', 'B', 'C', 'D'], [[['A', 'B', 'C', 'D'], true], [['A', 'C', 'B', 'D'], false, 0.5], [['A', 'B', 'C', 'D', 'E'], false, 4 / 5], [['A', 'B', 'C', 'D', 'A', 'B'], false, 4 / 6], [['A', 'B', 'D', 'C', 'E'], false, 0.5], [['D'], false, 0]]));
test('an unknown type is an error, not a zero', () => assert.throws(() => gradeAnswer('essay', 'x', 'y'), /Unknown qtype/));

// ---------- interactive tasks ----------
const grade = async (kind, spec, response, entry) => gradeTask(toPresentation(kind, spec), await computeKey(kind, spec, entry), response);

test('four task kinds', () => assert.deepEqual([...TASK_KINDS].sort(), ['agent_run', 'normalise', 'search_order', 'sql_query']));

test('agent_run: marks for the steps before the first mistake', async () => {
  const spec = { w: 3, h: 1, start: [0, 0, 'E'], dirt: [[0, 0], [2, 0]], walls: [], program: 'reflex' };
  assert.deepEqual((await computeKey('agent_run', spec)).actions, ['Suck', 'Forward', 'Forward', 'Suck']);
  const g = (actions) => grade('agent_run', spec, { task: 'agent_run', actions });
  assert.equal((await g(['Suck', 'Forward', 'Forward', 'Suck'])).is_correct, true);
  const late = await g(['Suck', 'Forward', 'Suck', 'Suck']);
  assert.equal(late.partial_score, 0.5); assert.equal(late.rubric.first_mistake, 3);
  assert.equal((await g(['Forward', 'Forward', 'Forward', 'Suck'])).partial_score, 0);
  const extra = await g(['Suck', 'Forward', 'Forward', 'Suck', 'Forward']);
  assert.equal(extra.is_correct, false); assert.equal(extra.rubric.first_mistake, 5);
});

test('agent_run: the bump program turns right after a bump; the model program goes to the nearest new square', async () => {
  const room = { w: 2, h: 2, start: [0, 0, 'E'], dirt: [[1, 1]], walls: [] };
  assert.deepEqual((await computeKey('agent_run', { ...room, program: 'reflex_bump' })).actions, ['Forward', 'Forward', 'TurnRight', 'Forward', 'Suck']);
  assert.deepEqual((await computeKey('agent_run', { ...room, program: 'model' })).actions, ['Forward', 'TurnRight', 'Forward', 'Suck']);
  await assert.rejects(computeKey('agent_run', { ...room, program: 'reflex' }), /does not finish/);
});

test('search_order: BFS, DFS and UCS expand in their own order', async () => {
  const edges = [['S', 'A', 1], ['S', 'B', 4], ['A', 'B', 2], ['A', 'G', 9], ['B', 'G', 3]];
  const key = (algo) => computeKey('search_order', { algo, start: 'S', goal: 'G', edges });
  assert.deepEqual(await key('bfs'), { expand: ['S', 'A', 'B', 'G'], path: ['S', 'A', 'G'] });
  assert.deepEqual(await key('dfs'), { expand: ['S', 'A', 'B', 'G'], path: ['S', 'A', 'B', 'G'] });
  assert.deepEqual(await key('ucs'), { expand: ['S', 'A', 'B', 'G'], path: ['S', 'A', 'B', 'G'] });
  const spec = { algo: 'ucs', start: 'S', goal: 'G', edges };
  const r = await grade('search_order', spec, { task: 'search_order', expand: ['S', 'A', 'B', 'G'], path: ['S', 'B', 'G'] });
  assert.equal(r.is_correct, false); assert.equal(r.partial_score, 5 / 8); assert.equal(r.rubric.expansions_right, true);
  await assert.rejects(computeKey('search_order', { algo: 'bfs', start: 'S', goal: 'Z', edges }), /unreachable/);
});

test('normalise: any correct split counts, marks stop at the first failed check', async () => {
  const spec = { attrs: ['A', 'B', 'C'], fds: [[['A'], ['B']], [['B'], ['C']]], target: '3NF' };
  const g = (tables) => grade('normalise', spec, { task: 'normalise', tables });
  assert.equal((await g([['A', 'B'], ['B', 'C']])).is_correct, true);
  assert.equal((await g([['C', 'B'], ['B', 'A'], []])).is_correct, true);
  assert.equal((await g([['A', 'C'], ['B', 'C']])).partial_score, 1 / 3); // C is no key: the join invents rows
  assert.equal((await g([['A', 'B', 'C']])).partial_score, 0);
  assert.equal((await g([['A', 'B']])).partial_score, 0);
  assert.equal((await g([['A', 'B'], ['B', 'C', 'Z']])).partial_score, 0);
  assert.equal((await g('AB')).is_correct, false);
});

test('normal forms of the textbook cases', () => {
  const nf = (t, fds) => normal.normalFormOf([...t], fds.map((f) => f.split('>').map((x) => [...x])));
  assert.equal(nf('ABC', ['AB>C', 'B>C']), '1NF');
  assert.equal(nf('ABC', ['A>B', 'B>C']), '2NF');
  assert.equal(nf('ABC', ['AB>C', 'C>B']), '3NF');
  assert.equal(nf('ABC', ['A>BC']), 'BCNF');
  assert.deepEqual(normal.candidateKeys(['A', 'B', 'C'], [[['A', 'B'], ['C']], [['C'], ['B']]]), [['A', 'B'], ['A', 'C']]);
});

const SQL = { schema: "CREATE TABLE t(n INTEGER, s TEXT); INSERT INTO t VALUES (1,'a'),(2,'b'),(3,NULL);", ordered: false };
const sql = (text, ordered = false, reference = 'SELECT n, s FROM t ORDER BY n DESC') => grade('sql_query', { ...SQL, ordered }, { task: 'sql_query', sql: text }, { reference });

test('sql_query: rows decide, not the wording; order only where the task asks for it', async () => {
  assert.equal((await sql('SELECT n AS x, s AS y FROM t')).is_correct, true);
  assert.equal((await sql('select n, s from t where n > 0;')).is_correct, true);
  const order = await sql('SELECT n, s FROM t', true);
  assert.equal(order.is_correct, false); assert.equal(order.partial_score, 0.5);
  assert.equal((await sql('SELECT n, s FROM t ORDER BY n DESC', true)).is_correct, true);
  assert.equal((await sql('SELECT n FROM t')).is_correct, false);
  assert.equal((await sql('SELECT n, s FROM t WHERE n < 3')).is_correct, false);
  assert.equal((await sql('SELEC n FROM t')).partial_score, 0);
});

test('sql_query: what may be run', () => {
  for (const ok of ['SELECT 1', 'select 1;', 'WITH c AS (SELECT 1 AS x) SELECT x FROM c', "SELECT 'drop; -- it'", 'SELECT updated FROM t', 'SELECT created_by, deleted FROM t']) assert.equal(checkQuery(ok), null, ok);
  // tidb-audit: allow sql-comment-in-statement (the checker must refuse it; it never reaches a database)
  for (const no of ['', '  ', ';', 'DROP TABLE t', 'SELECT 1; SELECT 2', 'INSERT INTO t VALUES (1)', "ATTACH 'x' AS y", 'PRAGMA user_version', 'SELECT 1 -- x', 'SELECT /* x */ 1', 'WITH RECURSIVE c AS (SELECT 1) SELECT * FROM c', `SELECT ${'1+'.repeat(600)}1`, null, undefined]) assert.equal(typeof checkQuery(no), 'string', String(no));
});

test('answered means at least one real action', () => {
  for (const r of [null, undefined, {}, 'x', { task: 'agent_run', actions: [] }, { task: 'search_order', expand: [], path: [] }, { task: 'normalise', tables: [[], []] }, { task: 'sql_query', sql: '  ' }, { task: 'other', sql: 'x' }]) assert.equal(taskAnswered(r), false, JSON.stringify(r));
  for (const r of [{ task: 'agent_run', actions: ['Suck'] }, { task: 'search_order', expand: ['S'] }, { task: 'search_order', path: ['S'] }, { task: 'normalise', tables: [['A']] }, { task: 'sql_query', sql: 'x' }]) assert.equal(taskAnswered(r), true, JSON.stringify(r));
});

test('a response for another kind of task scores zero', async () => {
  const r = await grade('sql_query', SQL, { task: 'agent_run', actions: ['Suck'] }, { reference: 'SELECT 1' });
  assert.equal(r.is_correct, false); assert.equal(r.partial_score, 0);
});

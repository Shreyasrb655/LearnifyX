// One answer can never hold up the server: a made-up Normalization column stops the work before it starts, and an
// answer larger than any page can send is refused. The largest honest answers are far below the limit.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as normal from '../../backend/src/tasks/logic/normalise.js';
import * as normalPage from '../../frontend/src/components/tasks/logic/normalise.js';
import { MAX_STEPS } from '../../backend/src/tasks/logic/agentRun.js';
import { MAX_QUERY_LENGTH } from '../../backend/src/tasks/logic/sqlTask.js';
import { TASKS } from '../../backend/src/tasks/bank.js';

const limits = () => import('../../backend/src/tasks/logic/limits.js');
const tasks = TASKS.filter((t) => t.kind === 'normalise');
const made = (n) => Array.from({ length: n }, (_, i) => `c${i}`);
const timed = (fn) => { const t = performance.now(); const out = fn(); return { out, ms: performance.now() - t }; };

for (const [side, { grade }] of [['server', normal], ['page', normalPage]]) {
  test(`${side}: a table with made-up columns gets 0 at once, however many there are`, () => {
    for (const { spec } of tasks) {
      for (const tables of [[made(19)], [spec.attrs, [...spec.attrs, ...made(14)]], [made(30)], [made(5000)], Array.from({ length: 300 }, () => made(17)), [[{ toString: 1 }, null, 7]], [['__proto__', 'constructor']]]) {
        const { out, ms } = timed(() => grade(spec, null, { task: 'normalise', tables }));
        assert.ok(ms < 250, `${tables.length} table(s) of ${tables[0].length} columns took ${Math.round(ms)} ms`);
        assert.deepEqual([out.is_correct, out.partial_score, out.rubric.first_mistake, out.rubric.counted, out.rubric.of], [false, 0, 1, 0, 4]);
        assert.deepEqual(out.rubric.steps[0], { label: 'Every column is kept in some table', ok: false, got: 'a column that is not in this question' });
        assert.ok(JSON.stringify(out.rubric).length < 600, 'the rubric repeats what was sent');
      }
    }
  });

  test(`${side}: thousands of columns and tables of the question itself are quick too, with the same marks`, () => {
    for (const { spec } of tasks) {
      const right = normal.solve(spec).tables;
      const many = Array.from({ length: 2000 }, () => right).flat().map((t) => [...t, ...t]);
      const { out, ms } = timed(() => grade(spec, null, { task: 'normalise', tables: many }));
      assert.ok(ms < 500, `took ${Math.round(ms)} ms`);
      const once = grade(spec, null, { task: 'normalise', tables: right });
      assert.deepEqual([out.is_correct, out.partial_score, out.rubric.steps], [true, 1, once.rubric.steps]);
      for (const [tables, marks] of [[[spec.attrs], 0], [[spec.attrs, spec.attrs], 0], [[[spec.attrs[0]], [spec.attrs[0]]], 0], [[], 0], [spec.attrs.map((a) => [a]), 1 / 3]]) {
        assert.equal(grade(spec, null, { task: 'normalise', tables }).partial_score, marks, JSON.stringify(tables));
      }
    }
  });
}

test('the largest answer the pages can send is under half the limit, for every task and question type', async () => {
  const { MAX_RESPONSE_CHARS, MAX_TEXT_CHARS, responseProblem } = await limits();
  const largest = { mcq: 'D', multi: ['A', 'B', 'C', 'D', 'E', 'F'], ordering: ['F', 'E', 'D', 'C', 'B', 'A'], numeric: -123456789.123456, fill_blank: '"'.repeat(MAX_TEXT_CHARS), code_output: '\n'.repeat(MAX_TEXT_CHARS) };
  for (const { id, kind, spec } of TASKS) {
    largest[id] = { task: kind, ...{
      agent_run: () => ({ actions: Array(MAX_STEPS).fill('TurnRight') }),
      search_order: () => ({ expand: spec.nodes.map((n) => n.id), path: spec.nodes.map((n) => n.id) }),
      sql_query: () => ({ sql: '"'.repeat(MAX_QUERY_LENGTH) }),
      normalise: () => ({ tables: Array(6).fill(spec.attrs) }),
    }[kind]() };
  }
  for (const [name, response] of Object.entries(largest)) {
    assert.equal(responseProblem(response), null, name);
    assert.ok(JSON.stringify(response).length < MAX_RESPONSE_CHARS / 2, `${name}: ${JSON.stringify(response).length} characters`);
  }
});

test('too long, too deep, or with its own toString: refused with a message; every other answer goes on to be graded', async () => {
  const { MAX_RESPONSE_CHARS, responseProblem } = await limits();
  assert.equal(responseProblem('x'.repeat(MAX_RESPONSE_CHARS - 2)), null);
  assert.match(responseProblem('x'.repeat(MAX_RESPONSE_CHARS - 1)), /too long \(more than 20000 characters\)/);
  assert.match(responseProblem({ task: 'normalise', tables: [made(6000)] }), /too long/);
  const deep = JSON.parse(`${'['.repeat(50000)}${']'.repeat(50000)}`);
  for (const bad of [deep, { task: 'normalise', tables: deep }, { toString: 1 }, { valueOf: null, value: 2 }, { task: 'normalise', tables: [[{ toString: 1 }]] }, { task: 'sql_query', sql: { toString: 1 } }]) {
    assert.match(responseProblem(bad), /could not be read/);
  }
  for (const good of [undefined, null, '', 'A', 0, 4.5, true, [], ['A', 'B'], { value: 3 }, {}, { task: 'agent_run', actions: ['Suck'] }, { task: 'search_order', expand: ['S'], path: [] }, { task: 'normalise', tables: [[], ['a']] }, { task: 'sql_query', sql: 'SELECT 1' }, { task: 'search_order', expand: [{}] }, { value: { value: 1 } }]) {
    assert.equal(responseProblem(good), null, JSON.stringify(good));
  }
});

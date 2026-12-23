// One answer can never hold up the server: a made-up Normalization column stops the work before it starts, and an
// answer larger than any page can send is refused. The largest honest answers are far below the limit.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as normal from '../../backend/src/tasks/logic/normalise.js';
import * as normalPage from '../../frontend/src/components/tasks/logic/normalise.js';
import { MAX_STEPS } from '../../backend/src/tasks/logic/agentRun.js';
import { MAX_QUERY_LENGTH, checkQuery } from '../../backend/src/tasks/logic/sqlTask.js';
import { meaningfulAnswer } from '../../backend/src/tasks/logic/meaningful.js';
import { computeKey, gradeTask, taskAnswered } from '../../backend/src/tasks/index.js';
import { QTYPES, gradeAnswer } from '../../backend/src/services/grading.js';
import { TASKS } from '../../backend/src/tasks/bank.js';

const MAX = 100000;
const KEYS = { mcq: 'A', multi: ['A', 'B'], fill_blank: ['a', 'b'], numeric: { value: 1, tolerance: 0.5 }, code_output: '1\n2', ordering: ['A', 'B', 'C'] };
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
  assert.match(responseProblem('x'.repeat(MAX_RESPONSE_CHARS - 1)), /too long \(more than 100000 characters\)/);
  assert.match(responseProblem({ task: 'normalise', tables: [made(20000)] }), /too long/);
  assert.equal(responseProblem({ task: 'search_order', expand: ['S'], path: Array(20000).fill('A') }), null); // still marked, near 0 (tests/api/grading-scores)
  const deep = JSON.parse(`${'['.repeat(50000)}${']'.repeat(50000)}`);
  for (const bad of [deep, { task: 'normalise', tables: deep }, { toString: 1 }, { valueOf: null, value: 2 }, { task: 'normalise', tables: [[{ toString: 1 }]] }, { task: 'sql_query', sql: { toString: 1 } }]) {
    assert.match(responseProblem(bad), /could not be read/);
  }
  for (const good of [undefined, null, '', 'A', 0, 4.5, true, [], ['A', 'B'], { value: 3 }, {}, { task: 'agent_run', actions: ['Suck'] }, { task: 'search_order', expand: ['S'], path: [] }, { task: 'normalise', tables: [[], ['a']] }, { task: 'sql_query', sql: 'SELECT 1' }, { task: 'search_order', expand: [{}] }, { value: { value: 1 } }]) {
    assert.equal(responseProblem(good), null, JSON.stringify(good));
  }
});

test('no text the limit lets through is slow to check, for any question type', () => {
  const N = MAX - 100;
  const texts = [`${';'.repeat(N)}x`, `${'; '.repeat(N / 2)}x`, `a${' '.repeat(N)}x`, "'".repeat(N), `SELECT ${"''".repeat(N / 2 - 10)}`, `SELECT ${'('.repeat(N - 20)}`, `a${'\n'.repeat(N)}x`, `x${'\t \n'.repeat(N / 3)}y`,
    '-'.repeat(N), '/*'.repeat(N / 2), 'with '.repeat(N / 5), `SELECT a FROM ${'x,'.repeat(N / 2 - 20)}`, `SELECT ${'a.'.repeat(N / 2 - 10)}`, `SELECT ${'"a" '.repeat(N / 4 - 10)}`, `SELECT 1${';'.repeat(N)}`];
  const query = TASKS.find((t) => t.kind === 'sql_query');
  for (const text of texts) {
    const { ms } = timed(() => {
      checkQuery(text);
      meaningfulAnswer({ qtype: 'task', presentation: { task: 'sql_query', ...query.spec } }, { task: 'sql_query', sql: text });
      for (const q of QTYPES) gradeAnswer(q, KEYS[q], text);
    });
    assert.ok(ms < 250, `${Math.round(ms)} ms for ${text.slice(0, 20)}...`);
  }
  assert.equal(checkQuery(`SELECT 1${';'.repeat(5000)}`), null); // as before: semicolons at the end do not count
  assert.match(checkQuery('SELECT 1; SELECT 2;'), /one statement/);
});

test('an answer of any shape the limit lets through gets marks from 0 to 1 and never stops a grader', async () => {
  const { responseProblem } = await limits();
  let seed = 7; const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const pick = (xs) => xs[Math.floor(random() * xs.length)];
  const leaves = [null, true, false, 0, -1, 1e308, 4.5, '', 'A', 'a', 'SELECT 1', 'Forward', 'S', 'usn', '__proto__', '\u0000', [], {}];
  const any = (depth) => {
    const r = random();
    if (depth === 0 || r < 0.4) return pick(leaves);
    if (r < 0.7) return Array.from({ length: Math.floor(random() * 4) }, () => any(depth - 1));
    return Object.fromEntries(['task', 'actions', 'expand', 'path', 'tables', 'sql', 'value', 'length', 'constructor'].filter(() => random() < 0.3).map((k) => [k, any(depth - 1)]));
  };
  const fine = (g, what) => assert.ok(typeof g.is_correct === 'boolean' && g.partial_score >= 0 && g.partial_score <= 1, `${what}: ${JSON.stringify(g)}`);
  for (const task of ['__proto__', 'constructor', 'toString']) assert.equal(taskAnswered({ task, actions: ['Suck'] }), false, task);
  const keys = new Map(await Promise.all(TASKS.map(async (t) => [t.id, t.kind === 'sql_query' ? null : await computeKey(t.kind, t.spec, t)])));
  for (let i = 0; i < 15000; i += 1) {
    const t = pick(TASKS); let response = any(4);
    if (random() < 0.5 && response && typeof response === 'object' && !Array.isArray(response)) response = { ...response, task: t.kind };
    assert.equal(responseProblem(response), null);
    const presentation = { task: t.kind, ...t.spec };
    meaningfulAnswer({ qtype: 'task', presentation }, response); taskAnswered(response);
    if (keys.get(t.id)) fine(await gradeTask(presentation, keys.get(t.id), response), JSON.stringify(response));
    for (const q of QTYPES) fine(gradeAnswer(q, KEYS[q], response), `${q} ${JSON.stringify(response)}`);
  }
});

test('an answer at the limit takes a moment to mark, for every step and table task', async () => {
  const fill = (task, field, make) => { const list = []; let size = 100; for (let i = 0; size < MAX - 100; i += 1) { list.push(make(i)); size += JSON.stringify(list.at(-1)).length + 1; } return { task, expand: [], path: [], [field]: list }; };
  for (const t of TASKS.filter((x) => x.kind !== 'sql_query')) {
    const key = await computeKey(t.kind, t.spec, t); const presentation = { task: t.kind, ...t.spec }; const attrs = t.spec.attrs ?? [];
    const answers = t.kind === 'normalise' ? [fill(t.kind, 'tables', () => attrs), fill(t.kind, 'tables', (i) => attrs.filter((_, k) => (i >> k) & 1)), fill(t.kind, 'tables', () => [])]
      : t.kind === 'agent_run' ? [fill(t.kind, 'actions', (i) => ['Forward', 'Suck', 'A'][i % 3])] : [fill(t.kind, 'expand', () => 'A'), { ...fill(t.kind, 'path', () => 'A'), expand: key.expand ?? [] }];
    for (const response of answers) {
      const started = performance.now(); const g = await gradeTask(presentation, key, response); const ms = performance.now() - started;
      assert.ok(ms < 250, `${t.id}: ${Math.round(ms)} ms`); assert.ok(g.partial_score >= 0 && g.partial_score < 1 && !g.is_correct);
    }
  }
});

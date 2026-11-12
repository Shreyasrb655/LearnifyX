// Run with: node --test src/components/lessonFlow/lessonFlow.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { fillSkeleton, gradeAssembly, gradeCheckpoint, parseSkeleton } from './gradeCheckpoint.js';
import { sanitizeProgress } from './flowProgress.js';

test('mcq compares option keys case-insensitively', () => {
  const q = { qtype: 'mcq', correct: 'B' };
  assert.equal(gradeCheckpoint(q, 'B'), true);
  assert.equal(gradeCheckpoint(q, ' b '), true);
  assert.equal(gradeCheckpoint(q, 'A'), false);
  assert.equal(gradeCheckpoint(q, undefined), false);
});

test('numeric accepts values within tolerance', () => {
  const q = { qtype: 'numeric', correct: { value: 20, tolerance: 0.5 } };
  assert.equal(gradeCheckpoint(q, 20), true);
  assert.equal(gradeCheckpoint(q, 20.5), true);
  assert.equal(gradeCheckpoint(q, '19.6'), true);
  assert.equal(gradeCheckpoint(q, { value: 20.4 }), true);
  assert.equal(gradeCheckpoint(q, 20.6), false);
  assert.equal(gradeCheckpoint(q, ''), false);
  assert.equal(gradeCheckpoint({ qtype: 'numeric', correct: { value: 0.3, tolerance: 0 } }, 0.1 + 0.2), true);
});

test('fill_blank normalises and accepts any listed answer', () => {
  const q = { qtype: 'fill_blank', correct: ['HAVING', 'having clause'] };
  assert.equal(gradeCheckpoint(q, '  having '), true);
  assert.equal(gradeCheckpoint(q, 'Having   Clause'), true);
  assert.equal(gradeCheckpoint(q, 'where'), false);
  assert.equal(gradeCheckpoint(q, '   '), false);
});

test('ordering needs the exact order', () => {
  const q = { qtype: 'ordering', correct: ['A', 'B', 'C'] };
  assert.equal(gradeCheckpoint(q, ['a', 'b', 'c']), true);
  assert.equal(gradeCheckpoint(q, ['A', 'C', 'B']), false);
  assert.equal(gradeCheckpoint(q, ['A', 'B']), false);
  assert.equal(gradeCheckpoint(q, []), false);
});

test('unknown qtypes never pass', () => {
  assert.equal(gradeCheckpoint({ qtype: 'multi', correct: ['A'] }, ['A']), false);
  assert.equal(gradeCheckpoint(null, 'A'), false);
});

test('stored progress is sanitised', () => {
  assert.deepEqual(sanitizeProgress(null, 5), { furthest_index: 0, completed_step_ids: [], checkpoints: {}, predictions: {} });
  const p = sanitizeProgress({
    furthest_index: 99, completed_step_ids: ['a', 3, 'b'],
    checkpoints: { x: { status: 'correct', value: 'A' }, y: { status: 'bogus' }, z: null },
  }, 5);
  assert.equal(p.furthest_index, 5); // capped at the end screen
  assert.deepEqual(p.completed_step_ids, ['a', 'b']);
  assert.deepEqual(p.checkpoints, { x: { status: 'correct', value: 'A' } });
  assert.equal(sanitizeProgress({ furthest_index: -2 }, 5).furthest_index, 0);
  assert.equal(sanitizeProgress({ furthest_index: 'x' }, 5).furthest_index, 0);
});

test('predictions are kept only with a boolean result', () => {
  const p = sanitizeProgress({ predictions: { a: { value: 'A', correct: true }, b: { value: 'B' }, c: null } }, 3);
  assert.deepEqual(p.predictions, { a: { value: 'A', correct: true } });
  assert.deepEqual(sanitizeProgress({ predictions: [] }, 3).predictions, {});
});

test('token assembly grades the exact token per blank, in order', () => {
  const sol = ['d.dept_name, AVG(e.salary)', 'GROUP BY d.dept_name'];
  assert.equal(gradeAssembly(sol, ['d.dept_name,  AVG(e.salary) ', 'GROUP BY d.dept_name']), true);
  assert.equal(gradeAssembly(sol, ['GROUP BY d.dept_name', 'd.dept_name, AVG(e.salary)']), false);
  assert.equal(gradeAssembly(sol, ['d.dept_name, AVG(e.salary)', null]), false);
  assert.equal(gradeAssembly(sol, ['d.dept_name, AVG(e.salary)']), false);
  assert.equal(gradeAssembly([], []), false);
});

test('skeleton blanks parse and fill in order', () => {
  const sk = 'SELECT {{1}}\nFROM t\n{{2}};';
  assert.deepEqual(parseSkeleton(sk), ['SELECT ', { blank: 0 }, '\nFROM t\n', { blank: 1 }, ';']);
  assert.equal(fillSkeleton(sk, ['a', 'GROUP BY a']), 'SELECT a\nFROM t\nGROUP BY a;');
  assert.equal(fillSkeleton(sk, ['a', null]), null);
});

// The one rule for a percentage, percentOf(): marks in whole thousandths out of `count` questions, two decimals,
// halves up. The old formula divided first and lost 0.01 at some boundaries (78.575 became 78.57).
import '../lib/unit-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BACKEND } from '../lib/env.mjs';
import { gradeAnswer, percentOf, roundMarks } from '../../backend/src/services/grading.js';
import { TASKS } from '../../backend/src/tasks/bank.js';
import { computeKey, gradeTask, toPresentation } from '../../backend/src/tasks/index.js';

const sum = (marks) => marks.reduce((s, m) => s + m, 0);

test('the two reported cases, zero, full and partial marks, and no questions', () => {
  for (const [marks, want] of [
    [[1, 0.143, 1, 1], 78.58], [[0, 0.571, 0, 0], 14.28],
    [[0, 0, 0], 0], [[1, 1, 1], 100], [[1], 100], [[0.5], 50], [[1, 0.667], 83.35], [[1, 0, 0], 33.33], [[1, 1, 0], 66.67], [[0.909, 0.9], 90.45],
  ]) assert.equal(percentOf(sum(marks), marks.length), want, JSON.stringify(marks));
  assert.equal(percentOf('3.143', 4), 78.58); // a SUM() comes from the database as text
  assert.equal(percentOf(0, 0), 0); assert.equal(percentOf(1, 0), 0);
});

test('every total of 1 to 60 questions is the exact value, rounded half up', () => {
  let wrong = 0; let tried = 0; let first = '';
  for (let count = 1; count <= 60; count += 1) for (let t = 0; t <= count * 1000; t += 1) {
    const want = Math.floor((20 * t + count) / (2 * count)) / 100; // whole numbers up to the last division
    const got = percentOf(t / 1000, count);
    tried += 1;
    if (got !== want) { wrong += 1; first ||= `${t} thousandths of ${count}: ${got}, not ${want}`; }
  }
  assert.equal(tried, 1830060);
  assert.equal(wrong, 0, `${wrong} of ${tried} totals are wrong, first: ${first}`);
});

// An answer that is not fully correct scores highest when it is one entry away from the right one: N steps with
// one extra give N / (N + 1), one missing gives (N - 1) / N. So those are graded here, for every task and question.
test('no answer that is not fully correct can show 100% for a whole test', async (t) => {
  const near = [];
  const add = (id, g) => { assert.equal(g.is_correct, false, `${id}: this answer should be wrong`); near.push({ id, marks: roundMarks(g.partial_score) }); };
  for (const task of TASKS) {
    const key = await computeKey(task.kind, task.spec, { reference: task.reference });
    const grade = (r) => gradeTask(toPresentation(task.kind, task.spec), key, { task: task.kind, ...r });
    if (task.kind === 'agent_run') { add(task.id, await grade({ actions: [...key.actions, 'Forward'] })); add(task.id, await grade({ actions: key.actions.slice(0, -1) })); }
    else if (task.kind === 'search_order') { add(task.id, await grade({ expand: key.expand, path: [...key.path, 'A'] })); add(task.id, await grade({ expand: key.expand, path: key.path.slice(0, -1) })); }
    else near.push({ id: task.id, marks: task.kind === 'normalise' ? 0.667 : 0.5 }); // 2 of 3 checks; right rows in the wrong order
  }
  const collect = (o, file) => {
    if (!o || typeof o !== 'object') return;
    if (['multi', 'ordering'].includes(o.qtype) && Array.isArray(o.correct)) { // the other types are all or nothing
      add(file, gradeAnswer(o.qtype, o.correct, [...o.correct, 'ZZ']));
      add(file, gradeAnswer(o.qtype, o.correct, o.correct.slice(0, -1)));
    }
    Object.values(o).forEach((x) => collect(x, file));
  };
  const dir = path.join(BACKEND, 'scripts/content');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) collect(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), f);

  const best = near.reduce((x, y) => (y.marks > x.marks ? y : x));
  t.diagnostic(`${near.length} nearly right answers; the best one scores ${best.marks} (${best.id})`);
  assert.ok(near.length > 100);
  for (let count = 1; count <= 60; count += 1) {
    const pct = percentOf(count - 1 + best.marks, count); // everything else right
    assert.ok(pct < 100, `${count} questions, one of them ${best.marks}: ${pct}`);
  }
  assert.equal(percentOf(60, 60), 100);
});

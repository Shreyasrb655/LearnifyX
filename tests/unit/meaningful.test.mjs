// Phase 1A: the evaluation's real-attempt rule. The same shared cases run against the backend file and
// its frontend copy, and the copies must be byte-identical (scripts/sync_task_logic.mjs makes them).
import '../lib/unit-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BACKEND, FRONTEND, ROOT } from '../lib/env.mjs';
import * as server from '../../backend/src/tasks/logic/meaningful.js';
import * as browser from '../../frontend/src/components/tasks/logic/meaningful.js';
import { taskAnswered } from '../../backend/src/tasks/index.js';
const { neededAnswers } = await import('../../backend/src/services/assessmentService.js');

const cases = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/meaningful.json'), 'utf8'));
const show = (v) => JSON.stringify(v);

for (const [side, lib] of [['backend', server], ['frontend', browser]]) {
  test(`${side}: serious attempts count, even when wrong`, () => {
    for (const [q, r] of cases.counts) assert.equal(lib.meaningfulAnswer(cases.questions[q], r), true, `${q} ${show(r)}`);
  });
  test(`${side}: fragments, untouched and invented input do not count`, () => {
    for (const [q, r] of cases.does_not_count) assert.equal(lib.meaningfulAnswer(cases.questions[q], r), false, `${q} ${show(r)}`);
  });
  test(`${side}: 11 items need 7 real attempts (60%)`, () => {
    assert.equal(lib.neededAnswers(11), 7);
    for (let n = 1; n <= 30; n += 1) assert.equal(lib.neededAnswers(n), neededAnswers(n), `total ${n}`);
  });
}

test('the frontend task logic is an exact copy of the backend (run backend/scripts/sync_task_logic.mjs)', () => {
  const from = path.join(BACKEND, 'src/tasks/logic'); const to = path.join(FRONTEND, 'src/components/tasks/logic');
  for (const f of fs.readdirSync(from)) assert.equal(fs.readFileSync(path.join(to, f), 'utf8'), fs.readFileSync(path.join(from, f), 'utf8'), f);
});

test('the one-click fragments that passed the old rule are exactly what the new rule refuses', () => {
  const fragments = [['agent', { task: 'agent_run', actions: ['Suck'] }], ['search', { task: 'search_order', expand: ['S'], path: [] }],
    ['sql', { task: 'sql_query', sql: 'SELECT 1' }], ['norm', { task: 'normalise', tables: [['emp_id']] }]];
  for (const [q, r] of fragments) {
    assert.equal(taskAnswered(r), true, `old rule: ${show(r)} counted`);
    assert.equal(server.meaningfulAnswer(cases.questions[q], r), false, `new rule: ${show(r)}`);
  }
});

test('the rule never runs SQL and needs no answer key', () => {
  const q = cases.questions.sql;
  assert.ok(!('correct' in q) && !('key' in q.presentation));
  assert.equal(server.meaningfulAnswer(q, { task: 'sql_query', sql: 'SELECT name FROM students WHERE (' }), true);
});

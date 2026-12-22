// Phase 1 corrections: the real-attempt rule must count every way of writing a right answer. A corpus of
// correct queries runs through the real grader (correctness, here only) and through both copies of the
// classifier; a second corpus of non-attempts must be refused by both.
import '../lib/unit-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/env.mjs';
import { TASKS } from '../../backend/src/tasks/bank.js';
import { computeKey, gradeTask, toPresentation } from '../../backend/src/tasks/index.js';
import * as server from '../../backend/src/tasks/logic/meaningful.js';
import * as browser from '../../frontend/src/components/tasks/logic/meaningful.js';

const corpus = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/sql-attempts.json'), 'utf8'));
const item = (id) => TASKS.find((t) => t.id === id);
const question = (id) => ({ qtype: 'task', presentation: toPresentation('sql_query', item(id).spec) });
const answer = (sql) => ({ task: 'sql_query', sql });
const COPIES = [['backend', server], ['frontend', browser]];

test('the corpus covers every SQL evaluation item with at least 30 different correct queries', () => {
  assert.deepEqual(Object.keys(corpus.correct).sort(), TASKS.filter((t) => t.pool === 'eval' && t.kind === 'sql_query').map((t) => t.id).sort());
  const all = Object.values(corpus.correct).flat();
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.length >= 30, `${all.length} queries`);
});

for (const id of Object.keys(corpus.correct)) {
  test(`${id}: the real grader marks every corpus query correct`, async () => {
    const q = question(id); const key = await computeKey('sql_query', item(id).spec, item(id));
    const bad = [];
    for (const sql of corpus.correct[id]) {
      const g = await gradeTask(q.presentation, key, answer(sql));
      if (!g.is_correct || g.partial_score !== 1) bad.push(`${sql} -> ${JSON.stringify(g.rubric)}`);
    }
    assert.deepEqual(bad, []);
  });
  for (const [side, lib] of COPIES) {
    test(`${id}, ${side}: every correct query counts as an attempt`, () => {
      assert.deepEqual(corpus.correct[id].filter((sql) => !lib.meaningfulAnswer(question(id), answer(sql))), []);
    });
  }
}

for (const [side, lib] of COPIES) {
  test(`${side}: serious wrong queries count`, () => {
    assert.deepEqual(corpus.wrong_but_serious.filter((sql) => !lib.meaningfulAnswer(question('sql-e1'), answer(sql))), []);
  });
  test(`${side}: non-attempts never count`, () => {
    for (const id of Object.keys(corpus.correct)) {
      assert.deepEqual(corpus.not_attempts.filter((sql) => lib.meaningfulAnswer(question(id), answer(sql))), []);
      assert.deepEqual(corpus.not_attempt_responses.filter((r) => lib.meaningfulAnswer(question(id), r)), [], 'the reviewer\'s negative payloads');
    }
  });
}

test('the direct SQL helpers agree with the dispatchers, and long or unfinished text ends quickly', async () => {
  const [a, b] = await Promise.all(['../../backend/src/tasks/logic/sqlTask.js', '../../frontend/src/components/tasks/logic/sqlTask.js'].map((f) => import(f)));
  const { task, ...spec } = question('sql-e1').presentation;
  for (const lib of [a, b]) {
    for (const sql of Object.values(corpus.correct).flat()) assert.equal(lib.meaningful(answer(sql), spec), true, sql);
    for (const sql of corpus.not_attempts) assert.equal(lib.meaningful(answer(sql), spec), false, sql);
    const t = Date.now();
    for (const sql of [`SELECT a FROM ${'('.repeat(980)}`, `SELECT a FROM ${'(x,'.repeat(320)}`, `SELECT a ${'FROM ('.repeat(160)}`, `WITH ${'a AS ('.repeat(140)}`, `SELECT a FROM ${"'".repeat(981)}`, 'SELECT a FROM ('.repeat(100000)]) assert.equal(lib.meaningful(answer(sql), spec), false);
    assert.ok(Date.now() - t < 2000, `${Date.now() - t} ms`);
  }
});

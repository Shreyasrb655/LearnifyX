// Run with: node --test src/components/lessonWidgets/logic.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ATOMICITY_START, atomicityStep, ENROLLMENTS, flatStart, inconsistentDepts, joinStudents, normalize, orphans,
  runSql, searchTrace, SQL_DEFAULTS, staleViews, STUDENTS, UNNORMALIZED,
} from './logic.js';

test('default query: departments with average salary over 50000', () => {
  const { groups, count } = runSql(SQL_DEFAULTS);
  assert.equal(count, 6);
  assert.deepEqual(groups.map((g) => [g.label, g.avg, g.passes]), [
    ['Sales', 44000, false], ['Engineering', 56500, true], ['Research', 59500, true],
  ]);
});

test('WHERE greys rows and changes the groups it feeds', () => {
  const r = runSql({ ...SQL_DEFAULTS, threshold: 50000 });
  assert.equal(r.count, 3);
  assert.deepEqual(r.rows.filter((x) => !x.passes).map((x) => x.name), ['Asha', 'Ravi', 'Priya']);
  assert.deepEqual(r.groups.map((g) => g.label), ['Engineering', 'Research']);
  assert.equal(r.groups[1].avg, 72000);
  assert.equal(runSql({ ...SQL_DEFAULTS, threshold: 75000, groupBy: false }).count, 0);
});

test('live SQL text follows the controls', () => {
  assert.match(runSql(SQL_DEFAULTS).sql, /JOIN departments[\s\S]*GROUP BY d\.dept_name\nHAVING AVG\(e\.salary\) > 50000;/);
  const plain = runSql({ ...SQL_DEFAULTS, join: false, groupBy: false }).sql;
  assert.doesNotMatch(plain, /JOIN|GROUP BY|HAVING/);
  assert.match(plain, /WHERE e\.salary > 40000;/);
  assert.equal(runSql({ ...SQL_DEFAULTS, join: false }).groups[0].label, 10);
});

const run = (opts) => atomicityStep(atomicityStep(ATOMICITY_START, opts), opts);

test('atomicity outcomes', () => {
  const ok = run({ crash: false, atomicity: false });
  assert.deepEqual([ok.a, ok.b, ok.outcome], [400, 400, 'committed']);
  const lost = run({ crash: true, atomicity: false });
  assert.deepEqual([lost.a, lost.b, lost.a + lost.b, lost.outcome], [400, 300, 700, 'lost']);
  const back = run({ crash: true, atomicity: true });
  assert.deepEqual([back.a, back.b, back.outcome], [500, 300, 'rolledBack']);
  assert.equal(atomicityStep(back, { crash: true, atomicity: true }), back);
});

test('normalization: anomaly, then one edit reaches everyone', () => {
  assert.deepEqual(inconsistentDepts(UNNORMALIZED), []);
  const edited = UNNORMALIZED.map((r) => (r.id === 1 ? { ...r, dept_head: 'Dr.New' } : r));
  assert.deepEqual(inconsistentDepts(edited), ['CSE']);
  const split = normalize(edited, 1);
  assert.equal(split.departments.length, 2);
  assert.equal(split.departments[0].dept_head, 'Dr.New');
  assert.deepEqual(Object.keys(split.students[0]), ['id', 'student', 'dept', 'course']);
  const heads = joinStudents(split).filter((r) => r.dept === 'CSE').map((r) => r.dept_head);
  assert.deepEqual(heads, ['Dr.New', 'Dr.New']);
});

test('flat files go stale', () => {
  const phones = { ...flatStart(), Exam: '12345' };
  assert.deepEqual(staleViews(phones, 'Exam'), ['Library', 'Hostel']);
  assert.deepEqual(staleViews(flatStart(), null), []);
});

test('search: BFS and DFS reach G', () => {
  const bfs = searchTrace('bfs');
  assert.deepEqual(bfs.at(-1).path, ['A', 'B', 'E', 'G']);
  assert.deepEqual(bfs.at(-1).visited, ['A', 'B', 'C', 'D', 'E', 'F', 'G']);
  assert.deepEqual(bfs[1].frontier, ['B', 'C']);
  const dfs = searchTrace('dfs');
  assert.deepEqual(dfs.at(-1).visited, ['A', 'B', 'D', 'E', 'G']);
});

test('deleting student 1 orphans E1 and E2', () => {
  assert.deepEqual(orphans(STUDENTS, ENROLLMENTS), []);
  assert.deepEqual(orphans(STUDENTS.filter((s) => s.sid !== 1), ENROLLMENTS).map((e) => e.eid), ['E1', 'E2']);
});

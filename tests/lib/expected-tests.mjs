// Guard against tests that vanish in silence: a file that never loads has no failures, so the runner compares
// what ran with what is expected here. Used by tests/run.mjs on full suites (not with --only or --grep).
// Added tests: raise the numbers. Removed tests on purpose: lower them in the same commit.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './env.mjs';

export const EXPECTED = {
  unit: {
    total: 472, // plus 43 that check its answers and solve every question a second time, plus 8 for the new evaluation test, plus 9 for the story lessons; 309, plus 17 Phase 3 rule tests, plus 5 Phase 2 tests (P2-03 to P2-07), plus 10 Phase 4 tests (chapter length, old records), plus 10 for BCNF, plus 3 for P4-03, plus 22 of Phase 6 (routing borders, lesson inventory, the queue of lesson steps), plus 22 of its last corrections (one id per step, scores topic by topic), plus 13 for the order of sign-ins
    // Loaded through tests/unit/existing.test.mjs.
    files: {
      'backend/scripts/test_personalise.mjs': 19,
      'backend/scripts/test_video_ranking.mjs': 18,
      'frontend/src/components/lessonFlow/lessonFlow.test.mjs': 13,
      'frontend/src/components/lessonWidgets/logic.test.mjs': 13,
      'frontend/src/components/evaluation/coachLines.test.mjs': 5,
      'frontend/src/components/scene/approach/assist.test.mjs': 10,
      'frontend/src/components/scene/approach/teach.test.mjs': 7,
      'frontend/src/story/story.test.mjs': 9,
    },
  },
  content: { total: 623, files: {} }, // lessons.test.mjs loads two scene test files the same way; plus 7 for moves in another order, plus 11 in reachable.test.mjs
};

/** The names of the tests written at the top level of a file: test('name', ... A test.skip( is not one. */
export const namesIn = (source) => [...source.matchAll(/^test\((['"`])((?:\\.|(?!\1).)*)\1/gm)].map((m) => m[2].replace(/\\(.)/g, '$1'));

/** ran: the names of the tests that ran and were not skipped. Returns one line per problem. */
export function missingTests(expected, ran, read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8')) {
  const problems = [];
  const left = new Map();
  for (const n of ran) left.set(n, (left.get(n) ?? 0) + 1);
  for (const [file, count] of Object.entries(expected.files)) {
    const done = namesIn(read(file)).filter((n) => { const c = left.get(n) ?? 0; left.set(n, c - 1); return c > 0; }).length;
    if (done < count) problems.push(`${file}: ${done === 0 ? 'no tests ran' : `only ${done} tests ran`}, expected ${count}`);
  }
  if (ran.length < expected.total) problems.push(`Only ${ran.length} tests ran, expected at least ${expected.total}`);
  return problems;
}

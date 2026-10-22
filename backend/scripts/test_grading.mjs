// Grading engine checks. Run from backend/: node scripts/test_grading.mjs
import { gradeAnswer } from '../src/services/grading.js';

const cases = [
  // [label, qtype, correct, response, expected is_correct, expected partial_score]
  ['mcq right (lowercase)', 'mcq', 'B', 'b', true, 1],
  ['mcq wrong', 'mcq', 'B', 'C', false, 0],

  ['multi right (any order)', 'multi', ['A', 'B', 'C'], ['C', 'A', 'B'], true, 1],
  ['multi wrong (partial 2/4)', 'multi', ['A', 'B', 'C'], ['A', 'B', 'D'], false, 0.5],

  ['fill_blank right (case/space)', 'fill_blank', ['BCNF', 'Boyce-Codd Normal Form'], '  boyce-codd   normal form ', true, 1],
  ['fill_blank wrong', 'fill_blank', ['BCNF', 'Boyce-Codd Normal Form'], '3NF', false, 0],

  ['numeric right (within tolerance)', 'numeric', { value: 9.81, tolerance: 0.05, unit: 'm/s^2' }, { value: '9.8' }, true, 1],
  ['numeric wrong (outside tolerance)', 'numeric', { value: 2, tolerance: 0 }, { value: 3 }, false, 0],

  ['code_output right (trailing spaces)', 'code_output', 'Hello\nWorld', '  Hello   \nWorld  \n', true, 1],
  ['code_output wrong', 'code_output', '3', '5', false, 0],

  ['ordering right', 'ordering', ['A', 'B', 'C', 'D'], ['A', 'B', 'C', 'D'], true, 1],
  ['ordering wrong (partial 2/4)', 'ordering', ['A', 'B', 'C', 'D'], ['A', 'B', 'D', 'C'], false, 0.5],

  ['null response', 'mcq', 'A', null, false, 0],
  ['empty array response', 'multi', ['A'], [], false, 0],
  ['empty numeric response', 'numeric', { value: 0, tolerance: 0 }, { value: '' }, false, 0],
];

let failed = 0;
for (const [label, qtype, correct, response, wantOk, wantPartial] of cases) {
  const got = gradeAnswer(qtype, correct, response);
  const pass = got.is_correct === wantOk && Math.abs(got.partial_score - wantPartial) < 1e-9;
  if (!pass) failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${qtype.padEnd(11)} ${label}  -> ${JSON.stringify(got)}`);
}
console.log(`\n${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);

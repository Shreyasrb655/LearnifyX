// Phase 1C: "I don't know this yet". The shared rules (tasks/logic/selfReport.js), on the server's file and the page's copy:
// what one item of an evaluation is, which item may take the place of a saved one, and what a request may say.
import '../lib/unit-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/env.mjs';
import * as server from '../../backend/src/tasks/logic/selfReport.js';
import * as browser from '../../frontend/src/components/tasks/logic/selfReport.js';
const { submitAttemptValidator } = await import('../../backend/src/validators/assessmentValidators.js');

const cases = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/meaningful.json'), 'utf8'));
const show = (v) => JSON.stringify(v);

for (const [side, lib] of [['backend', server], ['frontend', browser]]) {
  test(`${side}: every question format is counted, unsure or blank; a real answer wins over unsure, unsure over a fragment`, () => {
    for (const [q, r] of cases.counts) for (const report of [null, 'unsure']) assert.equal(lib.itemKind(cases.questions[q], r, report), 'counted', `${q} ${show(r)} ${report}`);
    for (const [q, r] of cases.does_not_count) {
      assert.equal(lib.itemKind(cases.questions[q], r, null), 'blank', `${q} ${show(r)}`);
      assert.equal(lib.itemKind(cases.questions[q], r, 'unsure'), 'unsure', `${q} ${show(r)}`);
    }
    for (const q of Object.keys(cases.questions)) {
      assert.equal(lib.itemKind(cases.questions[q], null, 'unsure'), 'unsure', q);
      for (const made of ['UNSURE', true, ['unsure'], {}, 1]) assert.equal(lib.itemKind(cases.questions[q], null, made), 'blank', `${q} ${show(made)}`);
    }
    assert.equal(lib.itemKind(cases.questions.slider, 0, 'unsure'), 'counted', 'a slider at zero is an answer');
  });
}

test('one saved item has one mark, whatever the order of its keys; other items have another', () => {
  const m = server.itemMark;
  assert.equal(m({ task: 'sql_query', sql: 'SELECT é 😀' }), m({ sql: 'SELECT é 😀', task: 'sql_query' }));
  const all = [null, 0, 1, '', 'A', ['A'], ['A', 'B'], ['B', 'A'], { value: 0 }, { task: 'agent_run', actions: ['Suck'] }, { task: 'agent_run', actions: ['Suck', 'Suck'] }].map((v) => m(v));
  assert.equal(new Set([...all, m(null, 'unsure')]).size, all.length + 1);
  assert.equal(m(undefined), m(null));
  const many = new Set(Array.from({ length: 50000 }, (_, i) => m({ task: 'sql_query', sql: `SELECT ${i} FROM students` })));
  assert.equal(many.size, 50000);
  for (const [q, r] of cases.counts) assert.equal(browser.itemMark(r), m(r), `${q}: page and server`);
});

test('an "unsure" replaces only an answer its page knew; a real answer always wins; a blank from a page that knew nothing removes no "unsure"', () => {
  const X = { kind: 'counted', mark: 'aX' }; const Z = { kind: 'counted', mark: 'aZ' };
  const U = { kind: 'unsure', mark: 'unsure' }; const F = { kind: 'blank', mark: 'aF' }; const none = { kind: 'blank', mark: 'none' };
  const table = [ // incoming, held, marks the page knew, may it
    [U, null, [], true], [U, none, [], true], [U, F, [], true], [U, U, [], true],
    [U, X, ['aX'], true], [U, Z, ['aX'], false], [U, X, [], false], [U, X, undefined, false], [U, X, 'aX', false],
    [X, U, [], true], [X, Z, [], true], [X, null, undefined, true],
    [F, U, ['unsure'], true], [none, U, ['aX', 'unsure'], true], [none, U, [], false], [F, U, undefined, false],
    [none, X, undefined, true], [F, X, undefined, true],
    // PHASE1C_STALE_PAGE_FIX.md: an emptied or unfinished answer takes the place of a real one only from a page that knew it.
    [none, X, ['aX'], true], [F, X, ['none', 'aX'], true], [none, X, [], false], [F, X, [], false], [none, Z, ['aX', 'none'], false], [F, Z, ['aX', 'aF'], false],
    [none, X, null, true], [F, X, 'aZ', true], [none, U, null, false], // no list: a page from before Phase 1C, as it did
    [none, F, [], true], [F, none, [], true], [F, null, [], true], // no real answer is held: nothing to lose
  ];
  for (const lib of [server, browser]) for (const [incoming, held, known, may] of table) assert.equal(lib.mayReplace(incoming, held, known), may, show([incoming.mark, held?.mark, known]));
  assert.equal(server.mayReplace(none, X, [...Array(server.MAX_MARKS).fill('a'), 'aX']), false, 'also for an emptied one');
  assert.equal(server.mayReplace(U, X, [...Array(server.MAX_MARKS).fill('a'), 'aX']), false, 'a list longer than any page sends');
});

const refused = async (answers) => {
  const req = { body: { answers } };
  for (const v of submitAttemptValidator) if (typeof v.run === 'function') { const r = await v.run(req); if (!r.isEmpty()) return r.array()[0].msg; }
  return null;
};
test('a hand-in may say "unsure" or nothing: anything else is refused', async () => {
  for (const ok of [undefined, null, 'unsure']) assert.equal(await refused([{ question_id: 1, response: null, self_report: ok }]), null, show(ok));
  for (const bad of ['Unsure', 'sure', '', 0, false, true, ['unsure'], { a: 1 }, 'unsure '])
    assert.match(await refused([{ question_id: 2, response: 1 }, { question_id: 1, self_report: bad }]) ?? 'accepted', /self_report must be/, show(bad));
});

// Phase 1C in the page's own rules: what a test page starts with when a draft, the server and a second device disagree,
// what it tells the server about earlier answers, and what it says about the counts.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/env.mjs';
import { itemMark } from '../../backend/src/tasks/logic/selfReport.js';

let u; let utils;
before(async () => {
  const kept = new Map();
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
  u = await import('../../frontend/src/components/evaluation/attemptState.js');
  utils = await import('../../frontend/src/components/assessment/assessmentUtils.js');
});
const served = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/meaningful.json'), 'utf8')).questions; // as in meaningful.test.mjs
const X = { task: 'agent_run', actions: ['Suck', 'Forward'] }; const Z = { task: 'agent_run', actions: ['Forward', 'Suck'] }; const F = { task: 'agent_run', actions: ['Suck'] };
const robot = { question_id: 1, ...served.agent };
const start = (saved, draft) => u.startingState({ questions: [robot], saved_answers: saved ? [{ question_id: 1, ...saved }] : [] }, draft);
const UNSURE = { response: null, self_report: 'unsure' };

test('attemptState: "unsure" is a state of its own, also over work already done', () => {
  assert.deepEqual([u.attemptState(robot, undefined), u.attemptState(robot, F), u.attemptState(robot, X)], ['untouched', 'in_progress', 'counted']);
  for (const v of [undefined, F, X]) assert.equal(u.attemptState(robot, v, true), 'unsure');
  assert.equal(u.attemptState(served.sql, undefined, false), 'untouched');
});

test('B06: a slider at zero is a real answer, not "nothing"', () => {
  const slider = { question_id: 2, ...served.slider };
  assert.equal(u.attemptState(slider, 0), 'counted');
  assert.equal(u.attemptState(slider, undefined), 'untouched');
  assert.equal(u.startingState({ questions: [slider], saved_answers: [{ question_id: 2, response: 0 }] }, null).answers[2], 0);
});

test('C01, C02: a page starts with the "unsure" the server holds, or the one in its draft, with the work under it', () => {
  assert.deepEqual(start(UNSURE, null), { answers: {}, unsure: { 1: true } });
  assert.deepEqual(start(null, { answers: { 1: F }, unsure: { 1: { marks: [] } } }), { answers: { 1: F }, unsure: { 1: true } });
  assert.deepEqual(start({ response: X }, { answers: { 1: X }, unsure: { 1: { marks: [itemMark(X)] } } }), { answers: { 1: X }, unsure: { 1: true } }, 'chosen while offline');
  assert.deepEqual(start({ response: F }, { answers: {}, unsure: { 1: { marks: [] } } }), { answers: {}, unsure: { 1: true } }, 'a fragment is no evidence against it');
});

test('G02: a real answer given on another device since is not hidden by an old "unsure"', () => {
  assert.deepEqual(start({ response: Z }, { answers: { 1: X }, unsure: { 1: { marks: [itemMark(X), 'unsure'] } } }), { answers: { 1: Z }, unsure: {} });
  assert.deepEqual(start({ response: Z }, { answers: {}, unsure: { 1: {} } }), { answers: { 1: Z }, unsure: {} });
});

test('G07: a draft from before Phase 1C still works, and only a real attempt in it wins over an "unsure" from elsewhere', () => {
  assert.deepEqual(start({ response: X }, { index: 0, answers: { 1: Z }, times: {} }), { answers: { 1: Z }, unsure: {} });
  assert.deepEqual(start({ response: X }, { answers: { 1: null } }), { answers: { 1: undefined }, unsure: {} }, 'B07: a cleared answer stays cleared');
  assert.deepEqual(start(UNSURE, { answers: { 1: X } }), { answers: { 1: X }, unsure: {} });
  assert.deepEqual(start(UNSURE, { answers: { 1: F } }), { answers: { 1: F }, unsure: { 1: true } });
  assert.deepEqual(start(UNSURE, { answers: { 1: null } }), { answers: { 1: undefined }, unsure: { 1: true } });
  assert.deepEqual(start(UNSURE, { answers: { 1: F }, unsure: { 1: null } }), { answers: { 1: F }, unsure: {} }, 'taken back on this device');
  // The older page reads the list of the new server: an "unsure" is an empty answer to it, not a crash.
  assert.deepEqual(utils.startingAnswers({ saved_answers: [{ question_id: 1, ...UNSURE }] }, null), { 1: null });
  assert.equal(utils.isAnswered(null), false);
});

test('what the server may hold: everything since the last confirmed message, never more than 20, the oldest kept', () => {
  let list = [];
  for (let n = 1; n <= 30; n += 1) list = u.addMark(list, n, `m${n}`);
  assert.deepEqual([list.length, list[0].mark, list[1].mark, list.at(-1).mark], [20, 'm1', 'm12', 'm30']);
  assert.deepEqual(u.confirmMark(list, 29).map((e) => e.mark), ['m29', 'm30']);
  assert.deepEqual(u.confirmMark(list, 5).map((e) => e.n)[0], 12, 'a late confirmation drops only what is older');
});

test('the counts and the way on are said without right, wrong or "failed"', () => {
  assert.equal(u.countsText({ counted: 4, unsure: 3, total: 11 }), '4 attempted · 3 unsure · 4 remaining');
  assert.equal(u.shortfallText({ counted: 6, total: 11, inProgress: 0 }), '6 of 11 questions attempted. You need 7 to finish. Try another question.');
  assert.equal(u.shortfallText({ counted: 2, total: 11, inProgress: 0, unsure: 3 }), '2 of 11 questions attempted, 3 marked "I don\'t know this yet". You need 7 attempted to finish. Try another question.');
  const honest = u.shortfallText({ counted: 3, total: 11, inProgress: 1, unsure: 4 });
  assert.match(honest, /3 of 11 questions attempted, 4 marked .* One answer is still in progress\. You can also hand it in like this\. .* counts toward starting from the basics\.$/);
  assert.doesNotMatch(honest, /wrong|fail|weak|unlocked|open/i);
});

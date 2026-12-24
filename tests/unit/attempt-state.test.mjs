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
  assert.deepEqual(start(UNSURE, { answers: { 1: X } }), { answers: { 1: X }, unsure: { 1: false } });
  assert.deepEqual(start(UNSURE, { answers: { 1: F } }), { answers: { 1: F }, unsure: { 1: true } });
  assert.deepEqual(start(UNSURE, { answers: { 1: null } }), { answers: { 1: undefined }, unsure: { 1: true } });
  assert.deepEqual(start(UNSURE, { answers: { 1: F }, unsure: { 1: null } }), { answers: { 1: F }, unsure: { 1: false } }, 'taken back on this device');
  // The older page reads the list of the new server: an "unsure" is an empty answer to it, not a crash.
  assert.deepEqual(utils.startingAnswers({ saved_answers: [{ question_id: 1, ...UNSURE }] }, null), { 1: null });
  assert.equal(utils.isAnswered(null), false);
});

// ---------- PHASE1C_STALE_PAGE_FIX.md: what the server had confirmed is nothing new ----------
const key = (v) => JSON.stringify(v);

test('savedAtStart: what the server holds, "null" for the rest, also on a new test; nothing is claimed when the server did not say', () => {
  const questions = [1, 2, 3, 4].map((question_id) => ({ question_id }));
  const saved_answers = [{ question_id: 1, response: X }, { question_id: 2, ...UNSURE }, { question_id: 3, response: 0 }];
  assert.deepEqual(utils.savedAtStart({ resumed: true, questions, saved_answers }), { 1: key(X), 2: 'unsure', 3: '0', 4: 'null' });
  assert.deepEqual(utils.savedAtStart({ resumed: true, questions, saved_answers: [] }), { 1: 'null', 2: 'null', 3: 'null', 4: 'null' });
  assert.deepEqual(utils.savedAtStart({ resumed: false, questions }), { 1: 'null', 2: 'null', 3: 'null', 4: 'null' }, 'a new test: the server holds nothing');
  assert.deepEqual(utils.savedAtStart({ resumed: true, questions }), {}, 'a server from before saved_answers');
  assert.deepEqual(utils.savedKeys(undefined), {});
});

test('nothingNew: only when the draft shows exactly what was confirmed; never for a draft from before, or with a change on its way', () => {
  const draft = (value, saved) => ({ answers: { 1: value }, saved: { 1: saved } });
  for (const [value, unsure, saved, nothing] of [
    [X, false, key(X), true], [Z, false, key(X), false], [null, false, 'null', true], [undefined, false, 'null', true], [null, false, key(X), false], [X, false, 'null', false],
    [X, true, 'unsure', true], [X, true, key(X), false], [X, false, 'unsure', false], ['unsure', false, 'unsure', false], [0, false, '0', true], [0, false, 'null', false],
    [X, false, utils.ON_ITS_WAY, false], [null, false, utils.ON_ITS_WAY, false], [null, true, utils.ON_ITS_WAY, false], [utils.ON_ITS_WAY, false, utils.ON_ITS_WAY, false], [X, false, undefined, false],
  ]) assert.equal(utils.nothingNew(draft(value, saved), 1, unsure), nothing, key([value, unsure, saved]));
  for (const old of [null, undefined, {}, { answers: { 1: X } }, { answers: { 1: null }, saved: null }]) assert.equal(utils.nothingNew(old, 1), false, key(old));
  assert.equal(utils.nothingNew({ answers: {}, saved: { 1: 'null' } }, 1), true, 'never touched');
});

test('settledIds: the questions a timer\u2019s hand-in leaves to the server; a change on its way is the page\u2019s', () => {
  const questions = [1, 2, 3, 4, 5, 6].map((question_id) => ({ question_id }));
  const answers = { 1: X, 2: Z, 3: undefined, 4: X, 5: X }; const unsure = { 4: true, 5: false };
  const saved = { 1: key(X), 2: key(X), 3: 'null', 4: 'unsure', 5: utils.ON_ITS_WAY };
  assert.deepEqual(utils.settledIds(questions, answers, unsure, saved), [1, 3, 4, 6]);
  assert.deepEqual(utils.settledIds(questions, answers, null, saved), [1, 3, 6], 'a class test has no "I do not know"');
  assert.deepEqual(utils.settledIds(questions, {}, null, {}), [1, 2, 3, 4, 5, 6], 'nothing entered, nothing known');
  assert.deepEqual(utils.settledIds(questions, answers, unsure, {}), [3, 6], 'never what the page alone knows');
});

test('startingAnswers: a draft the server had confirmed gives way to what it holds now; a change of its own does not', () => {
  const start_ = (held, draft) => utils.startingAnswers({ saved_answers: held === undefined ? [] : [{ question_id: 1, response: held }] }, draft);
  assert.deepEqual(start_(Z, { answers: { 1: X }, saved: { 1: key(X) } }), { 1: Z }, 'answered elsewhere since');
  assert.deepEqual(start_(Z, { answers: { 1: null }, saved: { 1: 'null' } }), { 1: Z }, 'cleared here, answered elsewhere since');
  assert.deepEqual(start_(Z, { answers: { 1: X }, saved: { 1: 'null' } }), { 1: X }, 'never confirmed: its own');
  assert.deepEqual(start_(Z, { answers: { 1: null }, saved: { 1: key(Z) } }), { 1: undefined }, 'cleared without a connection');
  assert.deepEqual(start_(Z, { answers: { 1: X }, saved: { 1: utils.ON_ITS_WAY } }), { 1: X }, 'on its way');
  assert.deepEqual(start_(undefined, { answers: { 1: X }, saved: { 1: key(X) } }), { 1: X }, 'the server holds none: nothing is lost');
  assert.deepEqual(start_(Z, { answers: { 1: X } }), { 1: X }, 'an old draft wins, as it did');
  assert.deepEqual(start_(Z, { answers: { 1: null } }), { 1: undefined }, 'an old draft, cleared');
});

test('startingState: the same for the evaluation, with "I don\u2019t know" on either side', () => {
  const said = { 1: { marks: [itemMark(X)] } }; const saved = (k) => ({ saved: { 1: k } });
  assert.deepEqual(start({ response: Z }, { answers: { 1: X }, ...saved(key(X)) }), { answers: { 1: Z }, unsure: {} });
  assert.deepEqual(start({ response: Z }, { answers: { 1: F }, ...saved(key(F)) }), { answers: { 1: Z }, unsure: {} });
  assert.deepEqual(start({ response: Z }, { answers: { 1: X }, unsure: { 1: null }, ...saved(key(X)) }), { answers: { 1: Z }, unsure: {} });
  assert.deepEqual(start({ response: X }, { answers: { 1: X }, unsure: said, ...saved('unsure') }), { answers: { 1: X }, unsure: {} }, 'confirmed "unsure", answered elsewhere since, even with the same answer');
  assert.deepEqual(start(UNSURE, { answers: { 1: X }, ...saved(key(X)) }), { answers: { 1: X }, unsure: { 1: true } }, '"unsure" elsewhere since; the work stays under it');
  assert.deepEqual(start(UNSURE, { answers: {}, unsure: { 1: null }, ...saved('null') }), { answers: {}, unsure: { 1: true } }, 'taken back here, chosen elsewhere since');
  assert.deepEqual(start(UNSURE, { answers: { 1: F }, unsure: said, ...saved('unsure') }), { answers: { 1: F }, unsure: { 1: true } }, 'the same on both');
  // Something of its own: as before.
  assert.deepEqual(start({ response: X }, { answers: { 1: X }, unsure: said, ...saved(key(X)) }), { answers: { 1: X }, unsure: { 1: true } }, 'chosen without a connection');
  assert.deepEqual(start(UNSURE, { answers: { 1: F }, unsure: { 1: null }, ...saved('unsure') }), { answers: { 1: F }, unsure: { 1: false } }, 'taken back without a connection');
  assert.deepEqual(start({ response: X }, { answers: { 1: null }, ...saved(key(X)) }), { answers: { 1: undefined }, unsure: {} }, 'cleared without a connection');
  assert.deepEqual(start(UNSURE, { answers: { 1: X }, unsure: { 1: null }, ...saved(utils.ON_ITS_WAY) }), { answers: { 1: X }, unsure: { 1: false } }, 'a change on its way');
  assert.deepEqual(start(null, { answers: { 1: X }, ...saved(key(X)) }), { answers: { 1: X }, unsure: {} }, 'the server holds none');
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

// ---------- PHASE1C_ONE_PAGE.md: one page at a time, and whose draft counts ----------
test('onItsWay keeps what was confirmed before behind the sign, however many changes follow; it is never "nothing new"', () => {
  assert.deepEqual([utils.onItsWay(key(X)), utils.onItsWay(utils.onItsWay(key(X))), utils.onItsWay('null'), utils.onItsWay(undefined), utils.onItsWay('?')], [`?${key(X)}`, `?${key(X)}`, '?null', '?', '?']);
  for (const v of [X, null]) assert.equal(utils.nothingNew({ answers: { 1: v }, saved: { 1: utils.onItsWay(key(v)) } }, 1), false);
  assert.deepEqual(utils.settledIds([{ question_id: 1 }], { 1: X }, null, { 1: utils.onItsWay(key(X)) }), []);
});

test('a draft that was overtaken: what the server holds counts, unless this question was changed here and nobody touched it since', () => {
  // [draft shows, "unsure", confirmed to this page, server holds, what the page starts with]
  const say = (v) => (v === UNSURE ? UNSURE : v === undefined ? null : { response: v }); const no = Symbol('no row');
  for (const [shows, said, from, held, want, why] of [
    [null, false, key(X), Z, Z, 'GPT 1C-04: emptied without a connection, answered elsewhere since'],
    [F, false, key(X), Z, Z, 'an old fragment'], [X, true, key(X), Z, Z, 'an old "unsure"'], [Z, false, key(X), F, F, 'its own real answer: the other device came later'],
    [X, false, key(X), no, undefined, 'B08: emptied elsewhere since'], [X, false, key(X), UNSURE, 'unsure', 'B09'],
    [null, false, key(X), X, undefined, 'B07: emptied here, nobody touched it'], [Z, false, key(X), X, Z, 'changed here'], [X, true, key(X), X, 'unsure', 'unsure chosen here'], [X, false, 'unsure', UNSURE, X, 'taken back here'],
    [X, false, 'null', no, X, 'answered here only'], [null, true, 'null', no, 'unsure', 'the same with "unsure"'], [Z, false, `?${key(X)}`, X, Z, 'on its way, never arrived'], [Z, false, `?${key(X)}`, F, F, 'on its way, but another device was there'],
    [X, false, undefined, no, X, 'a draft that does not know: only where nobody has answered'], [null, false, undefined, Z, Z, 'the same, emptied'], [X, false, '?', Z, Z, 'nor from "?"'],
  ]) {
    const attempt = { page: 'b', overtaken: true, draft_page: null, questions: [robot], saved_answers: held === no ? [] : [{ question_id: 1, ...say(held) }] };
    const draft = { page: 'a', answers: { 1: shows }, unsure: { 1: said ? { marks: [itemMark(X)] } : null }, ...(from === undefined ? {} : { saved: { 1: from } }) };
    const got = u.startingState(attempt, draft); assert.deepEqual(got.unsure[1] ? 'unsure' : got.answers[1] ?? undefined, want, why);
    if (!said && held !== UNSURE && from !== 'unsure') assert.deepEqual(utils.startingAnswers(attempt, draft)[1] ?? undefined, want, `${why} (class and topic tests)`);
    // Not overtaken (nobody else saved anything): all of the draft, whatever was confirmed.
    if (from !== undefined && held === X && from.endsWith(key(X))) assert.deepEqual(u.startingState({ ...attempt, overtaken: false, draft_page: 'a' }, draft).answers[1] ?? null, shows, `${why}, current`);
  }
  assert.deepEqual([{ overtaken: true }, { overtaken: false, draft_page: 'x' }, { overtaken: false, draft_page: 'a' }, { overtaken: false, draft_page: null }, {}].map((a) => utils.isOvertaken(a, { page: 'a' })), [true, true, false, false, false]);
  assert.deepEqual(utils.startingAnswers({ overtaken: true, questions: [robot], saved_answers: [{ question_id: 1, response: Z }] }, null), { 1: Z }, 'no draft');
});

test('the draft of a page that opened the test later is never written over, except by the next opening', () => {
  const id = 77; const draft = (page, v) => ({ index: 0, answers: { 1: v }, page });
  utils.saveDraft(id, draft('a', X), { opening: true }); utils.saveDraft(id, draft('a', Z)); assert.deepEqual(utils.readDraft(id).answers, { 1: Z });
  utils.saveDraft(id, draft('b', X), { opening: true }); utils.saveDraft(id, draft('a', F)); assert.deepEqual([utils.readDraft(id).page, utils.readDraft(id).answers], ['b', { 1: X }]);
  utils.saveDraft(id, draft('c', Z), { opening: true }); assert.equal(utils.readDraft(id).page, 'c');
  utils.clearDraft(id); utils.saveDraft(id, draft('a', X)); assert.equal(utils.readDraft(id).page, 'a'); utils.clearDraft(id);
});

test('an opening names itself anew every time, and the drafts of this browser: at most 20, and none without storage', () => {
  const real = globalThis.localStorage; const store = {}; const set = (value) => Object.defineProperty(globalThis, 'localStorage', { value, configurable: true, writable: true });
  Object.defineProperties(store, { getItem: { value: (k) => store[k] ?? null } });
  for (let i = 0; i < 25; i += 1) store[`learnifyx.assessment.${i}`] = JSON.stringify({ page: `page${i}`, answers: {} });
  Object.assign(store, { 'learnifyx.assessment.90': '{"answers":{}}', 'learnifyx.assessment.91': 'broken', 'learnifyx.assessment-result.1': '{"page":"no"}', token: 'x' });
  try {
    set(store); const a = utils.openingOf(); const b = utils.openingOf(5);
    assert.match(a.page, /^[a-z0-9]{8,20}$/); assert.notEqual(a.page, b.page); assert.deepEqual([a.attempt_id, b.attempt_id], [undefined, 5]);
    assert.deepEqual(a.drafts, Array.from({ length: 20 }, (_, i) => `page${24 - i}`), 'the newest tests');
    Object.defineProperty(globalThis, 'localStorage', { get() { throw new Error('blocked'); }, configurable: true }); assert.deepEqual(utils.openingOf().drafts, []);
  } finally { set(real); }
});

test('"I do not know" taken back without a connection stays taken back however often the page is loaded again, also with an unfinished answer', () => {
  for (const mine of [F, X, null]) for (const names of [{}, { overtaken: true, written_by: { 1: 'a' } }]) {
    const attempt = { page: 'b', questions: [robot], saved_answers: [{ question_id: 1, ...UNSURE }], ...names };
    let draft = { page: 'a', seen: { 1: 'a' }, answers: { 1: mine }, unsure: { 1: null }, saved: { 1: 'unsure' } };
    for (let k = 0; k < 3; k += 1) {
      const got = u.startingState(attempt, draft); assert.deepEqual([Boolean(got.unsure[1]), got.answers[1] ?? null], [false, mine], `load ${k + 1}`);
      // what EvaluationRunner keeps as soon as it is open
      draft = { page: `p${k}`, seen: attempt.written_by ?? {}, answers: { 1: got.answers[1] ?? null }, saved: { 1: 'unsure' }, unsure: Object.fromEntries(Object.entries(got.unsure).map(([id, on]) => [id, on ? { marks: [] } : null])) };
    }
  }
});

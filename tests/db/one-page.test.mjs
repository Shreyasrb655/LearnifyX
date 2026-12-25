// PHASE1C_ONE_PAGE.md on the server: one page at a time works on a running test, and an answer the student emptied stays
// empty whoever hands the test in. Services inside this process (tests/lib/in-process.mjs), so two things can happen at
// exactly the same moment. Random sequences of the same rules: one-page-model.test.mjs.
import test, { after, before, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { fault, faultsHere } from '../lib/sql-faults.mjs';
import { openServices, person } from '../lib/in-process.mjs';
import { allRight, answersFor, fromJson, useDb } from '../lib/users.mjs';
import { UNSURE } from '../../backend/src/tasks/logic/selfReport.js';

faultsHere();
let s; let db; let teacher; let gate;
const one = async (sql, args) => (await db.query(sql, args))[0][0];
before(async () => {
  s = await openServices('onepage'); db = s.db; useDb(db);
  gate = await import('../../backend/src/services/evaluationGate.js');
  teacher = await person(db, { role: 'ADMIN' });
});
after(() => s?.drop());
beforeEach(() => { fault(); mock.restoreAll(); mock.method(console, 'warn', () => {}); });

let made = 0; const name = () => `page${String(made += 1).padStart(12, '0')}`;
const isSql = (q) => q.presentation?.task === 'sql_query';
const KINDS = {
  evaluation: async () => (u, o) => s.assessment.startEvaluation(u.id, o),
  'topic test': async () => (u, o) => s.assessment.startTopicTest(u.id, 45, 'visual', o),
  'class test': async () => {
    const ct = await s.classTests.createClassTest(teacher, { title: 'Check', subject_id: 410, topic_ids: [43], task_count: 2, duration_minutes: 10, max_warnings: 2, starts_at: new Date().toISOString(), branch: 'ISE', semester: 4 });
    return (u, o) => s.classTests.joinClassTest(u, ct.id, o);
  },
};
const report = (u, at, q, response, more = {}) => s.live.reportAnswer(u, { attemptId: at.attempt_id, questionId: q.question_id, index: at.questions.indexOf(q), response, ...(at.page ? { page: at.page } : {}), ...more });
const held = async (at, q) => { const r = await one('SELECT response, self_report FROM test_live_answers WHERE attempt_id = ? AND question_id = ?', [at.attempt_id, q.question_id]); return r ? r.self_report ?? fromJson(r.response) : 'no row'; };
const attempt = (at) => one('SELECT * FROM assessment_attempts WHERE id = ?', [at.attempt_id]);
const timeIsUp = (at) => db.query('UPDATE assessment_attempts SET started_at = TIMESTAMPADD(SECOND, -time_limit_seconds - extra_seconds - 3, NOW()) WHERE id = ?', [at.attempt_id]);
const code = (c) => (e) => { assert.deepEqual([e.statusCode, e.code], [409, c], e.message); return true; };
const MOVED = code('TEST_MOVED');

// ---------- 1C-03: emptied is not the same as never saved ----------

test('1C-03 with GPT\u2019s numbers: the timer of a page that still shows it does not bring back an answer or an "I do not know" that was taken back', async () => {
  const outcomes = [];
  for (const end of ['timer', 'End test']) for (const what of ['answer', 'unsure', 'fragment']) {
    const u = await person(db); const at = await s.assessment.startEvaluation(u.id); const all = await allRight(at.questions); const k = at.questions.findIndex(isSql);
    const others = all.filter((_, i) => i !== k).slice(0, 6); const page = [...others];
    for (const a of others) await report(u, at, at.questions.find((q) => q.question_id === a.question_id), a.response);
    const q = at.questions[k];
    if (what === 'unsure') { await report(u, at, q, null, { selfReport: UNSURE }); page.push({ question_id: q.question_id, response: null, self_report: UNSURE }); }
    else { const response = what === 'answer' ? all[k].response : { ...all[k].response, sql: 'SELECT 1' }; await report(u, at, q, response); if (what === 'answer') page.push({ ...all[k] }); }
    await report(u, at, q, null, { replaces: what === 'unsure' ? [UNSURE] : undefined }); assert.equal(await held(at, q), null, 'the other device emptied it');
    const ids = at.questions.map((x) => x.question_id);
    if (end === 'timer') await s.live.handIn(u.id, at.attempt_id, page, ids); else await s.live.endTest(teacher, at.attempt_id);
    const a = await attempt(at); const rows = (await db.query('SELECT question_id FROM assessment_answers WHERE attempt_id = ? AND (response IS NOT NULL OR self_report IS NOT NULL)', [at.attempt_id]))[0];
    outcomes.push(`${what}: ${a.status} ${a.correct_count} ${Number(a.score_pct)} addressed ${a.addressed_count} rows ${rows.length} ${(await gate.evaluationGateStatus(u.id)).reason} ${(await gate.evaluationGateStatus(u.id)).qualifying_attempts ?? 0}`);
  }
  assert.deepEqual(outcomes.slice(0, 3), outcomes.slice(3), 'the timer and a teacher read the same');
  for (const o of outcomes) assert.match(o, /: abandoned 6 54\.55 addressed null rows 6 required 0$/, o);
});

test('use_saved: never saved keeps what the page has; emptied removes it; zero, an empty text and what is saved keep their meaning', async () => {
  const u = await person(db); const at = await s.assessment.startEvaluation(u.id); const all = await allRight(at.questions); const ids = at.questions.map((q) => q.question_id);
  const [gone, kept, other, zero] = at.questions.filter((q) => !isSql(q)); const of = (q) => all.find((a) => a.question_id === q.question_id); const wrong = await answersFor([other], () => false);
  await report(u, at, gone, of(gone).response); await report(u, at, gone, null); await report(u, at, other, wrong[0].response);
  await db.query('INSERT INTO test_live_answers (attempt_id, question_id, question_index, response) VALUES (?, ?, 3, ?)', [at.attempt_id, zero.question_id, '0']);
  let sent = null; const real = s.assessment.submitAttempt; mock.method(s.assessment.assessmentService ?? s.assessment, 'submitAttempt', async (a, b, answers, o) => { sent = await answers(s.pool); return real(a, b, answers, o); });
  await s.live.handIn(u.id, at.attempt_id, [of(gone), of(kept), of(other)], [...ids, 99999999]).catch(() => {}); // 0 is no answer to that question: only what is handed in matters here
  const by = Object.fromEntries(sent.map((a) => [a.question_id, a.response]));
  assert.deepEqual(by, { [kept.question_id]: of(kept).response, [other.question_id]: wrong[0].response, [zero.question_id]: 0 });
});

// ---------- one page at a time ----------

for (const [kind, make] of Object.entries(KINDS)) {
  test(`${kind}: only the page that opened it last can answer, move, leave the window or hand in; the older one can go on after opening it again`, async () => {
    const open = await make(); const u = await person(db); const A = await open(u, { page: name() }); const B = await open(u, { page: name() });
    assert.deepEqual([A.resumed, B.resumed, A.attempt_id === B.attempt_id, A.overtaken, B.overtaken], [false, true, true, false, true]);
    const q = A.questions.find((x) => !isSql(x)) ?? A.questions[0]; const [{ response: X }] = await answersFor([q], () => false); const [{ response: Y }] = await answersFor([q]);
    await report(u, B, q, X);
    const events = async () => (await one("SELECT COUNT(*) AS n FROM test_events WHERE attempt_id = ? AND type IN ('answered', 'viewing', 'focus_lost', 'idle', 'tab_switch')", [A.attempt_id])).n; const was = await events();
    const as = (page) => ({ attemptId: A.attempt_id, page });
    for (const page of [A.page, undefined, null, 'somebodyelse', 7]) {
      for (const response of [Y, null]) await assert.rejects(report(u, A, q, response, { page }), MOVED);
      await assert.rejects(report(u, A, q, Y, { page, replay: true, replaces: ['none'] }), MOVED);
      await assert.rejects(s.live.reportPosition(u, { ...as(page), index: 1 }), MOVED); await assert.rejects(s.live.reportFocus(u, { ...as(page), state: 'lost' }), MOVED);
      await assert.rejects(s.live.reportIdle(u, { ...as(page), state: 'idle' }), MOVED); await assert.rejects(s.live.reportAway(u, { ...as(page), ms: 60000 }), MOVED);
      for (const useSaved of [[], A.questions.map((x) => x.question_id)]) await assert.rejects(s.live.handIn(u.id, A.attempt_id, [{ question_id: q.question_id, response: Y }], useSaved, { page }), MOVED);
      const joined = await s.live.joinTest(u, A.attempt_id, { page }); assert.deepEqual([joined.moved, joined.messages], [true, []]);
    }
    assert.deepEqual([await held(A, q), await events(), (await attempt(A)).status, Number((await attempt(A)).tab_switches ?? 0)], [X, was, 'in_progress', 0]);
    assert.equal((await s.live.joinTest(u, A.attempt_id, { page: B.page })).moved, undefined);
    const again = await open(u, { page: name(), drafts: [A.page], attemptId: A.attempt_id }); // "Continue here"
    assert.deepEqual([again.resumed, again.draft_page, again.overtaken, again.saved_answers.map((a) => a.response)], [true, null, true, [X]]);
    await report(u, again, q, Y); await assert.rejects(report(u, B, q, null), MOVED); assert.deepEqual(await held(A, q), Y);
    await assert.rejects(s.live.handIn(u.id, B.attempt_id, [], [], { page: B.page }), MOVED);
    const { result } = await s.live.handIn(u.id, A.attempt_id, [{ question_id: q.question_id, response: Y }], [], { page: again.page }); assert.equal(result.answered_count, 1);
    // Over: "Continue here" and "Resume" say so and start nothing new.
    await assert.rejects(open(u, { page: name(), attemptId: A.attempt_id }), (e) => e.statusCode === 409 && (kind === 'class test' || e.code === 'TEST_FINISHED'));
    assert.equal((await one('SELECT COUNT(*) AS n FROM assessment_attempts WHERE user_id = ?', [u.id])).n, 1);
  });

  test(`${kind}: the time is up on a page that is not in use: what is saved is handed in, once, and never before the time is up`, async () => {
    const open = await make(); const u = await person(db); const A = await open(u, { page: name() }); const B = await open(u, { page: name() });
    const q = B.questions.find((x) => !isSql(x)) ?? B.questions[0]; const [right] = await answersFor([q]); const [old] = await answersFor([q], () => false); await report(u, B, q, right.response);
    const late = (page = A.page) => s.live.handIn(u.id, A.attempt_id, [old], [], { page, savedOnly: true });
    await assert.rejects(late(), code('TEST_RUNNING')); await db.query('UPDATE assessment_attempts SET started_at = TIMESTAMPADD(SECOND, -time_limit_seconds - 3, NOW()) WHERE id = ?', [A.attempt_id]);
    await s.live.addTime(teacher, A.attempt_id, 5); await assert.rejects(late(), code('TEST_RUNNING')); // a teacher added time
    const stranger = await person(db); await timeIsUp(A); await assert.rejects(s.live.handIn(stranger.id, A.attempt_id, [], [], { page: A.page, savedOnly: true }), (e) => e.statusCode === 404);
    const two = await Promise.allSettled([late(), late(B.page)]); assert.deepEqual(two.map((r) => r.status).sort(), ['fulfilled', 'rejected']); assert.equal(two.find((r) => r.reason).reason.statusCode, 409);
    const rows = (await db.query('SELECT question_id, response FROM assessment_answers WHERE attempt_id = ? AND response IS NOT NULL', [A.attempt_id]))[0]; assert.deepEqual(rows.map((r) => [r.question_id, fromJson(r.response)]), [[q.question_id, right.response]]);
  });
}

test('opened somewhere else while an answer is being saved: either the new page has it, or it is refused and never arrives', async () => {
  const seen = new Set();
  for (let k = 0; k < 40; k += 1) {
    const u = await person(db); const A = await s.assessment.startEvaluation(u.id, { page: name() }); const q = A.questions.find((x) => !isSql(x)); const [{ response: X }] = await answersFor([q]);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const [saved, B] = await Promise.all([wait(k % 2 ? 0 : k / 4).then(() => report(u, A, q, X)).then(() => true, (e) => { MOVED(e); return false; }), wait(k % 2 ? k / 4 : 0).then(() => s.assessment.startEvaluation(u.id, { page: name() }))]);
    assert.deepEqual([B.saved_answers.length, await held(A, q)], saved ? [1, X] : [0, 'no row'], `round ${k}`); seen.add(saved);
  }
  assert.deepEqual([...seen].sort(), [false, true], 'both happened');
});

test('opened somewhere else between the look and the write, and while SQL is checked at the hand-in or by an engine that is down: nothing of the older page gets in', async () => {
  const u = await person(db); const A = await s.assessment.startEvaluation(u.id, { page: name() }); const q = A.questions.find((x) => !isSql(x)); const sql = A.questions.find(isSql); const [{ response: X }] = await answersFor([q]); const [old] = await answersFor([sql], () => false); const [{ response: Y }] = await answersFor([sql]);
  /** The next transaction of the older page waits until the test has been opened by another page. */
  const inBetween = (then = async () => {}) => { const real = s.pool.getConnection.bind(s.pool); let first = true; let opened; mock.method(s.pool, 'getConnection', async () => { if (first) { first = false; opened = await s.assessment.startEvaluation(u.id, { page: name() }); await then(opened); } return real(); }); return () => opened; };
  inBetween(); await assert.rejects(report(u, A, q, X), MOVED); mock.restoreAll(); assert.equal(await held(A, q), 'no row');
  const B = await s.assessment.startEvaluation(u.id, { page: name() }); inBetween(); await assert.rejects(s.live.handIn(u.id, A.attempt_id, [old], [], { page: B.page }), MOVED); mock.restoreAll(); assert.equal((await attempt(A)).status, 'in_progress');
  const C = await s.assessment.startEvaluation(u.id, { page: name() }); fault({ crash: 'start' });
  const opened = inBetween((D) => report(u, D, sql, Y)); await assert.rejects(s.live.handIn(u.id, A.attempt_id, [old], [], { page: C.page }), MOVED); mock.restoreAll(); fault();
  assert.deepEqual([await held(A, sql), (await attempt(A)).active_page], [Y, opened().page], 'not what the older page showed');
});

test('SQL cannot be checked when the time is up: the paused page is told, nothing changes, and its next try hands everything in', async () => {
  const u = await person(db); const A = await s.assessment.startEvaluation(u.id, { page: name() }); const B = await s.assessment.startEvaluation(u.id, { page: name() }); const all = await allRight(B.questions); const at = B.questions.findIndex(isSql);
  for (const i of [at, ...B.questions.keys()].filter((x, n, l) => l.indexOf(x) === n).slice(0, 7)) await report(u, B, B.questions[i], all[i].response);
  await timeIsUp(A); fault({ crash: 'start' });
  for (let k = 0; k < 2; k += 1) await assert.rejects(s.live.handIn(u.id, A.attempt_id, [], [], { page: A.page, savedOnly: true }), (e) => e.code === 'SQL_GRADING_UNAVAILABLE' && /saved/.test(e.message));
  fault(); const { result } = await s.live.handIn(u.id, A.attempt_id, [], [], { page: A.page, savedOnly: true }); assert.deepEqual([result.correct_count, result.overall_pct], [7, 63.64]);
});

test('SQL cannot be checked at the student\u2019s own hand-in: what the page in use shows is saved, also what was taken back', async () => {
  const u = await person(db); const A = await s.assessment.startEvaluation(u.id, { page: name() }); const all = await allRight(A.questions); const at = A.questions.findIndex(isSql); const [x, y] = A.questions.filter((q) => !isSql(q)); const of = (q) => all.find((a) => a.question_id === q.question_id);
  await report(u, A, x, of(x).response); fault({ crash: 'start' });
  await assert.rejects(s.live.handIn(u.id, A.attempt_id, [all[at], of(y)], [], { page: A.page }), (e) => e.code === 'SQL_GRADING_UNAVAILABLE' && /saved/.test(e.message)); fault();
  assert.deepEqual([await held(A, x), await held(A, y), await held(A, A.questions[at])], [null, of(y).response, all[at].response]);
  const B = await s.assessment.startEvaluation(u.id, { page: name(), drafts: [A.page] }); assert.equal(B.draft_page, A.page);
});

// ---------- whose draft is the newest work ----------

test('opening: a draft is current while nobody else saved anything since, also when replies were lost or the other device only looked', async () => {
  const u = await person(db); const first = name(); const at = await s.assessment.startEvaluation(u.id, { page: first }); const q = at.questions.find((x) => !isSql(x)); const [{ response: X }] = await answersFor([q]); const [{ response: Y }] = await answersFor([q], () => false);
  const open = async (drafts, page = name()) => { const r = await s.assessment.startEvaluation(u.id, { page, drafts }); return { page, says: [r.draft_page, r.overtaken], r }; };
  const page = (p) => ({ ...at, page: p });
  assert.deepEqual((await open([first])).says, [first, false], 'loaded again');
  for (let k = 0; k < 9; k += 1) assert.deepEqual((await open(['unknown00', first])).says, [first, false], 'replies lost, one after another');
  const B = await open([]); assert.deepEqual(B.says, [null, true], 'another device that has nothing'); await s.live.joinTest(u, at.attempt_id, { page: B.page });
  const again = await open([first]); assert.deepEqual(again.says, [first, false], 'the other device only looked');
  await report(u, page(again.page), q, X); assert.deepEqual((await open([first])).says, [null, true], 'an older draft of the same browser is out of date too');
  const b2 = await open([B.page]); assert.deepEqual(b2.says, [null, true]); await report(u, page(b2.page), q, X); assert.deepEqual((await open([again.page])).says, [again.page, false], 'the same answer again changes nothing');
  const b3 = await open([b2.page]); assert.deepEqual(b3.says, [b2.page, false]); await report(u, page(b3.page), q, Y);
  assert.deepEqual((await open([again.page])).says, [null, true]); assert.deepEqual((await open([again.page, b3.page])).says, [b3.page, false]);
  const row = await attempt(at); assert.ok(row.current_pages.length <= 255 && row.current_pages.split(',').length <= 12); assert.equal(row.current_pages.split(',')[0], b3.page, 'whoever saved last stays in the list');
  for (let k = 0; k < 30; k += 1) await open([]); assert.deepEqual((await open([b3.page])).says, [b3.page, false], 'however often it was opened since');
});

test('a draft that was overtaken takes back only what nobody else saved since: not an answer emptied, or given again, on the other device; a change whose confirmation was lost stays', async () => {
  const utils = await import('../../frontend/src/components/assessment/assessmentUtils.js'); const state = await import('../../frontend/src/components/evaluation/attemptState.js');
  for (const [kind, make] of Object.entries(KINDS)) for (const [what, first, sent, elsewhere, want] of [
    ['answered and emptied on the other device', null, [], ['Z', null], null], ['changed and changed back there', 'X', [], ['Z', 'X'], 'X'],
    ['its own change arrived, the confirmation did not', 'X', ['Z'], [], 'Y'], ['nobody touched it', 'X', [], [], 'Y'],
  ]) {
    const open = await make(); const u = await person(db); const A = await open(u, { page: name() }); const [q, other] = A.questions; const V = { X: (await answersFor([q], () => false))[0].response, Z: (await answersFor([q]))[0].response, Y: { ...(await answersFor([q]))[0].response, note: 'newest' } };
    if (first) await report(u, A, q, V[first]);
    for (const v of sent) await report(u, A, q, V[v]);
    const k = utils.itemKey(first && V[first]); const draft = { page: A.page, seen: A.written_by ?? {}, answers: { [q.question_id]: V.Y }, saved: { [q.question_id]: sent.length ? utils.onItsWay(k) : k } };
    const B = await open(u, { page: name() }); for (const v of elsewhere) await report(u, B, q, v && V[v]);
    await report(u, B, other, (await answersFor([other]))[0].response);
    const again = await open(u, { page: name(), drafts: [A.page] }); assert.equal(again.overtaken, true);
    const shows = kind === 'evaluation' ? state.startingState(again, draft).answers : utils.startingAnswers(again, draft);
    assert.deepEqual(shows[q.question_id] ?? null, want && V[want], `${kind}: ${what}`);
  }
});

test('a client that gives no name takes the test like before, and a page with a name after it is not told anything about its draft', async () => {
  const u = await person(db); const A = await s.assessment.startEvaluation(u.id, { page: name() }); const q = A.questions.find((x) => !isSql(x)); const [{ response: X }] = await answersFor([q]); const [{ response: Y }] = await answersFor([q], () => false);
  const old = await s.assessment.startEvaluation(u.id); assert.deepEqual([old.page, old.draft_page, old.overtaken], [undefined, undefined, undefined]); assert.deepEqual([(await attempt(A)).active_page, (await attempt(A)).current_pages], [null, null]);
  await report(u, old, q, X); await report(u, A, q, Y, { replay: true }); assert.deepEqual(await held(A, q), X, 'the older protection still works'); await report(u, A, q, Y); assert.deepEqual(await held(A, q), Y);
  const next = await s.assessment.startEvaluation(u.id, { page: name(), drafts: [A.page] }); assert.deepEqual([next.draft_page, next.overtaken], [null, false]);
});

test('a page without a name (open since before the update) saves while a page with a name opens the test: refused, and what it kept at a hand-in too', async () => {
  for (const how of ['answer', 'hand-in without SQL']) {
    const u = await person(db); const old = await s.assessment.startEvaluation(u.id); const q = old.questions.find((x) => !isSql(x)); const sql = old.questions.find(isSql); const all = await allRight(old.questions); const of = (x) => all.find((a) => a.question_id === x.question_id);
    const conn = await db.getConnection(); await conn.beginTransaction(); await conn.query('UPDATE assessment_attempts SET active_page = ? WHERE id = ?', [name(), old.attempt_id]); // the opening, not finished yet
    if (how !== 'answer') fault({ crash: 'start' });
    const sent = (how === 'answer' ? report(u, old, q, of(q).response) : s.live.handIn(u.id, old.attempt_id, [of(sql), of(q)])).then(() => 'saved', (e) => e.code);
    await new Promise((r) => setTimeout(r, 600)); await conn.commit(); conn.release();
    assert.equal(await sent, 'TEST_MOVED', how); fault(); assert.equal(await held(old, q), 'no row', how);
  }
});

test('class test: leaving the window counts on the page in use only, and the time a teacher added is told to a page that joins again', async () => {
  const open = await KINDS['class test'](); const u = await person(db); const A = await open(u, { page: name() }); const B = await open(u, { page: name() }); const away = (page) => s.live.reportAway(u, { attemptId: A.attempt_id, page, ms: 5000 });
  assert.equal((await away(B.page)).count, 1); for (let k = 0; k < 4; k += 1) await assert.rejects(away(A.page), MOVED); assert.equal((await away(B.page)).count, 2);
  const limit = (await s.live.joinTest(u, A.attempt_id, { page: B.page })).limit; await s.live.addTime(teacher, A.attempt_id, 5);
  for (const page of [A.page, B.page]) assert.equal((await s.live.joinTest(u, A.attempt_id, { page })).limit, limit + 300);
  await s.live.reportAway(u, { attemptId: A.attempt_id, page: B.page, ms: 5000 }); assert.deepEqual([(await attempt(A)).status, (await attempt(A)).ended_reason], ['completed', 'left_window']);
});

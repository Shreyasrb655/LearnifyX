// PHASE1C_HAND_IN.md: whoever ends a test (a teacher, the clock, the warnings, a paused page, the page's
// own timer) decides from what is true when the attempt is locked, not from what was read before. An answer that was
// confirmed to the student is in the hand-in; one that came too late is not confirmed. Time added and warnings set back
// either count, or the teacher is told that the test was over. Services inside this process, so that the second thing
// happens exactly between the look and the lock.
import test, { after, before, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { fault, faultsHere, workersStarted } from '../lib/sql-faults.mjs';
import { openServices, person } from '../lib/in-process.mjs';
import { allRight, answersFor, fromJson, useDb } from '../lib/users.mjs';
import { UNSURE, itemMark } from '../../backend/src/tasks/logic/selfReport.js';

faultsHere();
let s; let db; let teacher; const one = async (q, a) => (await db.query(q, a))[0][0];
before(async () => { s = await openServices('thelock'); db = s.db; useDb(db); teacher = await person(db, { role: 'ADMIN' }); });
after(() => s?.drop());
beforeEach(() => { fault(); mock.restoreAll(); mock.method(console, 'warn', () => {}); });

let made = 0; const name = () => `lockpage${String(made += 1).padStart(8, '0')}`;
const isSql = (q) => q.presentation?.task === 'sql_query';
const report = (u, at, a, page = at.page) => s.live.reportAnswer(u, { attemptId: at.attempt_id, questionId: a.question_id, index: at.questions.findIndex((q) => q.question_id === a.question_id), response: a.response, ...(a.self_report ? { selfReport: a.self_report } : {}), ...(a.replaces ? { replaces: a.replaces } : {}), page });
/** Before each of the next transactions, one of these is done: exactly between what was read before it and its row lock. */
const between = (...jobs) => { const real = s.pool.getConnection.bind(s.pool); let busy = false; mock.method(s.pool, 'getConnection', async () => { if (!busy && jobs.length) { busy = true; await jobs.shift()(); busy = false; } return real(); }); };
/** The same before the next plain statement that matches. */
const beforeStatement = (what, then) => { const real = s.pool.execute.bind(s.pool); let first = true; mock.method(s.pool, 'execute', async (q, a) => { if (first && what.test(q)) { first = false; await then(); } return real(q, a); }); };
const now = async (at) => { const a = await one('SELECT status, correct_count, score_pct, ended_reason, extra_seconds, tab_switches FROM assessment_attempts WHERE id = ?', [at.attempt_id]); return { ...a, score_pct: a.score_pct == null ? null : Number(a.score_pct) }; };
const handedIn = async (at) => Object.fromEntries((await db.query('SELECT question_id, response, self_report FROM assessment_answers WHERE attempt_id = ? AND (response IS NOT NULL OR self_report IS NOT NULL)', [at.attempt_id]))[0].map((r) => [r.question_id, r.self_report ?? fromJson(r.response)]));
const timeIsUp = (at, seconds = 40) => db.query('UPDATE assessment_attempts SET started_at = TIMESTAMPADD(SECOND, -time_limit_seconds - extra_seconds - ?, NOW()) WHERE id = ?', [seconds, at.attempt_id]);
const said = (job) => job.then((x) => x ?? 'done', (e) => e.code ?? e.statusCode ?? e.message);
const away = (u, at) => s.live.reportAway(u, { attemptId: at.attempt_id, page: at.page, ms: 60000 });

/** Six right answers in an evaluation: not enough. The seventh makes it 63.64%. */
async function six({ sql = false } = {}) {
  const u = await person(db); const at = await s.assessment.startEvaluation(u.id, { page: name() }); const all = await allRight(at.questions); const q = at.questions.find(isSql);
  const rest = all.filter((a) => a.question_id !== q.question_id); for (const a of rest.slice(0, 6)) await report(u, at, a);
  return { u, at, seventh: sql ? all.find((a) => a.question_id === q.question_id) : rest[6], sixth: rest[5] };
}
/** Two of three right answers in a class test, one warning allowed. */
async function two(max = 1) {
  const u = await person(db); const ct = await s.classTests.createClassTest(teacher, { title: 'Lock', subject_id: 411, topic_ids: [45], task_count: 3, duration_minutes: 10, max_warnings: max, starts_at: new Date().toISOString(), branch: 'ISE', semester: 4 });
  const at = await s.classTests.joinClassTest(u, ct.id, { page: name() }); const all = await allRight(at.questions); for (const a of all.slice(0, 2)) await report(u, at, a);
  return { u, at, last: all[2], all };
}
const ENDS = {
  'a teacher presses "End test"': (x) => s.live.endTest(teacher, x.at.attempt_id),
  'the timer of a paused page': async (x) => { await timeIsUp(x.at, 1); return s.live.handIn(x.u.id, x.at.attempt_id, [], [], { page: 'pausedpage1', savedOnly: true }); },
  'the timer of the page in use': (x) => s.live.handIn(x.u.id, x.at.attempt_id, [], x.at.questions.map((q) => q.question_id), { page: x.at.page }),
};

for (const [who, end] of Object.entries(ENDS)) for (const sql of [false, true]) {
  test(`saved while it ends, ${who}: the seventh ${sql ? 'answer, an SQL one,' : 'answer'} is saved and confirmed while the hand-in is prepared: 7 of 11, 63.64%, completed`, async () => {
    const x = await six({ sql }); let told; const job = async () => { told = await said(report(x.u, x.at, x.seventh)); };
    // For the paused page the first transaction is its own too: the clock is moved with a plain statement.
    between(job); await end(x); assert.equal(told, 'done'); const a = await now(x.at); assert.deepEqual([a.status, a.correct_count, a.score_pct], ['completed', 7, 63.64]); assert.deepEqual((await handedIn(x.at))[x.seventh.question_id], x.seventh.response);
  });
}

for (const [who, end] of Object.entries(ENDS)) test(`saved while it ends, ${who}: the hand-in has begun and waits for the lock while the seventh answer is saved: 7 of 11, 63.64%, completed`, async () => {
  const x = await six(); const q = x.seventh.question_id; let saved;
  between(async () => {
    const conn = await s.pool.getConnection(); await conn.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED'); await conn.beginTransaction(); await conn.execute('SELECT id FROM assessment_attempts WHERE id = ? FOR UPDATE', [x.at.attempt_id]);
    await conn.execute('INSERT INTO test_live_answers (attempt_id, question_id, question_index, response, is_correct, partial_score, page) VALUES (?, ?, ?, ?, 0, 0, ?)', [x.at.attempt_id, q, x.at.questions.findIndex((z) => z.question_id === q), JSON.stringify(x.seventh.response), x.at.page]);
    saved = new Promise((r) => setTimeout(r, 700)).then(() => conn.commit()).finally(() => conn.release()); // the hand-in's transaction starts before this
  });
  await end(x); await saved; const a = await now(x.at); assert.deepEqual([a.status, a.correct_count, a.score_pct], ['completed', 7, 63.64]); assert.deepEqual((await handedIn(x.at))[q], x.seventh.response);
});

test('saved while it ends: an answer or an "I do not know" taken back while a teacher ends the test stays taken back', async () => {
  for (const unsure of [false, true]) {
    const x = await six(); const id = x.seventh.question_id; await report(x.u, x.at, unsure ? { question_id: id, response: null, self_report: UNSURE } : x.seventh);
    between(() => report(x.u, x.at, { question_id: id, response: null, ...(unsure ? { replaces: [UNSURE] } : {}) })); await s.live.endTest(teacher, x.at.attempt_id);
    const a = await now(x.at); assert.deepEqual([a.status, a.correct_count, a.score_pct, id in await handedIn(x.at)], ['abandoned', 6, 54.55, false]);
  }
});

test('saved while it ends, class test: the time runs out on the server, or the last warning is used, while the last answer is on its way: counted when it was confirmed, else refused', async () => {
  const x = await two(); await timeIsUp(x.at); between(() => report(x.u, x.at, x.last)); await s.live.submitExpired(x.at.attempt_id); mock.restoreAll(); assert.deepEqual([(await now(x.at)).score_pct, (await now(x.at)).ended_reason], [100, 'time_up']);
  const seen = new Set();
  for (let i = 0; i < 24; i += 1) {
    const y = await two(0); const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const [told] = await Promise.all([wait(i % 2 ? 0 : i / 3).then(() => said(report(y.u, y.at, y.last))), wait(i % 2 ? i / 3 : 0).then(() => away(y.u, y.at))]);
    const a = await now(y.at); assert.deepEqual([a.ended_reason, a.correct_count], ['left_window', told === 'done' ? 3 : 2], `round ${i}: ${told}`); if (told !== 'done') assert.equal(told, 409); seen.add(told);
  }
  assert.ok(seen.has('done'), [...seen].join());
});

test('saved while it ends: a student who changes an SQL answer again and again cannot hold up "End test": the last one counts, checked once each', async () => {
  const x = await six({ sql: true }); const sql = (n) => ({ ...x.seventh, response: { ...x.seventh.response, sql: x.seventh.response.sql.replace(/;\s*$/, '') + ' '.repeat(n + 1) } });
  const quiet = await six({ sql: true }); await report(quiet.u, quiet.at, quiet.seventh); fault(); await s.live.endTest(teacher, quiet.at.attempt_id); const once = workersStarted();
  await report(x.u, x.at, sql(0)); const save = (n) => () => db.query('UPDATE test_live_answers SET response = ? WHERE attempt_id = ? AND question_id = ?', [JSON.stringify(sql(n).response), x.at.attempt_id, x.seventh.question_id]);
  fault(); between(save(1), save(2), save(3), save(4)); await s.live.endTest(teacher, x.at.attempt_id);
  const a = await now(x.at); assert.deepEqual([a.status, a.correct_count], ['completed', 7]); assert.deepEqual((await handedIn(x.at))[x.seventh.question_id], sql(2).response); assert.ok(workersStarted() <= once + 2, `${workersStarted()} checks, ${once} without changes`);
});

test('saved while it ends: the new SQL answer cannot be checked: nothing is handed in, the test goes on with everything saved, and the next try works', async () => {
  const x = await six({ sql: true }); between(async () => { await report(x.u, x.at, x.seventh); fault({ crash: 'start' }); });
  await assert.rejects(s.live.endTest(teacher, x.at.attempt_id), (e) => e.code === 'SQL_GRADING_UNAVAILABLE'); mock.restoreAll(); fault();
  assert.equal((await now(x.at)).status, 'in_progress'); await s.live.endTest(teacher, x.at.attempt_id); assert.equal((await now(x.at)).correct_count, 7);
});

// ---------- decided under the lock ----------

test('decided under the lock: time added while a test whose time ran out is being handed in: the test goes on', async () => {
  const x = await two(); await timeIsUp(x.at); let told; between(async () => { told = await said(s.live.addTime(teacher, x.at.attempt_id, 10).then(() => {})); });
  assert.equal(await s.live.submitExpired(x.at.attempt_id), null); mock.restoreAll(); assert.deepEqual([told, (await now(x.at)).status], ['done', 'in_progress']); await report(x.u, x.at, x.last);
  const y = await six(); await timeIsUp(y.at, 1); between(() => s.live.addTime(teacher, y.at.attempt_id, 5)); assert.equal(await said(s.live.handIn(y.u.id, y.at.attempt_id, [], [], { page: 'pausedpage1', savedOnly: true })), 'TEST_RUNNING'); assert.equal((await now(y.at)).status, 'in_progress');
});

test('decided under the lock: time added, or warnings set back, at the moment a test is handed in: the teacher is told that it is over, and nothing changes', async () => {
  for (const [what, act] of [[/SET extra_seconds/, (id) => s.live.addTime(teacher, id, 5)], [/SET tab_switches = 0/, (id) => s.live.resetWarnings(teacher, id)]]) {
    const x = await two(); await away(x.u, x.at); beforeStatement(what, () => s.live.handIn(x.u.id, x.at.attempt_id, [], [], { page: x.at.page }));
    assert.equal(await said(act(x.at.attempt_id)), 409); mock.restoreAll(); const a = await now(x.at); assert.deepEqual([a.status, a.extra_seconds, a.tab_switches], ['completed', 0, 1]);
  }
});

test('decided under the lock: the page hands in by its timer, but a teacher added time since: TEST_RUNNING with the new time. A page that knows of it, or sends no time, hands in', async () => {
  const x = await two(); const hand = (timeLimit) => s.live.handIn(x.u.id, x.at.attempt_id, [], x.at.questions.map((q) => q.question_id), { page: x.at.page, timeLimit }); await timeIsUp(x.at, 1); await s.live.addTime(teacher, x.at.attempt_id, 5); const T = x.at.time_limit_seconds; // 600, or 599 when the window opened a moment ago
  await assert.rejects(hand(T), (e) => e.code === 'TEST_RUNNING' && e.time_limit_seconds === T + 300); assert.equal((await now(x.at)).status, 'in_progress');
  between(() => s.live.addTime(teacher, x.at.attempt_id, 1)); await assert.rejects(hand(T + 300), (e) => e.time_limit_seconds === T + 360); mock.restoreAll(); // added in between
  assert.equal((await hand(T + 360)).result.overall_pct, 66.67); const y = await two(); await s.live.addTime(teacher, y.at.attempt_id, 5); assert.ok((await s.live.handIn(y.u.id, y.at.attempt_id, [], y.at.questions.map((q) => q.question_id), { page: y.at.page })).result);
  const z = await two(); await s.live.addTime(teacher, z.at.attempt_id, 1); await timeIsUp(z.at, 1); assert.ok((await s.live.handIn(z.u.id, z.at.attempt_id, [], [], { page: z.at.page, timeLimit: z.at.time_limit_seconds })).result, 'the added time is over too');
});

test('decided under the lock: the warnings are set back while the test is handed in for them: the test goes on, and the student may hand in as always', async () => {
  const x = await two(); await away(x.u, x.at); let told; between(async () => { told = await said(s.live.resetWarnings(teacher, x.at.attempt_id).then(() => {})); }); const r = await away(x.u, x.at); mock.restoreAll();
  assert.deepEqual([told, r.auto_submitted, (await now(x.at)).status, (await now(x.at)).tab_switches], ['done', false, 'in_progress', 0]); await report(x.u, x.at, x.last);
  assert.equal((await s.live.handIn(x.u.id, x.at.attempt_id, x.all, [], { page: x.at.page })).result.overall_pct, 100);
});

test('decided under the lock: a page leaves the window at the moment the test moves to another page or is handed in: no warning', async () => {
  const x = await two(); beforeStatement(/SET tab_switches/, () => s.classTests.joinClassTest(x.u, x.at.class_test.id, { page: name() })); assert.equal(await said(away(x.u, x.at)), 'TEST_MOVED'); mock.restoreAll(); assert.equal((await now(x.at)).tab_switches, 0);
  const y = await two(); beforeStatement(/SET tab_switches/, () => s.live.handIn(y.u.id, y.at.attempt_id, [], [], { page: y.at.page })); assert.deepEqual(await away(y.u, y.at), { counted: false }); assert.equal((await now(y.at)).tab_switches, 0);
});

// ---------- 1C-06: the same page is connected again while an older answer of it is still being saved ----------

/** The next answer waits just before its transaction until release(). */
const holdOne = () => { const real = s.pool.getConnection.bind(s.pool); let first = true; let release; const gate = new Promise((r) => { release = r; }); mock.method(s.pool, 'getConnection', async () => { if (first) { first = false; await gate; } return real(); }); return () => release(); };
for (const kind of ['evaluation', 'class test']) for (const [what, was, older, newer] of [['an answer', null, 'wrong', 'right'], ['emptied', 'wrong', 'right', null], ['back to the first', 'right', 'wrong', 'right'], ['emptied twice', null, 'wrong', null], ...(kind === 'evaluation' ? [['"I do not know"', null, 'wrong', 'unsure'], ['taken back', 'unsure', 'unsure', 'right']] : [])]) {
  test(`1C-06, ${kind}, ${what}: what the page sent last is saved, though an older message of it arrives at the database later`, async () => {
    for (const end of ['teacher', 'timer', 'retry']) {
      const x = kind === 'evaluation' ? await six() : await two(); const q = x.seventh ?? x.last; const [bad] = await answersFor(x.at.questions.filter((z) => z.question_id === q.question_id), () => false); let no = 0; const known = ['none', UNSURE, itemMark(q.response), itemMark(bad.response)];
      const item = (v) => ({ question_id: q.question_id, response: v === 'right' ? q.response : v === 'wrong' ? bad.response : null, ...(v === 'unsure' ? { self_report: UNSURE } : {}) }); const say = (v) => { no += 1; return s.live.reportAnswer(x.u, { attemptId: x.at.attempt_id, page: x.at.page, no, questionId: q.question_id, index: 0, response: item(v).response, ...(v === 'unsure' ? { selfReport: UNSURE } : {}), ...(kind === 'evaluation' ? { replaces: known } : {}) }); };
      if (was) await say(was);
      const release = holdOne(); const s1 = said(say(older)); await new Promise((r) => setTimeout(r, 40)); assert.equal(await said(say(newer)), 'done'); release(); await s1; mock.restoreAll(); mock.method(console, 'warn', () => {});
      const row = await one('SELECT response, self_report FROM test_live_answers WHERE attempt_id = ? AND question_id = ?', [x.at.attempt_id, q.question_id]); assert.deepEqual(row ? row.self_report ?? fromJson(row.response) : null, newer === 'unsure' ? UNSURE : item(newer).response, `${end}: saved`);
      if (end === 'teacher') await s.live.endTest(teacher, x.at.attempt_id); else if (end === 'timer') await s.live.handIn(x.u.id, x.at.attempt_id, [], x.at.questions.map((z) => z.question_id), { page: x.at.page });
      if (end !== 'retry') { assert.deepEqual((await handedIn(x.at))[q.question_id] ?? null, newer === 'unsure' ? UNSURE : item(newer).response, `${end}: handed in`); assert.equal((await now(x.at)).correct_count, (kind === 'evaluation' ? 6 : 2) + (newer === 'right' ? 1 : 0)); }
    }
  });
}

test('1C-06: SQL cannot be checked at the hand-in, so what the page showed is kept: an older message of it that comes later changes nothing; a newer one does', async () => {
  const x = await six({ sql: true }); const q = x.at.questions.find((z) => !isSql(z) && z.question_id === x.sixth.question_id); const [bad] = await answersFor([q], () => false); const say = (response, no) => s.live.reportAnswer(x.u, { attemptId: x.at.attempt_id, page: x.at.page, no, questionId: q.question_id, index: 0, response });
  const release = holdOne(); const s1 = said(say(bad.response, 1)); await new Promise((r) => setTimeout(r, 40)); fault({ crash: 'start' });
  const page = (await allRight(x.at.questions)).filter((a) => a.question_id === x.seventh.question_id || a.question_id === q.question_id); await assert.rejects(s.live.handIn(x.u.id, x.at.attempt_id, page, [], { page: x.at.page }), (e) => e.code === 'SQL_GRADING_UNAVAILABLE' && /saved/.test(e.message));
  release(); await s1; mock.restoreAll(); fault(); const saved = async () => fromJson((await one('SELECT response FROM test_live_answers WHERE attempt_id = ? AND question_id = ?', [x.at.attempt_id, q.question_id])).response);
  assert.deepEqual(await saved(), x.sixth.response); await say(bad.response, 2); assert.deepEqual(await saved(), bad.response);
});

test('saved while it ends: SQL cannot be checked at the timer\u2019s hand-in, and an answer is confirmed just before the answers are kept: it is not put back to the older one', async () => {
  const x = await six({ sql: true }); await report(x.u, x.at, x.seventh); const q = x.at.questions.find((z) => z.question_id === x.sixth.question_id); const [bad] = await answersFor([q], () => false); let told;
  fault({ crash: 'start' }); between(async () => { told = await said(report(x.u, x.at, bad)); });
  await assert.rejects(s.live.handIn(x.u.id, x.at.attempt_id, [], x.at.questions.map((z) => z.question_id), { page: x.at.page }), (e) => e.code === 'SQL_GRADING_UNAVAILABLE'); mock.restoreAll(); fault(); assert.equal(told, 'done');
  assert.deepEqual(fromJson((await one('SELECT response FROM test_live_answers WHERE attempt_id = ? AND question_id = ?', [x.at.attempt_id, q.question_id])).response), bad.response);
});

test('decided under the lock: setting back warnings that are already 0 is not "already finished"', async () => {
  const x = await two(); assert.equal(await said(s.live.resetWarnings(teacher, x.at.attempt_id).then(() => {})), 'done'); assert.equal((await now(x.at)).status, 'in_progress');
});

test('1C-07 as reviewed: 2 of 2 warnings, page A reports 5 s away, B takes over first: TEST_MOVED, still 2, nobody is told, not handed in; the other way round it counts', async () => {
  const told = []; const hooks = s.live.strikeHooks; const real = { ...hooks }; hooks.warned = async (x) => { told.push(['warned', x.count]); }; hooks.autoSubmitted = async (x) => { told.push(['handed in', x.count]); };
  try {
    for (const first of ['B', 'A']) {
      const x = await two(2); await away(x.u, x.at); await away(x.u, x.at); told.length = 0; assert.equal((await now(x.at)).tab_switches, 2); const B = () => s.classTests.joinClassTest(x.u, x.at.class_test.id, { page: name() }); const report5 = () => s.live.reportAway(x.u, { attemptId: x.at.attempt_id, page: x.at.page, ms: 5000 });
      if (first === 'B') { beforeStatement(/SET tab_switches/, B); assert.equal(await said(report5()), 'TEST_MOVED'); mock.restoreAll(); assert.deepEqual([(await now(x.at)).tab_switches, (await now(x.at)).status, told], [2, 'in_progress', []]); }
      else { assert.equal((await report5()).auto_submitted, true); await assert.rejects(B(), (e) => e.statusCode === 409); assert.deepEqual([(await now(x.at)).tab_switches, (await now(x.at)).ended_reason, told], [3, 'left_window', [['handed in', 3]]]); }
    }
  } finally { Object.assign(hooks, real); }
});

// ---------- everything at once ----------

test('60 tests, a stream of answers, and somebody ends it at a random moment: what is handed in is exactly what was confirmed', async () => {
  const ways = Object.values(ENDS); let late = 0; let inside = 0;
  const run = async (k) => {
    const u = await person(db); const at = await s.assessment.startEvaluation(u.id, { page: name() }); const x = { u, at }; const [right, wrong] = [await allRight(at.questions), await answersFor(at.questions, () => false)]; const sent = {}; let over = false;
    const stream = (async () => { for (let i = 0; i < 40 && !over; i += 1) { const j = (i * 7 + k) % right.length; const pick = [right[j], wrong[j], { question_id: right[j].question_id, response: null, replaces: ['none', itemMark(sent[right[j].question_id] ?? null, null)] }][(i + k) % 3]; if (isSql(at.questions[j]) && i % 4) continue;
      const r = await said(report(u, at, pick)); if (r === 'done') { sent[pick.question_id] = pick.response; inside += 1; } else { assert.equal(r, 409, String(r)); late += 1; over = true; } } })();
    await new Promise((r) => setTimeout(r, (k * 13) % 120)); await ways[k % 3](x); over = true; await stream;
    const want = Object.fromEntries(Object.entries(sent).filter(([, v]) => v !== null)); assert.deepEqual(await handedIn(at), want, `round ${k}`); assert.notEqual((await now(at)).status, 'in_progress');
  };
  for (let k = 0; k < 60; k += 6) await Promise.all([0, 1, 2, 3, 4, 5].map((i) => run(k + i)));
  assert.ok(inside > 60 && late > 0, `${inside} saved, ${late} too late`);
});

test('40 times: time is added while the server hands in a test whose time ran out: it goes on exactly when the teacher was told so', async () => {
  const seen = new Set();
  for (let k = 0; k < 40; k += 1) { const x = await two(); await timeIsUp(x.at); const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const [told] = await Promise.all([wait(k % 2 ? k / 4 : 0).then(() => said(s.live.addTime(teacher, x.at.attempt_id, 10).then(() => {}))), wait(k % 2 ? 0 : k / 8).then(() => s.live.submitExpired(x.at.attempt_id))]);
    assert.equal((await now(x.at)).status, told === 'done' ? 'in_progress' : 'completed', `round ${k}: ${told}`); seen.add(told); }
  assert.deepEqual([...seen].map(String).sort(), ['409', 'done'], 'both happened');
});

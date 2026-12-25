// 1C-08 and 1C-09: a page numbers everything it sends about its answers, also its hand-in, and for each question the highest
// number counts. When SQL cannot be checked, the hand-in is kept: an older message that arrives later must not change it, and
// it must not take the place of what the student changed and what was confirmed since. The same when the hand-in works.
// Services inside this process: every message is stopped at an exact place, no test waits for a fixed time.
import test, { after, before, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { fault, faultsHere } from '../lib/sql-faults.mjs';
import { openServices, person } from '../lib/in-process.mjs';
import { allRight, answersFor, fromJson, useDb } from '../lib/users.mjs';
import { UNSURE, itemMark } from '../../backend/src/tasks/logic/selfReport.js';

faultsHere();
let s; let db; let teacher; const one = async (q, a) => (await db.query(q, a))[0][0];
before(async () => { s = await openServices('order'); db = s.db; useDb(db); teacher = await person(db, { role: 'ADMIN' }); });
after(() => s?.drop());
const calm = () => { fault(); mock.restoreAll(); mock.method(console, 'warn', () => {}); };
beforeEach(calm);

let made = 0; const name = () => `orderpage${String(made += 1).padStart(8, '0')}`;
const said = (job) => job.then((x) => x ?? 'done', (e) => e.code ?? e.statusCode ?? e.message);
const isSql = (q) => q.presentation?.task === 'sql_query';
const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };
/** The next statement of the pool, or of a transaction, that matches stops until open(). reached: it is there. */
function hold(what, { inside = false } = {}) {
  const [there, go] = [gate(), gate()]; let first = true;
  const stop = (real) => async (q, a) => { if (first && what.test(q)) { first = false; there.open(); await go.p; } return real(q, a); };
  if (!inside) { for (const way of ['execute', 'query']) mock.method(s.pool, way, stop(s.pool[way].bind(s.pool))); } else {
    const real = s.pool.getConnection.bind(s.pool);
    mock.method(s.pool, 'getConnection', async () => { const c = await real(); const run = c.execute.bind(c); c.execute = stop(run); const free = c.release.bind(c); c.release = () => { delete c.execute; c.release = free; free(); }; return c; });
  }
  return { reached: there.p, open: go.open };
}
/** The next transaction stops before it starts. */
function holdStart() { const [there, go] = [gate(), gate()]; const real = s.pool.getConnection.bind(s.pool); let first = true; mock.method(s.pool, 'getConnection', async () => { if (first) { first = false; there.open(); await go.p; } return real(); }); return { reached: there.p, open: go.open }; }
/** Done just before the next transaction starts: after what was read before it, and before its lock. */
const between = (job) => { const real = s.pool.getConnection.bind(s.pool); let first = true; mock.method(s.pool, 'getConnection', async () => { if (first) { first = false; await job(); } return real(); }); };
/** Done while the SQL of a hand-in is about to run: the hand-in has arrived, and its answers are chosen. */
const duringSql = (job) => { const real = s.pool.execute.bind(s.pool); let first = true; mock.method(s.pool, 'execute', async (q, a) => { if (first && /^SELECT id, user_id, kind, status, served_question_ids/.test(q)) { first = false; await job(); } return real(q, a); }); };

/**
 * A running test in one page. q: the question it is about, sql: an SQL question that is only in the hand-in. The rest is
 * right and saved, so the end of the test shows what counted: evaluation 7 of 11 with q right, 6 without; class test 4 of 6.
 */
async function open(kind, max = 1) {
  const u = await person(db); let at;
  if (kind === 'evaluation') at = await s.assessment.startEvaluation(u.id, { page: name() });
  else { const ct = await s.classTests.createClassTest(teacher, { title: 'Order', subject_id: 410, topic_ids: [42, 43], task_count: 6, duration_minutes: 10, max_warnings: max, starts_at: new Date().toISOString(), branch: 'ISE', semester: 4 }); at = await s.classTests.joinClassTest(u, ct.id, { page: name() }); }
  const right = await allRight(at.questions); const wrong = await answersFor(at.questions, () => false); const others = at.questions.map((_, i) => i).filter((i) => !isSql(at.questions[i]));
  const q = others.at(-1); const sql = at.questions.findIndex(isSql); const base = others.slice(0, -1).slice(0, kind === 'evaluation' ? 5 : 2); const id = at.questions[q].question_id;
  const value = { right: right[q].response, wrong: wrong[q].response, none: null, unsure: null }; const marks = ['none', UNSURE, itemMark(value.right), itemMark(value.wrong)]; // what the page may know of it
  const x = { u, at, kind, id, value, no: 0, all: base.length + 1 };
  x.item = (v, i = q) => ({ question_id: at.questions[i].question_id, response: i === q ? value[v] : v === 'wrong' ? wrong[i].response : right[i].response, ...(v === 'unsure' ? { self_report: UNSURE } : {}) });
  x.next = () => (x.no += 1);
  x.say = (v, no = x.next(), i = q) => { const a = x.item(v, i); return s.live.reportAnswer(u, { attemptId: at.attempt_id, page: at.page, no, questionId: a.question_id, index: i, response: a.response, ...(a.self_report ? { selfReport: UNSURE } : {}), ...(kind === 'evaluation' ? { replaces: i === q ? marks : ['none'] } : {}) }); };
  x.screen = (v) => [...base.map((i) => x.item('right', i)), x.item('right', sql), ...(v === 'none' ? [] : [x.item(v)])];
  x.handIn = (v, no = x.next(), over = {}) => s.live.handIn(u.id, at.attempt_id, x.screen(v), [], { page: at.page, no, ...over });
  /** SQL cannot be checked: the hand-in is refused, and says whether it was kept. */
  x.failed = async (v, no) => { fault({ crash: 'start' }); broken += 1; try { await x.handIn(v, no); } catch (e) { assert.equal(e.code, 'SQL_GRADING_UNAVAILABLE', e.message); return /are saved/.test(e.message); } finally { broken -= 1; if (!broken) fault(); } throw new Error('it was handed in'); };
  x.saved = async () => { const r = await one('SELECT response, self_report FROM test_live_answers WHERE attempt_id = ? AND question_id = ?', [at.attempt_id, id]); return r ? r.self_report ?? fromJson(r.response) : null; };
  for (const i of base) await x.say('right', x.next(), i);
  return x;
}
const shown = (x, v) => (v === 'unsure' ? UNSURE : x.value[v]);
const timeIsUp = (at, seconds) => db.query('UPDATE assessment_attempts SET started_at = TIMESTAMPADD(SECOND, -time_limit_seconds - extra_seconds - ?, NOW()) WHERE id = ?', [seconds, at.attempt_id]);
const ENDS = {
  'the student tries again': (x, v) => x.handIn(v),
  'the timer of the page': (x) => s.live.handIn(x.u.id, x.at.attempt_id, [], x.at.questions.map((q) => q.question_id), { page: x.at.page, no: x.next() }),
  'a paused page when the time is up': async (x) => { await timeIsUp(x.at, 1); return s.live.handIn(x.u.id, x.at.attempt_id, [], [], { page: 'pausedpage1', savedOnly: true }); },
  'a teacher': (x) => s.live.endTest(teacher, x.at.attempt_id),
  'the clock of the server': async (x) => { await timeIsUp(x.at, 40); return s.live.submitExpired(x.at.attempt_id); },
  'the last warning': async (x) => { for (let i = 0; i < 2; i += 1) await s.live.reportAway(x.u, { attemptId: x.at.attempt_id, page: x.at.page, ms: 60000 }); },
};
const endsOf = (kind) => Object.keys(ENDS).filter((e) => kind === 'class test' || !/clock|warning/.test(e)); // an evaluation has neither
let broken = 0; // hand-ins that run while SQL cannot be checked
let turn = 0; const nextEnd = (kind) => { const all = endsOf(kind); return all[(turn += 1) % all.length]; };

/** What is saved, and after the end: what was handed in, the marks, whether an evaluation counts, and nothing twice. */
async function check(x, v, end = nextEnd(x.kind)) {
  const want = shown(x, v); assert.deepEqual(await x.saved(), want, 'saved');
  const again = x.kind === 'evaluation' ? await s.assessment.startEvaluation(x.u.id, {}) : null; // refreshed: the page is given the same answer (it sends no name, so it does not take over)
  if (again) { const a = again.saved_answers.find((y) => y.question_id === x.id); assert.deepEqual(a ? a.self_report ?? a.response : null, want, 'opened again'); }
  const sqlSaved = Boolean(await one('SELECT 1 AS y FROM test_live_answers l JOIN assessment_questions q ON q.id = l.question_id WHERE l.attempt_id = ? AND l.response IS NOT NULL AND JSON_UNQUOTE(JSON_EXTRACT(q.presentation, \'$.task\')) = \'sql_query\'', [x.at.attempt_id]));
  await ENDS[end](x, v); const a = await one('SELECT status, correct_count, score_pct, total_questions FROM assessment_attempts WHERE id = ?', [x.at.attempt_id]);
  const row = await one('SELECT response, self_report FROM assessment_answers WHERE attempt_id = ? AND question_id = ?', [x.at.attempt_id, x.id]); assert.deepEqual(row ? row.self_report ?? fromJson(row.response) : null, want, `handed in by ${end}`);
  const others = x.all - 1 + (sqlSaved || /again/.test(end) ? 1 : 0); const correct = others + (v === 'right' ? 1 : 0); const answered = others + (/right|wrong/.test(v) ? 1 : 0);
  assert.deepEqual([a.correct_count, Number(a.score_pct)], [correct, Math.round((10000 * correct) / a.total_questions) / 100], end);
  assert.equal(a.status, x.kind === 'evaluation' && answered < 7 ? 'abandoned' : 'completed', end);
  await assert.rejects(x.handIn('wrong'), (e) => e.statusCode === 409); // nothing twice: no second set of answers, knowledge or XP
  const [rows] = await db.query('SELECT question_id, COUNT(*) AS n FROM assessment_answers WHERE attempt_id = ? GROUP BY question_id HAVING n > 1', [x.at.attempt_id]); assert.equal(rows.length, 0);
  const known = await one('SELECT COUNT(*) AS n FROM topic_mastery WHERE user_id = ?', [x.u.id]); if (a.status !== 'completed' || x.kind === 'class test') assert.equal(Number(known.n), 0, 'no knowledge from a test that does not count for it'); else assert.ok(Number(known.n) > 0);
}
const KINDS = ['evaluation', 'class test'];

// ---------- the two findings, as reviewed, with every way to end the test ----------

for (const kind of KINDS) for (const end of endsOf(kind)) {
  test(`1C-08, ${kind}, then ${end}: an older answer that waited for its first look at the test does not replace what the hand-in kept`, async () => {
    const x = await open(kind, 1); const h = hold(/FROM assessment_attempts/); const older = said(x.say('wrong')); await h.reached;
    assert.equal(await x.failed('right'), true, 'the student is told that the answers are saved'); assert.deepEqual(await x.saved(), x.value.right);
    h.open(); const told = await older; calm(); await check(x, 'right', end); assert.deepEqual(told, { superseded: true }, 'the page is not told that this one is saved');
  });
  test(`1C-09, ${kind}, then ${end}: the hand-in that is kept does not replace an answer changed and confirmed while its SQL ran`, async () => {
    const x = await open(kind, 1); await x.say('wrong'); let told; duringSql(async () => { told = await said(x.say('right')); assert.deepEqual(await x.saved(), x.value.right); });
    const n = x.next(); assert.equal(await x.failed('wrong', n), true); calm(); assert.equal(told, 'done'); await check(x, 'right', end);
  });
}

// ---------- A: what was sent before the hand-in ----------

const PLACES = { // where the older message is when the hand-in is kept
  'before its first look at the test': (kind) => hold(/FROM assessment_attempts/),
  'after it, before it has a place in the order': (kind) => (kind === 'evaluation' ? hold(/FROM assessment_questions/) : hold(/FROM assessment_attempts/)),
  'before its transaction': () => holdStart(),
  'on its way: it reaches the server only later (also over a connection that was lost)': () => null,
};
for (const kind of KINDS) for (const [where, stop] of Object.entries(PLACES)) for (const [what, v] of [['an answer', 'wrong'], ['emptied', 'none'], ...(kind === 'evaluation' ? [['"I do not know this yet"', 'unsure']] : [])]) {
  test(`older, ${kind}, ${what}, ${where}: what the hand-in kept stays`, async () => {
    for (const known of [true, false]) { // with and without an earlier message for this question
      const x = await open(kind); if (known) await x.say('right'); const n = x.next(); const h = stop(kind); const older = h ? said(x.say(v, n)) : null; await h?.reached;
      assert.equal(await x.failed('right'), true); h?.open(); const told = await (older ?? said(x.say(v, n))); calm(); await check(x, 'right'); assert.deepEqual(told, { superseded: true });
    }
  });
}
test('older: emptied on the page and handed in like that: the answer from before does not come back', async () => {
  for (const kind of KINDS) for (const known of [true, false]) {
    const x = await open(kind); if (known) await x.say('right'); const n = x.next(); assert.equal(await x.failed('none'), true); assert.equal(await x.saved(), null);
    assert.deepEqual(await said(x.say('right', n)), { superseded: true }); await check(x, 'none');
  }
});

// ---------- B: what was sent after the hand-in ----------

for (const kind of KINDS) for (const [what, first, onScreen, then] of [['an answer', 'wrong', 'wrong', 'right'], ['a worse one', 'right', 'right', 'wrong'], ['emptied', 'right', 'right', 'none'], ['back to the one before', 'right', 'wrong', 'right'], ...(kind === 'evaluation' ? [['"I do not know this yet"', 'right', 'right', 'unsure'], ['taken back', 'unsure', 'unsure', 'right']] : [])]) {
  test(`newer, ${kind}, ${what}: what the student changed after the hand-in counts, whenever it is saved, and also when the hand-in works`, async () => {
    for (const when of ['during the SQL', 'just before it is kept', 'while it is kept', 'after it', 'the hand-in works']) {
      const x = await open(kind); await x.say(first); const n = x.next(); let told; const change = async () => { told = await said(x.say(then)); };
      if (when === 'the hand-in works') {
        duringSql(change); await x.handIn(onScreen, n); calm(); const row = await one('SELECT response, self_report FROM assessment_answers WHERE attempt_id = ? AND question_id = ?', [x.at.attempt_id, x.id]);
        assert.equal(told, 'done'); assert.deepEqual(row.self_report ?? fromJson(row.response), shown(x, then), when); continue;
      }
      if (when === 'during the SQL') duringSql(change); else if (when === 'just before it is kept') between(change);
      if (when === 'while it is kept') {
        const h = hold(/INSERT INTO test_live_answers/, { inside: true }); const kept = x.failed(onScreen, n); await h.reached; const later = change(); h.open(); assert.equal(await kept, true); await later;
      } else assert.equal(await x.failed(onScreen, n), true);
      if (when === 'after it') await change();
      calm(); assert.equal(told, 'done', when); await check(x, then);
    }
  });
}
test('newer: two questions changed while the SQL ran, one of them twice, and the page connects again and sends everything once more', async () => {
  for (const kind of KINDS) {
    const x = await open(kind); await x.say('right'); const n = x.next(); const other = x.at.questions.findIndex((q) => q.question_id === x.screen('none')[0].question_id);
    duringSql(async () => { await x.say('wrong'); await x.say('wrong', x.next(), other); await x.say('right'); await x.say('right'); await x.say('wrong', x.next(), other); });
    assert.equal(await x.failed('wrong', n), true); calm(); assert.deepEqual(await x.saved(), x.value.right);
    assert.deepEqual(fromJson((await one('SELECT response FROM test_live_answers WHERE attempt_id = ? AND question_id = ?', [x.at.attempt_id, x.at.questions[other].question_id])).response), x.item('wrong', other).response);
  }
});

// ---------- C: when keeping it goes wrong ----------

/** The next transaction fails: in the statement that matches, or at its commit. */
const breaks = (what, error, times = 1) => { const real = s.pool.getConnection.bind(s.pool); let left = times; mock.method(s.pool, 'getConnection', async () => { const c = await real(); if (!left) return c; left -= 1;
  const [run, commit, free] = [c.execute.bind(c), c.commit.bind(c), c.release.bind(c)]; c.release = () => { Object.assign(c, { execute: run, commit, release: free }); free(); };
  if (what === 'commit') c.commit = async () => { throw error(); }; else c.execute = async (q, a) => { if (what.test(q)) { await run(q, a); throw error(); } return run(q, a); }; return c; }); };
const deadlock = () => Object.assign(new Error('Deadlock found'), { code: 'ER_LOCK_DEADLOCK', errno: 1213 }); const lost = () => Object.assign(new Error('The connection was lost'), { code: 'ER_SOMETHING_ELSE' });

test('kept after a deadlock and a second try: an older message still changes nothing, and what was changed since stays', async () => {
  for (const kind of KINDS) {
    const x = await open(kind); await x.say('wrong'); const old = x.next(); breaks(/INSERT INTO test_live_answers/, deadlock); assert.equal(await x.failed('right'), true); calm();
    assert.deepEqual(await said(x.say('wrong', old)), { superseded: true }); await check(x, 'right');
  }
});
test('not kept, because the database failed: the student is not told that it is saved, and an answer from before is saved as always', async () => {
  for (const kind of KINDS) for (const what of [/INSERT INTO test_live_answers/, 'commit']) {
    const x = await open(kind); const old = x.next(); breaks(what, lost); assert.equal(await x.failed('right'), false); calm(); assert.equal(await x.saved(), null, 'rolled back');
    assert.equal(await said(x.say('wrong', old)), 'done'); assert.deepEqual(await x.saved(), x.value.wrong); assert.equal(await x.failed('right'), true); await check(x, 'right');
  }
});
test('a newer answer whose transaction failed was never confirmed: the hand-in is kept, and the answer counts when it is sent again', async () => {
  for (const kind of KINDS) {
    const x = await open(kind); await x.say('wrong'); const n = x.next(); const later = x.next(); breaks('commit', lost); assert.equal(await said(x.say('right', later)), 'ER_SOMETHING_ELSE'); mock.restoreAll(); calm();
    assert.equal(await x.failed('wrong', n), true); assert.deepEqual(await x.saved(), x.value.wrong); assert.equal(await said(x.say('right', later)), 'done'); await check(x, 'right');
  }
});
test('SQL cannot be checked three times, with a change after each: every time the newest answer is what stays', async () => {
  for (const kind of KINDS) {
    const x = await open(kind); const olds = [];
    for (const v of ['wrong', 'right', 'wrong']) { olds.push(x.next()); assert.equal(await x.failed(v), true); assert.deepEqual(await x.saved(), x.value[v]); for (const n of olds) assert.deepEqual(await said(x.say('none', n)), { superseded: true }); }
    await x.say('right'); for (const n of olds) await x.say('wrong', n); await check(x, 'right');
  }
});
test('the same hand-in twice at once, and one whose answer was lost: handed in once, with the newest answers', async () => {
  for (const kind of KINDS) {
    const x = await open(kind); await x.say('wrong'); const n = x.next(); duringSql(() => x.say('right')); const both = await Promise.all([said(x.handIn('wrong', n)), said(x.handIn('wrong', n))]); calm();
    assert.deepEqual(both.map((r) => (r === 409 ? 409 : 'in')).sort(), [409, 'in']); const xp = async () => JSON.stringify([await one('SELECT xp FROM user_stats WHERE user_id = ?', [x.u.id]).catch(() => null), (await db.query('SELECT * FROM topic_mastery WHERE user_id = ? ORDER BY topic_id', [x.u.id]))[0]]);
    const had = await xp(); assert.equal(await said(x.handIn('right')), 409); assert.equal(await xp(), had); const row = await one('SELECT response FROM assessment_answers WHERE attempt_id = ? AND question_id = ?', [x.at.attempt_id, x.id]); assert.deepEqual(fromJson(row.response), x.value.right);
  }
});
test('an older hand-in that reaches the server after a newer one was kept: what the newer one had counts, whether SQL works by then or not', async () => {
  for (const kind of KINDS) for (const v of ['right', 'none']) for (const works of [true, false]) {
    const x = await open(kind); const n = x.next(); assert.equal(await x.failed(v), true); assert.deepEqual(await x.saved(), shown(x, v));
    if (works) { await x.handIn('wrong', n); const row = await one('SELECT response FROM assessment_answers WHERE attempt_id = ? AND question_id = ?', [x.at.attempt_id, x.id]); assert.deepEqual(row ? fromJson(row.response) : null, shown(x, v), `${kind}, ${v}: handed in`); } else { assert.equal(await x.failed('wrong', n), true); await check(x, v); }
  }
});
test('an answer that could not be saved is not in the way of the one before it, when that arrives later', async () => {
  for (const kind of KINDS) { const x = await open(kind); const n = x.next(); breaks('commit', lost); assert.equal(await said(x.say('wrong')), 'ER_SOMETHING_ELSE'); calm(); assert.equal(await said(x.say('right', n)), 'done'); await check(x, 'right'); }
});
test('an answer sent after the hand-in that could not be saved does not count as confirmed: the hand-in has the newest one', async () => {
  for (const kind of KINDS) for (const works of [true, false]) {
    const x = await open(kind); await x.say('wrong'); const n = x.next(); let told; duringSql(async () => { breaks('commit', lost); told = await said(x.say('none')); mock.restoreAll(); });
    if (works) { await x.handIn('right', n); const row = await one('SELECT response FROM assessment_answers WHERE attempt_id = ? AND question_id = ?', [x.at.attempt_id, x.id]); assert.deepEqual(fromJson(row.response), x.value.right, kind); } else { assert.equal(await x.failed('right', n), true); await check(x, 'right'); }
    assert.equal(told, 'ER_SOMETHING_ELSE');
  }
});
/** Every transaction from now on stops before it starts, in the order they come: at(i) it is there, go(i) it goes on. */
function queue() {
  const real = s.pool.getConnection.bind(s.pool); const all = []; const place = (i) => (all[i] ??= { there: gate(), go: gate() }); let n = 0;
  mock.method(s.pool, 'getConnection', async () => { const p = place(n); n += 1; p.there.open(); await p.go.p; if (p.fails) throw p.fails; return real(); });
  return { at: (i) => place(i).there.p, go: (i) => place(i).go.open(), fail: (i) => { place(i).fails = lost(); place(i).go.open(); } };
}
test('several messages wait for the database and some of them fail: one that failed is never in the way, one that was saved stays', async () => {
  for (const kind of KINDS) {
    // They arrive as 1, 3, 2. The third fails, the second is saved, and only then the first gets its turn.
    const x = await open(kind); const [n1, n2, n3] = [x.next(), x.next(), x.next()]; let all = queue();
    const first = said(x.say('wrong', n1)); await all.at(0); const third = said(x.say('none', n3)); await all.at(1); const second = said(x.say('right', n2)); await all.at(2);
    all.fail(1); assert.equal(await third, 'ER_SOMETHING_ELSE'); all.go(2); assert.equal(await second, 'done'); all.go(0); const told = await first; calm(); await check(x, 'right'); assert.deepEqual(told, { superseded: true });
    // They arrive as 1, 2, 3. The second and the third fail: the first is the newest one there is.
    const y = await open(kind); all = queue(); const [a, b, c] = [said(y.say('right')), await all.at(0), said(y.say('wrong')), await all.at(1), said(y.say('none')), await all.at(2)].filter(Boolean); // each arrives before the next is sent
    all.fail(1); await b; all.fail(2); await c; all.go(0); assert.equal(await a, 'done'); calm(); await check(y, 'right');
  }
});
test('1C-11: an answer gets its turn while a newer one waits, and then the newer one fails: the answer is saved', async () => {
  for (const kind of KINDS) for (const v of ['right', 'none']) {
    const x = await open(kind); await x.say('wrong'); const all = queue(); const second = said(x.say(v)); await all.at(0); const third = said(x.say(v)); await all.at(1);
    all.go(0); const told = await second; all.fail(1); assert.equal(await third, 'ER_SOMETHING_ELSE'); calm(); await check(x, v); assert.equal(told, 'done');
  }
});
test('an answer sent after the hand-in whose transaction the database undid, and that waits to run again: it is not saved, so the hand-in has the newest one', async () => {
  for (const kind of KINDS) for (const works of [true, false]) {
    const x = await open(kind); await x.say('wrong'); const n = x.next(); let later; let wait;
    // Its commit fails (TiDB: the schema changed, a write conflict), and the second try stops before it starts.
    duringSql(async () => { breaks('commit', deadlock); const broke = s.pool.getConnection; let tries = 0; const [there, go] = [gate(), gate()]; wait = go;
      mock.method(s.pool, 'getConnection', async () => { tries += 1; if (tries === 2) { there.open(); await go.p; } return broke.call(s.pool); }); later = said(x.say('none')); await there.p; });
    if (works) { await x.handIn('right', n); const row = await one('SELECT response FROM assessment_answers WHERE attempt_id = ? AND question_id = ?', [x.at.attempt_id, x.id]); assert.deepEqual(row && fromJson(row.response), x.value.right, kind); wait.open(); assert.equal(await later, 409); calm(); } else {
      assert.equal(await x.failed('right', n), true); assert.deepEqual(await x.saved(), x.value.right, kind); wait.open(); assert.equal(await later, 'done'); calm(); await check(x, 'none');
    }
  }
});
test('while it is kept a teacher ends the test, or another page takes over: nothing of the hand-in is written, and the student is not told that it is saved', async () => {
  for (const kind of KINDS) {
    const x = await open(kind); await x.say('wrong'); between(() => s.live.endTest(teacher, x.at.attempt_id)); assert.equal(await x.failed('right'), false); calm(); const row = await one('SELECT response FROM assessment_answers WHERE attempt_id = ? AND question_id = ?', [x.at.attempt_id, x.id]); assert.deepEqual(fromJson(row.response), x.value.wrong);
    const y = await open(kind); await y.say('wrong'); const other = name(); const old = y.next(); between(() => (kind === 'evaluation' ? s.assessment.startEvaluation(y.u.id, { page: other }) : s.classTests.joinClassTest(y.u, y.at.class_test.id, { page: other })));
    fault({ crash: 'start' }); assert.equal(await said(y.handIn('right')), 'TEST_MOVED'); calm(); assert.deepEqual(await y.saved(), y.value.wrong); assert.equal(await said(y.say('right', old)), 'TEST_MOVED');
    y.at.page = other; y.no = 0; assert.equal(await said(y.say('right')), 'done', 'the new page counts from the start, and nothing of the old one is in its way'); await check(y, 'right');
  }
});
test('a page that numbers nothing (from before this version) is served as before; a hand-in without a number comes after all that arrived until then, not after what comes later', async () => {
  for (const kind of KINDS) {
    const x = await open(kind); await x.say('wrong', null); assert.equal(await x.failed('right', null), true); assert.deepEqual(await x.saved(), x.value.right); assert.equal(await said(x.say('wrong', null)), 'done'); assert.deepEqual(await x.saved(), x.value.wrong);
    const y = await open(kind); await y.say('right'); duringSql(() => y.say('wrong')); assert.equal(await y.failed('right', null), true); calm(); await check(y, 'wrong');
  }
});

// ---------- D: transactions that run again, the same number twice, numbers that are none ----------

const rowsFor = async (x, i) => (await db.query('SELECT response, self_report, answer_no FROM test_live_answers WHERE attempt_id = ? AND question_id = ?', [x.at.attempt_id, x.at.questions[i].question_id]))[0];
const otherOf = (x) => x.at.questions.findIndex((q) => q.question_id === x.screen('none')[0].question_id);
test('the database undoes the older, the newer, or both of two answers once, and they run again: the newer one is what stays', async () => {
  for (const kind of KINDS) for (const times of [1, 2]) for (const newerFirst of [true, false]) {
    const x = await open(kind); const [n1, n2] = [x.next(), x.next()]; const jobs = [() => x.say('wrong', n1), () => x.say('right', n2)]; if (newerFirst) jobs.reverse(); breaks('commit', deadlock, times);
    const told = await Promise.all(jobs.map((j) => said(j()))); calm(); if (newerFirst) told.reverse(); assert.equal(told[1], 'done'); assert.ok(told[0] === 'done' || told[0].superseded); await check(x, 'right');
  }
});
test('answers to different questions at the same moment, both undone once by the database: both are saved', async () => {
  for (const kind of KINDS) { const x = await open(kind); const o = otherOf(x); breaks('commit', deadlock, 2); assert.deepEqual(await Promise.all([said(x.say('right')), said(x.say('wrong', x.next(), o))]), ['done', 'done']); calm(); assert.deepEqual(await x.saved(), x.value.right); assert.deepEqual(fromJson((await rowsFor(x, o))[0].response), x.item('wrong', o).response); }
});
test('the same message on two connections at once is saved once, and both are confirmed; with the same number and another answer only one of them is', async () => {
  for (const kind of KINDS) {
    const x = await open(kind); const n = x.next(); assert.deepEqual(await Promise.all([said(x.say('right', n)), said(x.say('right', n))]), ['done', 'done']); assert.equal((await rowsFor(x, x.at.questions.findIndex((q) => q.question_id === x.id))).length, 1); await check(x, 'right');
    const y = await open(kind); const m = y.next(); const told = await Promise.all(['right', 'wrong'].map((v) => said(y.say(v, m)))); assert.equal(told.filter((t) => t === 'done').length, 1); assert.equal(told.filter((t) => t.superseded).length, 1); await check(y, told[0] === 'done' ? 'right' : 'wrong');
  }
});
test('a number that is none is refused, for an answer and for a hand-in, and is never in the way of a valid one', async () => {
  for (const kind of KINDS) {
    const x = await open(kind); await x.say('wrong'); const n = x.next(); const state = async () => JSON.stringify([await one('SELECT status, hand_in_no, active_page FROM assessment_attempts WHERE id = ?', [x.at.attempt_id]), (await db.query('SELECT * FROM test_live_answers WHERE attempt_id = ? ORDER BY question_id', [x.at.attempt_id]))[0]]); const was = await state();
    for (const no of [0, -1, 1.5, NaN, Infinity, -Infinity, 2 ** 53, 1e9 + 1, '9', '', {}, [9], true]) { assert.equal(await said(x.say('none', no)), 400, String(no)); assert.equal(await said(x.handIn('none', no)), 400, String(no)); }
    assert.equal(await state(), was); assert.equal(await said(x.say('right', n)), 'done'); await check(x, 'right');
  }
});
test('a message without a number never changes a test whose page numbers them: not a numbered answer, and not a question that a kept hand-in had empty', async () => {
  for (const kind of KINDS) {
    const x = await open(kind); await x.say('right'); assert.deepEqual(await said(x.say('wrong', null)), { superseded: true }); await check(x, 'right');
    const y = await open(kind); assert.equal(await y.failed('none'), true); assert.deepEqual(await said(y.say('wrong', null)), { superseded: true }); await check(y, 'none');
  }
});
test('a test that runs while the columns are added has no numbers yet: a numbered answer is saved, and from then on the order counts', async () => {
  for (const kind of KINDS) {
    const x = await open(kind); await x.say('wrong'); const n = x.next(); await db.query('UPDATE test_live_answers SET answer_no = NULL WHERE attempt_id = ?', [x.at.attempt_id]); await db.query('UPDATE assessment_attempts SET hand_in_no = NULL WHERE id = ?', [x.at.attempt_id]);
    assert.equal(await said(x.say('right')), 'done'); assert.deepEqual(await said(x.say('wrong', n)), { superseded: true }); await check(x, 'right');
  }
});
const takeOver = async (x) => { const page = name(); await (x.kind === 'evaluation' ? s.assessment.startEvaluation(x.u.id, { page }) : s.classTests.joinClassTest(x.u, x.at.class_test.id, { page })); x.at.page = page; x.no = 0; };
test('the database undoes a takeover for good: the page that was in use goes on, and its order still counts', async () => {
  for (const kind of KINDS) { const x = await open(kind); const n = x.next(); await x.say('right'); const { page } = x.at; breaks('commit', lost); assert.equal(await said(takeOver(x)), 'ER_SOMETHING_ELSE'); calm(); assert.equal(x.at.page, page); assert.deepEqual(await said(x.say('wrong', n)), { superseded: true }); assert.equal(await said(x.say('right')), 'done'); await check(x, 'right'); }
});

// ---------- everything at once ----------

const SEEDS = Number(process.env.ORDER_RUNS ?? 40); const FROM = Number(process.env.ORDER_SEED ?? 1);
test(`${SEEDS} random pages: answers, hand-ins that cannot be checked, messages that wait, are lost or arrive in another order: the highest number counts, at every moment`, async () => {
  for (let seed = FROM; seed < FROM + SEEDS; seed += 1) {
    let r = seed * 2654435761 % 4294967296; const dice = (n) => { r = (r * 1664525 + 1013904223) % 4294967296; return Math.floor((r / 4294967296) * n); };
    const kind = KINDS[seed % 2]; const values = kind === 'evaluation' ? ['right', 'wrong', 'none', 'unsure'] : ['right', 'wrong', 'none']; const x = await open(kind); let v = 'none'; const waiting = []; const story = []; let top = { no: 0, v: 'none' }; let kept = 0; const running = [];
    const arrives = (m) => { story.push(`${m.no}:${m.v}${m.hand ? ' (hand-in)' : ''}`); const late = m.hand && m.no < kept; if (m.no > top.no) top = m; if (m.hand) kept = Math.max(kept, m.no); assert.ok(!late || top.no > m.no); return m.hand ? x.failed(m.v, m.no).then((ok) => assert.equal(ok, true)) : said(x.say(m.v, m.no)).then((t) => assert.ok(t === 'done' || t.superseded, String(t))); };
    const settled = async () => { await Promise.all(running.splice(0)); assert.deepEqual(await x.saved(), shown(x, top.v), `seed ${seed}, ${kind}: ${story.join(', ')}`); };
    for (let i = 0; i < 9; i += 1) {
      const hand = dice(4) === 0; if (!hand) v = values[dice(values.length)]; const m = { no: x.next(), v, hand };
      if (dice(3) === 0) waiting.push(m); else if (hand) { if (dice(2) && waiting.length) { const late = waiting.splice(dice(waiting.length), 1)[0]; running.push(Promise.resolve().then(() => arrives(late))); } await arrives(m); } else if (dice(2)) await arrives(m); else running.push(arrives(m));
      if (waiting.length && dice(3) === 0) await arrives(waiting.splice(dice(waiting.length), 1)[0]);
      if (dice(2)) await settled();
    }
    for (const m of waiting) if (dice(3)) running.push(arrives(m)); // the rest is lost
    await settled();
  }
});

/**
 * The same with everything around it: two questions, hand-ins that are kept or not, answers whose transaction fails for good
 * or runs again, a message that comes twice or with a number that was used, other pages that take over, and servers that are
 * replaced (a fresh copy of the service with nothing in memory; the old one still finishes what it was doing, as in a deploy).
 * What must be there is counted here, from what was confirmed: for each question the highest number of the page in use.
 */
const servers = async (i) => { const live = await import(`../../backend/src/services/liveTestService.js?server=${i}`); live.attachIo({ sockets: { adapter: { rooms: new Map() } }, to: () => ({ emit: () => {} }) }); return live; };
test(`${SEEDS} random tests with three pages and servers that are replaced: for each question the highest number that was confirmed counts, at every moment and at the end`, async () => {
  const first = s.live; const seen = {};
  try {
    for (let seed = FROM; seed < FROM + SEEDS; seed += 1) {
      let r = (seed * 2654435761 + 7) % 4294967296; const dice = (n) => { r = (r * 1664525 + 1013904223) % 4294967296; return Math.floor((r / 4294967296) * n); };
      const kind = KINDS[seed % 2]; const x = await open(kind); const o = otherOf(x); const story = []; let running = []; const waiting = []; const past = []; let pages = 1; const base = x.screen.bind(x);
      const screen = { q: 'none', o: 'right' }; const must = { q: { no: 0, v: 'none' }, o: { no: 0, v: 'right' } }; const values = { q: ['right', 'wrong', 'none', ...(kind === 'evaluation' ? ['unsure'] : [])], o: ['right', 'wrong'] };
      x.handIn = (v, no = x.next(), over = {}) => { const m = x.sends ?? { o: 'right', page: x.at.page }; return s.live.handIn(x.u.id, x.at.attempt_id, [x.item(m.o, o), ...base(v).slice(1)], [], { page: m.page, no, ...over }); };
      const count = (m, what) => { if (m.no > must[what].no) must[what] = { no: m.no, v: m[what] }; };
      const say = (m) => { const { page } = x.at; x.at.page = m.page; try { return said(x.say(m[m.about], m.no, ...(m.about === 'o' ? [o] : []))); } finally { x.at.page = page; } };
      /** Delivers m now. Counted as confirmed here, before the answer is there: what is checked waits for all of them. */
      const send = async (m, how = '') => {
        const mine = m.page === x.at.page; story.push(`page ${m.pageNo}, ${m.about ? `question ${m.about}, number ${m.no}: ${m[m.about]}` : `hand-in, number ${m.no}: ${m.q}, ${m.o}`}${how}`); past.push(m); seen[`${m.about ? 'answer' : 'hand-in'}${how || (mine ? '' : ' of a paused page')}`] = true;
        const good = mine && how !== ', fails'; if (good) for (const what of m.about ? [m.about] : ['q', 'o']) count(m, what);
        if (m.about) { const told = await say(m); assert.ok(!mine ? told === 'TEST_MOVED' : good ? told === 'done' || told.superseded : told === 'ER_SOMETHING_ELSE' || told.superseded, `${JSON.stringify(told)} seed ${seed}: ${story.join('; ')}`); return; }
        x.sends = m; const job = mine ? x.failed(m.q, m.no) : said(x.handIn(m.q, m.no)); x.sends = null; const told = await job; assert.equal(told, mine ? good : 'TEST_MOVED', `seed ${seed}: ${story.join('; ')}`);
      };
      const settled = async () => {
        await Promise.all(running); running = []; const [row] = await rowsFor(x, o);
        assert.deepEqual({ q: await x.saved(), o: row && fromJson(row.response) }, { q: shown(x, must.q.v), o: x.item(must.o.v, o).response }, `seed ${seed}, ${kind}, page ${pages}, expected ${JSON.stringify(must)}: ${story.join('; ')}`);
      };
      for (let i = 0; i < 14; i += 1) {
        const what = dice(12);
        if (what === 0 && pages < 3) { await settled(); await takeOver(x); pages += 1; must.q.no = 0; must.o.no = 0; story.push(`page ${pages} takes over`); seen.takeover = true; continue; }
        if (what === 1) { s.live = await servers(`${seed}-${i}`); story.push('another server'); seen.server = true; continue; }
        if (what === 2 && past.length) { const old = past[dice(past.length)]; const m = old.about === 'q' && dice(2) ? { ...old, q: values.q[dice(values.q.length)] } : old; await settled(); await send(m, ', again'); continue; }
        const about = [null, 'q', 'q', 'o'][dice(4)]; for (const k of about ? [about] : []) screen[k] = values[k][dice(values[k].length)]; const m = { about, no: x.next(), page: x.at.page, pageNo: pages, ...screen };
        const how = dice(8);
        if (how < 2) waiting.push(m);
        else if (how === 2) { await settled(); breaks('commit', lost); await send(m, ', fails'); calm(); } else if (how === 3) { await settled(); breaks('commit', deadlock); await send(m, ', runs again'); calm(); } else if (how < 6 && about) running.push(send(m)); else await send(m);
        if (waiting.length && dice(3) === 0) await send(waiting.splice(dice(waiting.length), 1)[0]);
        if (dice(3) === 0) await settled();
      }
      for (const m of waiting) if (dice(3)) await send(m); // the rest is lost
      await settled(); assert.equal(await said(x.say('right', x.next(), o)), 'done'); await check(x, must.q.v);
    }
  } finally { s.live = first; }
  if (SEEDS >= 40) assert.deepEqual(['answer', 'answer of a paused page', 'answer, again', 'answer, fails', 'answer, runs again', 'hand-in', 'hand-in of a paused page', 'hand-in, fails', 'hand-in, runs again', 'server', 'takeover'].filter((k) => !seen[k]), [], 'every one of these happened');
});

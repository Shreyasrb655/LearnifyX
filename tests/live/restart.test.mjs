// 1C-10: the order of a page's answers and hand-ins survives a restart of the server. The server here is a process of its
// own that is killed and started again on the same database. What was held back is held on the student's side: a message, or
// a hand-in, that is delivered only after the restart, before the page has sent anything again.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, ok } from '../lib/client.mjs';
import { admin, allRight, answersFor, closeDb, db, fromJson, student } from '../lib/users.mjs';
import { ask, classTest, closeSockets, connect } from '../lib/live.mjs';
import { dbTarget } from '../lib/env.mjs';
import { freePort, services, startApi, stop } from '../lib/services.mjs';
import { fault, faultEnv, workersStarted } from '../lib/sql-faults.mjs';
import { itemMark } from '../../backend/src/tasks/logic/selfReport.js';

let server; let port; let teacher;
const start = async () => { const s = services(); server = await startApi({ db: dbTarget(), port, mlUrl: s.ml, webUrl: s.web, smtpPort: s.smtpPort, name: 'api-restart', env: faultEnv() }); };
/** Killed, not stopped: nothing it was doing is finished. Then a new process on the same port and database. */
async function restart() { const gone = new Promise((r) => server.child.once('exit', r)); server.child.stopping = true; server.child.kill('SIGKILL'); await gone; await start(); }
const eventually = async (what, ms = 20000) => { for (const end = Date.now() + ms; ;) { if (await what()) return; assert.ok(Date.now() < end, 'it did not happen'); await new Promise((r) => setTimeout(r, 25)); } };

const isSql = (q) => q.presentation?.task === 'sql_query'; let made = 0; const name = () => `restart${String(made += 1).padStart(8, '0')}`;
/** A student with a running test on page A, everything right and saved but one question (q) and one SQL question. */
async function open(kind) {
  const u = await student({ cleared: kind !== 'evaluation' }); const x = { u, kind, socks: {} };
  const url = kind === 'evaluation' ? '/assessments/evaluation/start' : `/class-tests/${(await classTest(teacher, { topic_ids: [42, 43], task_count: 6 })).id}/join`;
  x.opens = async () => { const page = name(); x.at = await ok('POST', url, { token: u.token, base: server.url, body: { page } }); x.page = page; return page; }; await x.opens(); x.id = x.at.attempt_id; const qs = x.at.questions;
  const right = await allRight(qs); const wrong = await answersFor(qs, () => false); const plain = qs.map((_, i) => i).filter((i) => !isSql(qs[i])); x.q = plain.at(-1); x.sql = qs.findIndex(isSql); x.base = plain.slice(0, -1).slice(0, kind === 'evaluation' ? 5 : 2);
  const values = { right: (i) => right[i].response, wrong: (i) => wrong[i].response, none: () => null, unsure: () => null }; x.value = (v, i = x.q) => (v === 'unsure' ? v : values[v](i));
  const item = (v, i = x.q) => ({ question_id: qs[i].question_id, response: values[v](i), ...(v === 'unsure' ? { self_report: v } : {}) });
  x.say = async (no, v, { i = x.q, page = x.page } = {}) => {
    if (!x.sock?.connected) x.sock = await connect(u.token, { base: server.url }); const a = item(v, i);
    return ask(x.sock, 'test:answer', { attemptId: x.id, page, no, questionId: a.question_id, index: i, response: a.response, ...(a.self_report ? { selfReport: v } : {}), ...(kind === 'evaluation' ? { replaces: ['none', 'unsure', itemMark(values.right(i)), itemMark(values.wrong(i))] } : {}) });
  };
  x.handIn = (no, v, { sql = 'right', page = x.page } = {}) => api('POST', `/assessments/${x.id}/submit`, { token: u.token, base: server.url, body: { page, no, answers: [...x.base.map((i) => item('right', i)), item(sql, x.sql), ...(v === 'none' ? [] : [item(v)])] } });
  x.kept = async (no, v, over) => { const r = await x.handIn(no, v, over); assert.deepEqual([r.status, r.json.code], [503, 'SQL_GRADING_UNAVAILABLE'], r.text); assert.match(r.json.message, /Your answers are saved/); };
  x.saved = async (i = x.q) => { const [[r]] = await db().query('SELECT response, self_report FROM test_live_answers WHERE attempt_id = ? AND question_id = ?', [x.id, qs[i].question_id]); return r ? r.self_report ?? fromJson(r.response) : null; };
  for (const [k, i] of x.base.entries()) assert.equal((await x.say(k + 1, 'right', { i })).ok, true);
  return x;
}
/** What is saved, then the teacher ends the test (or it is over already): what was handed in, the marks and the status. */
async function check(x, v, { sql = null, ended = false } = {}) {
  if (!ended) { assert.deepEqual(await x.saved(), x.value(v), 'saved'); await ok('POST', `/admin/live-tests/${x.id}/end`, { token: teacher.token, base: server.url }); }
  const [rows] = await db().query('SELECT question_id, response, self_report, is_correct FROM assessment_answers WHERE attempt_id = ?', [x.id]); assert.equal(new Set(rows.map((r) => r.question_id)).size, rows.length, 'nothing twice');
  const row = rows.find((r) => r.question_id === x.at.questions[x.q].question_id); assert.deepEqual(row ? row.self_report ?? fromJson(row.response) : null, x.value(v), 'handed in');
  const [[a]] = await db().query('SELECT status, correct_count, score_pct, total_questions FROM assessment_attempts WHERE id = ?', [x.id]); const correct = x.base.length + (sql === 'right' ? 1 : 0) + (v === 'right' ? 1 : 0);
  assert.deepEqual([a.correct_count, Number(a.score_pct)], [correct, Math.round((10000 * correct) / a.total_questions) / 100]);
  const answered = x.base.length + (sql ? 1 : 0) + (/right|wrong/.test(v) ? 1 : 0); assert.equal(a.status, x.kind === 'evaluation' && answered < 7 ? 'abandoned' : 'completed');
}
const superseded = (r) => assert.deepEqual(r, { ok: true, superseded: true }); const done = (r) => assert.deepEqual(r, { ok: true });

// Each case: what happened before the restart, what arrives after it, what counts. The numbers start above those of open().
const CASES = {
  'an answer that was saved is still there': [(x) => x.say(12, 'right'), () => {}, 'right'],
  'an older answer arrives, a newer one was saved': [(x) => x.say(14, 'right'), async (x) => superseded(await x.say(13, 'wrong')), 'right'],
  'an older answer arrives, the hand-in after it was kept (1C-10, A)': [(x) => x.kept(15, 'right'), async (x) => superseded(await x.say(13, 'wrong')), 'right', { sql: 'right' }],
  'an older answer arrives for a question that the kept hand-in had empty, and that has no row': [(x) => x.kept(15, 'none'), async (x) => superseded(await x.say(13, 'right')), 'none', { sql: 'right' }],
  'an older hand-in arrives, a newer one was kept (1C-10, B)': [(x) => x.kept(15, 'right'), async (x) => assert.equal((await x.handIn(14, 'wrong', { sql: 'wrong' })).status, 200), 'right', { sql: 'right', ended: true }],
  'an older hand-in arrives, the newer one had it emptied': [async (x) => { await x.say(12, 'right'); await x.kept(15, 'none'); }, async (x) => assert.equal((await x.handIn(14, 'right')).status, 200), 'none', { sql: 'right', ended: true }],
  'an older hand-in arrives, a newer answer was saved': [(x) => x.say(15, 'right'), async (x) => assert.equal((await x.handIn(14, 'wrong')).status, 200), 'right', { sql: 'right', ended: true }],
  'a newer answer arrives': [(x) => x.kept(15, 'wrong'), async (x) => done(await x.say(16, 'right')), 'right', { sql: 'right' }],
  'an emptied answer stays empty': [async (x) => { await x.say(12, 'right'); done(await x.say(14, 'none')); }, async (x) => superseded(await x.say(13, 'wrong')), 'none'],
  'an answer stays when an older "emptied" arrives': [(x) => x.say(14, 'right'), async (x) => superseded(await x.say(13, 'none')), 'right'],
  'the same answer given again with a higher number: the different one in between is older': [async (x) => { await x.say(12, 'right'); done(await x.say(14, 'right')); }, async (x) => superseded(await x.say(13, 'wrong')), 'right'],
  'the same number again: the same answer is only repeated, another one is not taken': [(x) => x.say(14, 'right'), async (x) => { done(await x.say(14, 'right')); superseded(await x.say(14, 'wrong')); }, 'right'],
  'the same page connects again, sends what it shows, and an older answer comes after that': [(x) => x.kept(15, 'right'), async (x) => { const s = await connect(x.u.token, { base: server.url }); assert.equal((await ask(s, 'test:join', { attemptId: x.id, page: x.page })).moved, undefined); done(await x.say(16, 'right')); superseded(await x.say(13, 'wrong')); }, 'right', { sql: 'right' }],
  'a new page takes over: it counts from 1, and the old one is refused whatever its number': [(x) => x.kept(15, 'wrong'), async (x) => { const old = x.page; await x.opens(); assert.equal((await x.say(500, 'none', { page: old })).code, 'TEST_MOVED'); done(await x.say(1, 'right')); assert.equal((await x.handIn(501, 'wrong', { page: old })).json.code, 'TEST_MOVED'); }, 'right', { sql: 'right' }],
};
const UNSURE = { '"I do not know this yet" stays': [async (x) => { await x.say(12, 'wrong'); done(await x.say(14, 'unsure')); }, async (x) => superseded(await x.say(13, 'right')), 'unsure'],
  '"I do not know this yet" in the kept hand-in stays': [(x) => x.kept(15, 'unsure'), async (x) => superseded(await x.say(13, 'right')), 'unsure', { sql: 'right' }] };
const all = ['evaluation', 'class test'].flatMap((kind) => Object.entries({ ...CASES, ...(kind === 'evaluation' ? UNSURE : {}) }).map(([what, c]) => ({ kind, what, c, x: null })));

before(async () => {
  teacher = await admin(); port = await freePort(); fault({ crash: 'start' }); await start();
  for (let i = 0; i < all.length; i += 6) await Promise.all(all.slice(i, i + 6).map(async (one) => { one.x = await open(one.kind); await one.c[0](one.x); }));
  await restart(); fault(); // one restart, with every one of these tests running
});
after(async () => { closeSockets(); await stop(server?.child); await closeDb(); });

for (const one of all) test(`the server was restarted, ${one.kind}: ${one.what}`, async () => { const [, then, v, over] = one.c; await then(one.x); await check(one.x, v, over); });

test('killed while the SQL of a hand-in runs: nothing of it was kept, and the same hand-in again counts, once', async () => {
  for (const kind of ['evaluation', 'class test']) {
    const x = await open(kind); await x.say(12, 'wrong'); fault({ startDelayMs: 60000 }); const lost = x.handIn(15, 'right').catch(() => 'lost'); await eventually(() => workersStarted() > 0); await restart(); assert.equal(await lost, 'lost'); fault();
    assert.deepEqual(await x.saved(), x.value('wrong')); done(await x.say(13, 'none')); assert.equal((await x.handIn(15, 'right')).status, 200); assert.equal((await x.handIn(15, 'right')).status, 409); await check(x, 'right', { sql: 'right', ended: true });
  }
});
test('killed just after a hand-in was kept, so the page may never hear of it: what was kept stays, an older answer changes nothing, and the same hand-in again counts', async () => {
  for (const kind of ['evaluation', 'class test']) {
    const x = await open(kind); await x.say(12, 'wrong'); fault({ crash: 'start' }); const answer = x.handIn(15, 'right').catch(() => 'lost'); await eventually(async () => JSON.stringify(await x.saved()) === JSON.stringify(x.value('right'))); await restart(); await answer; fault();
    superseded(await x.say(13, 'none')); assert.deepEqual(await x.saved(), x.value('right')); assert.equal((await x.handIn(15, 'right')).status, 200); await check(x, 'right', { sql: 'right', ended: true });
  }
});

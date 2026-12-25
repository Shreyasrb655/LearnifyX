// PHASE1C_ONE_PAGE.md: random tests of three pages (two tabs of one browser, and another device) against a small model of
// what should be saved, shown and handed in. The pages use the real rules of the frontend, the server is the real services
// on a real database; what is expected is written down here on its own, with knowledge no page has (who wrote last).
// 1,000 sequences with a fixed seed. One failure prints its steps. Again: MODEL_SEED=<n> MODEL_RUNS=1.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { openServices, person } from '../lib/in-process.mjs';
import { answersFor, fromJson, useDb } from '../lib/users.mjs';
import { itemMark } from '../../backend/src/tasks/logic/selfReport.js';

const SEED = Number(process.env.MODEL_SEED ?? 20261224); const RUNS = Number(process.env.MODEL_RUNS ?? 1000);
let s; let db; let teacher; let utils; let state;
before(async () => {
  s = await openServices('model'); db = s.db; useDb(db);
  teacher = await person(db, { role: 'ADMIN' });
  utils = await import('../../frontend/src/components/assessment/assessmentUtils.js');
  state = await import('../../frontend/src/components/evaluation/attemptState.js');
});
after(() => s?.drop());

const random = (seed) => { let a = seed >>> 0; const next = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { chance: (p) => next() < p, pick: (list) => list[Math.floor(next() * list.length)] }; };
/** The storage of one browser: its keys are listed like a real one's. */
const storage = () => Object.defineProperties({}, { getItem: { value(k) { return this[k] ?? null; } }, setItem: { value(k, v) { this[k] = String(v); } }, removeItem: { value(k) { delete this[k]; } } });
const key = (v) => (v === 'unsure' ? v : JSON.stringify(v ?? null));
/** The same answer whatever the order of its field names: the answers handed in are a JSON column, and TiDB sorts those. Every value and list counts as it is. */
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
const asHandedIn = (k) => (k === 'unsure' ? k : key(sorted(JSON.parse(k))));

/** What useLiveTest and the two runners do, without React: the rules are the imported ones. */
class Page {
  constructor(browser, u, attempt, evaluation) {
    this.browser = browser; this.u = u; this.at = attempt; this.evaluation = evaluation; this.moved = false; this.waiting = []; this.n = 0; this.latest = {};
    const draft = this.stored(() => utils.readDraft(attempt.attempt_id));
    const st = evaluation ? state.startingState(attempt, draft) : { answers: utils.startingAnswers(attempt, draft), unsure: {} };
    this.answers = st.answers; this.unsure = st.unsure; this.saved = utils.savedAtStart(attempt); this.sent = utils.savedKeys(attempt);
    this.marks = Object.fromEntries((attempt.saved_answers ?? []).map((a) => [a.question_id, [{ n: 0, mark: itemMark(a.response, a.self_report) }]]));
    this.keep(true);
  }
  stored(fn) { globalThis.localStorage = this.browser.storage; return fn(); }
  keep(opening = false) {
    this.stored(() => utils.saveDraft(this.at.attempt_id, { index: 0, answers: this.answers, times: {}, saved: this.saved, page: this.at.page, seen: this.at.written_by ?? {},
      ...(this.evaluation ? { unsure: Object.fromEntries(Object.entries(this.unsure).map(([id, on]) => [id, on ? { marks: (this.marks[id] ?? []).map((e) => e.mark) } : null])) } : {}) }, { opening }));
  }
  shown(id) { return utils.itemKey(this.answers[id], Boolean(this.unsure[id])); }
  set(id, v) { if (v === 'unsure') this.unsure = { ...this.unsure, [id]: true }; else { this.answers = { ...this.answers, [id]: v ?? undefined }; if (this.unsure[id]) this.unsure = { ...this.unsure, [id]: false }; } this.keep(); }
  stop() { this.moved = true; this.waiting = []; }
  /** One message; heard: its confirmation gets back. */
  async send(id, k, replay, heard) {
    if (this.moved) return;
    this.sent[id] = k; const said = k === 'unsure'; const response = said ? null : JSON.parse(k); const n = this.n += 1; this.latest[id] = n;
    if (!replay) this.saved[id] = utils.onItsWay(this.saved[id]);
    const known = this.marks[id] ?? []; if (this.evaluation) this.marks[id] = state.addMark(known, n, itemMark(response, said ? k : null));
    const message = { attemptId: this.at.attempt_id, page: this.at.page, no: n, questionId: id, index: 0, response, ...(replay ? { replay } : {}), ...(this.evaluation ? { ...(said ? { selfReport: k } : {}), replaces: known.map((e) => e.mark) } : {}) };
    const deliver = async (hears) => {
      try { await s.live.reportAnswer(this.u, message); } catch (err) { if (err.code !== 'TEST_MOVED') throw err; if (hears) this.stop(); return; }
      if (!hears) return;
      if (this.latest[id] === n) this.saved[id] = k;
      if (this.evaluation) this.marks[id] = state.confirmMark(this.marks[id], n);
      this.keep();
    };
    if (this.browser.online) await deliver(heard); else this.waiting.push(deliver); // Socket.IO keeps it until it is connected again
  }
  /** 700 ms without a change: what differs from what was sent goes out. */
  async settle(heard = true) { for (const q of this.at.questions) { const id = q.question_id; const k = this.shown(id); if ((this.sent[id] ?? 'null') !== k) await this.send(id, k, false, heard); } }
  /** Connected (again): what waited goes out, then the page joins, and sends all it shows. */
  async join() {
    const waited = this.waiting; this.waiting = []; for (const deliver of waited) await deliver(true);
    if ((await s.live.joinTest(this.u, this.at.attempt_id, { page: this.at.page })).moved) this.stop();
    if (this.moved) return;
    for (const q of this.at.questions) { const id = q.question_id; const k = this.shown(id); if (k !== 'null' || id in this.sent) await this.send(id, k, this.saved[id] === k, true); }
  }
  handIn() {
    const answers = this.at.questions.flatMap((q) => { const id = q.question_id; const k = this.shown(id);
      return k === 'unsure' ? [{ question_id: id, response: null, self_report: k }] : k === 'null' ? [] : [{ question_id: id, response: this.answers[id], time_taken: 1 }]; });
    return { answers, settled: utils.settledIds(this.at.questions, this.answers, this.evaluation ? this.unsure : null, this.saved) };
  }
}

async function sequence(seed, kind, log) {
  const r = random(seed); const evaluation = kind === 'evaluation'; const u = await person(db);
  let ct = null; if (kind === 'class test') ct = await s.classTests.createClassTest(teacher, { title: 'Model', subject_id: 411, topic_ids: [45], task_count: 3, duration_minutes: 10, starts_at: new Date().toISOString(), branch: 'ISE', semester: 4 });
  const browsers = { A: { storage: storage(), online: true }, B: { storage: storage(), online: true } };
  const where = { A1: 'A', A2: 'A', B: 'B' }; const pages = {}; let id = null; let qs = null; let values = null;
  // The model. held: what the server should hold. For each browser the newest thing it knows: what it shows, whether anybody else changed something since, and how often each question had been changed when it last knew.
  const held = {}; const changes = {}; const knows = { A: null, B: null }; const newest = { A: null, B: null }; let active = null;
  const say = (...x) => log.push(x.join(' '));
  const open = async (name, { lost = false } = {}) => {
    const b = where[name]; const opening = (() => { globalThis.localStorage = browsers[b].storage; return utils.openingOf(); })();
    const data = ct ? await s.classTests.joinClassTest(u, ct.id, opening) : kind === 'topic test' ? await s.assessment.startTopicTest(u.id, 45, 'visual', opening) : await s.assessment.startEvaluation(u.id, opening);
    if (!id) { // three questions that need no SQL
      id = data.attempt_id; qs = data.questions.filter((q) => q.presentation?.task !== 'sql_query').slice(0, 3).map((q) => q.question_id); qs.forEach((q) => { held[q] = 'null'; changes[q] = 0; });
      const real = async (how) => (await answersFor(data.questions.filter((q) => qs.includes(q.question_id)), how)).map((a) => a.response);
      const [x, y, f] = [await real(() => true), await real(() => false), await real(() => 'fragment')]; values = Object.fromEntries(qs.map((q, i) => [q, [x[i], y[i], f[i], null, ...(evaluation ? ['unsure'] : [])]]));
    }
    active = name; pages[name] = null; say(name, 'opens', lost ? '(the reply is lost)' : browsers[b].online ? '' : '(no live connection)');
    if (lost) return;
    // What it should show.
    const mine = knows[b]; const want = Object.fromEntries(qs.map((q) => [q, !mine ? held[q] : !mine.overtaken ? mine.shown[q] : mine.changes[q] === changes[q] ? mine.shown[q] : held[q]]));
    pages[name] = new Page(browsers[b], u, structuredClone(data), evaluation); newest[b] = name; knows[b] = { shown: { ...want }, changes: { ...changes }, overtaken: false };
    for (const other of Object.keys(pages)) if (other !== name && where[other] === b) pages[other]?.stop(); // the browser tells its other tabs
    assert.deepEqual(Object.fromEntries(qs.map((q) => [q, pages[name].shown(q)])), want, `${name} shows`);
    if (browsers[b].online) { await pages[name].join(); arrived(name); }
  };
  /** Everything the page shows has reached the server: only when it is the one in use. */
  const arrived = (name, only = null) => {
    if (active !== name) return; const b = where[name];
    for (const q of only ?? qs) { const k = knows[b].shown[q]; if (held[q] !== k) { held[q] = k; knows[b].changes[q] = changes[q] += 1; for (const other of ['A', 'B']) if (other !== b && knows[other]) knows[other].overtaken = true; } }
  };
  const check = async (what) => {
    const [rows] = await db.query('SELECT question_id, response, self_report FROM test_live_answers WHERE attempt_id = ?', [id]); const now = Object.fromEntries(qs.map((q) => [q, 'null']));
    for (const x of rows) now[x.question_id] = x.self_report ?? key(fromJson(x.response)); assert.deepEqual(now, held, what);
  };
  await open('A1');
  for (let i = 0; i < 8 + (seed % 9); i += 1) {
    const ready = Object.keys(pages).filter((n) => pages[n] && !pages[n].moved); const name = ready.length ? r.pick(ready) : null; const b = name && where[name]; const what = !name ? 'open' : r.pick(['edit', 'edit', 'edit', 'edit', 'edit', 'line', 'line', 'open', 'told']);
    if (what === 'edit') {
      const q = r.pick(qs); const v = r.pick(values[q]); const late = r.chance(0.12); const heard = !r.chance(0.2); say(name, 'question', qs.indexOf(q) + 1, '=', key(v), late ? '(not sent yet)' : heard ? '' : '(not confirmed)');
      pages[name].set(q, v); knows[b].shown[q] = key(v); // it is the newest page of its browser, or it would be paused
      if (!late) { const due = qs.filter((x) => pages[name].shown(x) !== (pages[name].sent[x] ?? 'null')); await pages[name].settle(heard); if (browsers[b].online) arrived(name, due); }
    } else if (what === 'line') {
      const x = r.pick(['A', 'B']); browsers[x].online = !browsers[x].online; say(`browser ${x}`, browsers[x].online ? 'is connected again' : 'loses its connection');
      if (browsers[x].online) for (const n of Object.keys(pages)) if (pages[n] && where[n] === x && !pages[n].moved) { await pages[n].join(); arrived(n); if (active !== n) assert.equal(pages[n].moved, true, `${n} is paused`); }
    } else if (what === 'open') await open(r.pick(['A1', 'A2', 'B', 'B']), { lost: r.chance(0.2) });
    else if (what === 'told') for (const n of ready) if (n !== active && browsers[where[n]].online) { pages[n].stop(); say(n, 'is told that the test moved'); }
    await check(log.at(-1));
  }
  // The end: a teacher, the timer of the page in use, or the timer of a page that is not in use any more.
  const end = r.pick(['End test', 'timer', 'old timer', 'Submit']); let want = { ...held }; const inUse = pages[active]; const old = Object.keys(pages).find((n) => pages[n] && n !== active);
  const timeIsUp = () => db.query('UPDATE assessment_attempts SET started_at = TIMESTAMPADD(SECOND, -time_limit_seconds - 3, NOW()) WHERE id = ?', [id]);
  if ((end === 'timer' || end === 'Submit') && inUse && !inUse.moved) {
    want = { ...knows[where[active]].shown }; const h = inUse.handIn(); say(active, end); await s.live.handIn(u.id, id, h.answers, end === 'timer' ? h.settled : [], { page: inUse.at.page });
  } else if (end === 'old timer' && old) {
    say(old, 'its timer, but it is not in use'); const p = pages[old]; const h = p.handIn(); await assert.rejects(s.live.handIn(u.id, id, h.answers, h.settled, { page: p.at.page }), (e) => e.code === 'TEST_MOVED');
    await assert.rejects(s.live.handIn(u.id, id, [], [], { page: p.at.page, savedOnly: true }), (e) => e.code === 'TEST_RUNNING'); await timeIsUp();
    await s.live.handIn(u.id, id, h.answers, h.settled, { page: p.at.page, savedOnly: true });
  } else { say('a teacher ends the test'); await s.live.endTest(teacher, id); }
  const [rows] = await db.query('SELECT question_id, response, self_report FROM assessment_answers WHERE attempt_id = ?', [id]); const got = Object.fromEntries(rows.map((x) => [x.question_id, x.self_report ?? key(fromJson(x.response))]));
  const fragment = (q) => evaluation && want[q] === key(values[q][2]); // no real attempt: an evaluation does not count it
  assert.deepEqual(Object.fromEntries(qs.map((q) => [q, asHandedIn(got[q] ?? 'null')])), Object.fromEntries(qs.map((q) => [q, asHandedIn(fragment(q) ? 'null' : want[q])])), 'handed in');
  return log.length;
}

test(`${RUNS} random sequences of two tabs and a second device: what is saved, shown and handed in is what the student did last on the page in use`, { timeout: 900000 }, async () => {
  let steps = 0; const kinds = ['evaluation', 'evaluation', 'class test', 'topic test'];
  const run = async (seed) => { const log = []; try { const n = await sequence(seed, kinds[seed % 4], log); steps += n; } catch (err) { throw new Error(`MODEL_SEED=${seed} (${kinds[seed % 4]})\n  ${log.join('\n  ')}\n${err.message}`, { cause: err }); } };
  for (let i = 0; i < RUNS; i += 4) await Promise.all([0, 1, 2, 3].filter((k) => i + k < RUNS).map((k) => run(SEED + i + k)));
  assert.ok(steps > RUNS * 5);
});

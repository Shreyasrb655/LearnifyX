// The new evaluation test on a real database: two pages at once, nothing of it in the learning score, and the level the lessons use.
// GPT's review of 1 January 2027: EV-03, EV-04, EV-07 and the isolation of the learning score.
import test, { after, before, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openServices, person } from '../lib/in-process.mjs';
import { fromJson } from '../lib/users.mjs';
import { selectable, solve } from '../../backend/src/subjectEvaluation/tasks.js';

process.env.SUBJECT_EVALUATION = 'on';
let s; let db; let ev; let per; let gate;
const rows = async (sql, args) => (await db.query(sql, args))[0]; const one = async (sql, args) => (await rows(sql, args))[0];
before(async () => {
  s = await openServices('subjev'); db = s.db;
  await db.query('INSERT INTO lessons (topic_id, title, is_published) SELECT t.id, t.name, 1 FROM topics t WHERE NOT EXISTS (SELECT 1 FROM lessons l WHERE l.topic_id = t.id)');
  await db.query('UPDATE lessons SET approaches = ?', [JSON.stringify({ approaches: { worked_example: {}, problem_first: {}, story: {}, recap_drill: {} } })]);
  [ev, per, gate] = await Promise.all(['subjectEvaluationService', 'personalise/personaliseService', 'evaluationGate'].map((f) => import(`../../backend/src/services/${f}.js`)));
});
after(() => s?.drop());
const DBMS = 410; const AI = 411; const SQL = 42; const SEARCH = 46;
const stored = async (id) => { const r = await one('SELECT * FROM subject_evaluations WHERE id = ?', [id]); return { ...r, answers: fromJson(r.answers), levels: fromJson(r.levels ?? 'null') }; };
/** The answer to the question of a view: right, or wrong but possible. */
async function reply(view, right = true) {
  const q = view.question; const { seed } = await stored(view.id); const a = solve(q.topic, q.no - 1, seed);
  if (right) return a; if (typeof a === 'number') return a === 0 ? 5 : a - 5;
  if (Array.isArray(a)) { const other = selectable(q.visual).filter((x) => !a.includes(x)); return q.visual.count === 3 ? [a[0], a[1], other[0]] : q.visual.count === 1 || a.length === 1 ? [other[0]] : a.slice(1); }
  const [c] = Object.keys(a); return { ...a, [c]: q.visual.zones.find((z) => z.id !== a[c]).id };
}
/** marks: per topic, 'right' | 'wrong' | 'unsure'. */
async function take(u, subject, marks) {
  let v = await ev.start(u.id, subject);
  for (const t of marks) for (const m of t) v = await ev.answer(u.id, v.id, m === 'unsure' ? { answered: v.answered, unsure: true } : { answered: v.answered, response: await reply(v, m === 'right') });
  return v;
}
const R = ['right', 'right', 'right']; const U = ['unsure'];

describe('two pages and lost answers (EV-03)', () => {
  test('GPT\'s case: tab B confirms the end with 0 answers after tab A has answered one: nothing ends', async () => {
    const u = await person(db); const a = await ev.start(u.id, DBMS); const b = await ev.start(u.id, DBMS); assert.equal(a.id, b.id);
    await ev.answer(u.id, a.id, { answered: 0, response: await reply(a) });
    const late = await ev.finish(u.id, b.id, b.answered);
    assert.deepEqual([late.status, late.changed, late.answered, late.question.no], ['in_progress', true, 1, 2]); assert.equal((await stored(a.id)).completed_at, null);
    const next = await ev.answer(u.id, a.id, { answered: 1, response: await reply(late) }); assert.equal(next.answered, 2); // A goes on
    const end = await ev.finish(u.id, a.id, 2); assert.deepEqual([end.status, end.changed, end.result.topics[0].level], ['completed', undefined, 'average']);
  });
  test('an answer and the end at the same moment, 12 times: no answer is lost, and the end counts only for what its page showed', async () => {
    for (let i = 0; i < 12; i += 1) {
      const u = await person(db); const v = await ev.start(u.id, AI); const response = await reply(v);
      const calls = [() => ev.answer(u.id, v.id, { answered: 0, response }), () => ev.finish(u.id, v.id, 0)]; if (i % 2) calls.reverse();
      const out = await Promise.all(calls.map((f) => f())); const r = await stored(v.id);
      if (r.status === 'completed') { assert.equal(r.answers.length, 0); assert.ok(out.every((x) => x.status === 'completed')); } else { assert.equal(r.answers.length, 1); assert.ok(out.find((x) => x.changed)); }
    }
  });
  test('the same answer three times, and two different answers: one counts', async () => {
    const u = await person(db); const v = await ev.start(u.id, DBMS); const right = await reply(v); const wrong = await reply(v, false);
    await Promise.all([right, right, right].map((response) => ev.answer(u.id, v.id, { answered: 0, response }))); assert.equal((await stored(v.id)).answers.length, 1);
    const w = await ev.start(u.id, DBMS); const r2 = await reply(w); const w2 = await reply(w, false); const both = await Promise.all([r2, w2].map((response) => ev.answer(u.id, v.id, { answered: 1, response })));
    assert.equal((await stored(v.id)).answers.length, 2); assert.equal(both.filter((x) => x.changed).length, 1); assert.ok(wrong);
  });
  test('the end twice, its answer lost and sent again, and from an old page: one result that stays', async () => {
    const u = await person(db); const v = await take(u, DBMS, [R, U]); const [x, y] = await Promise.all([ev.finish(u.id, v.id, v.answered), ev.finish(u.id, v.id, v.answered)]); const first = await stored(v.id);
    assert.deepEqual(x.result, y.result); await new Promise((r) => setTimeout(r, 1100));
    for (const n of [v.answered, 0, 99]) { const again = await ev.finish(u.id, v.id, n); assert.deepEqual([again.status, again.result], ['completed', x.result]); } assert.deepEqual(await stored(v.id), first);
    const old = await ev.answer(u.id, v.id, { answered: v.answered, unsure: true }); assert.equal(old.status, 'completed'); assert.deepEqual(await stored(v.id), first);
  });
  test('a second try is a test of its own, and a page of the first one can not touch it', async () => {
    const u = await person(db); const a = await take(u, DBMS, [U, U, U, U, U]); assert.equal(a.status, 'completed'); const b = await ev.start(u.id, DBMS); assert.notEqual(b.id, a.id); await ev.answer(u.id, b.id, { answered: 0, response: await reply(b) });
    await ev.finish(u.id, a.id, a.answered); await ev.answer(u.id, a.id, { answered: 0, unsure: true }); const r = await stored(b.id); assert.deepEqual([r.status, r.answers.length], ['in_progress', 1]);
    assert.deepEqual(Object.values((await stored(a.id)).levels), Array(5).fill('dont_know')); // the open second try changes nothing yet
    assert.equal((await ev.teachingLevel(u.id, 40)).level, 'dont_know');
  });
  test('a transaction that breaks before its commit leaves the test as it was', async () => {
    const u = await person(db); const v = await take(u, DBMS, [['right', 'right']]); const was = await stored(v.id);
    await db.query(`CREATE TRIGGER stop_it BEFORE UPDATE ON users FOR EACH ROW IF NEW.id = ${u.id} THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'broken on purpose'; END IF`);
    try { await assert.rejects(ev.finish(u.id, v.id, 2), /broken on purpose/); } finally { await db.query('DROP TRIGGER stop_it'); }
    assert.deepEqual(await stored(v.id), was); assert.equal((await one('SELECT evaluation_cleared_at AS c FROM users WHERE id = ?', [u.id])).c, null); assert.equal((await ev.finish(u.id, v.id, 2)).result.topics[0].level, 'average');
  });
  test('an answer that is none costs nothing (EV-04), and nobody reaches the test of somebody else', async () => {
    const u = await person(db); const other = await person(db); const v = await ev.start(u.id, AI);
    for (const response of [undefined, null, [], ['x'], {}, 5, 'x']) await assert.rejects(ev.answer(u.id, v.id, { answered: 0, response }), (e) => e.statusCode === 400); assert.equal((await stored(v.id)).answers.length, 0);
    for (const f of [() => ev.finish(other.id, v.id, 0), () => ev.answer(other.id, v.id, { answered: 0, unsure: true })]) await assert.rejects(f(), (e) => e.statusCode === 404);
  });
});

// Every table with something of one student in it, but for the tables the evaluation may write.
const MAY = new Set(['subject_evaluations', 'users']);
async function everything(userId) {
  const out = {}; const t = await rows("SELECT TABLE_NAME t, COLUMN_NAME c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME IN ('user_id', 'student_id')");
  for (const { t: table, c } of t) if (!MAY.has(table)) out[table] = JSON.stringify(await rows(`SELECT * FROM \`${table}\` WHERE \`${c}\` = ? ORDER BY 1, 2`, [userId]));
  out.users = JSON.stringify({ ...(await one('SELECT * FROM users WHERE id = ?', [userId])), evaluation_cleared_at: 0, evaluation_cleared_by: 0, updated_at: 0 });
  const answers = await rows('SELECT x.* FROM assessment_answers x JOIN assessment_attempts a ON a.id = x.attempt_id WHERE a.user_id = ? ORDER BY x.id', [userId]); out.answers = JSON.stringify(answers); return out;
}
/** A student with a past: a topic test with answers, mastery, XP, a streak, a badge-less reward row, missions, a profile with a score. */
async function veteran(score = 72) {
  const u = await person(db); await db.query("INSERT INTO user_rewards (user_id, total_xp, current_streak, longest_streak) VALUES (?, 340, 3, 5)", [u.id]);
  await topicTest(u, SQL, score, '2026-12-20 10:00:00');
  await db.query("INSERT INTO mission_events (user_id, topic_id, approach, chapter_id, mission_id, outcome, duration_ms, wrong_moves, hints) VALUES (?, ?, 'discovery', 'c1', 'm1', 'completed', 60000, 1, 0)", [u.id, SQL]);
  await per.getProfile(u.id, SQL); return u;
}
async function topicTest(u, topic, score, at) {
  await db.query("INSERT INTO assessment_attempts (user_id, kind, topic_id, status, score_pct, total_questions, correct_count, started_at, completed_at) VALUES (?, 'topic', ?, 'completed', ?, 10, ?, ?, ?)", [u.id, topic, score, Math.round(score / 10), at, at]);
  const [state] = score >= 80 ? ['strong'] : score >= 50 ? ['developing'] : ['weak'];
  await db.query('INSERT INTO topic_mastery (user_id, topic_id, state, mastery_score) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE state = VALUES(state), mastery_score = VALUES(mastery_score)', [u.id, topic, state, score]);
}

describe('nothing of it reaches the learning score', () => {
  for (const [who, make] of [['a new student', () => person(db)], ['a student with scores, XP and a profile', () => veteran()]]) test(`${who}: every other table is the same after each step`, async () => {
    const u = await make(); const was = await everything(u.id); if (who !== 'a new student') assert.match(was.learner_profiles, /"knowledge_score":"?72/);
    const same = async (step) => assert.deepEqual(await everything(u.id), was, step);
    let v = await ev.start(u.id, DBMS); await same('start'); v = await ev.answer(u.id, v.id, { answered: 0, response: await reply(v) }); await same('one answer'); v = await ev.answer(u.id, v.id, { answered: 1, unsure: true }); await same('unsure'); v = await ev.finish(u.id, v.id, 2); await same('ended early');
    await take(u, AI, [R, R, R, R, R, R]); await same('a whole test'); await take(u, DBMS, [R, R, R, R, R]); await same('a second try'); await ev.overview(u.id); await ev.levelsNow(u.id); await same('looking at the results'); await per.storyLevels(u.id); await same('a story lesson');
  });
  test('the next lesson is taught for the level, and the earned score stays in the profile', async () => {
    const u = await veteran(72); const before1 = await one('SELECT knowledge, knowledge_score, knowledge_source FROM learner_profiles WHERE user_id = ? AND topic_id = ?', [u.id, SQL]); assert.deepEqual(before1, { knowledge: 'developing', knowledge_score: before1.knowledge_score, knowledge_source: 'topic_test' }); assert.equal(Number(before1.knowledge_score), 72);
    await take(u, DBMS, [R, R, R, R, R]); const lesson = await per.startLesson(u.id, SQL); assert.equal(lesson.choice.approach, 'problem_first'); assert.equal(lesson.profile.knowledge.score, null);
    assert.deepEqual(await one('SELECT knowledge, knowledge_score, knowledge_source FROM learner_profiles WHERE user_id = ? AND topic_id = ?', [u.id, SQL]), before1); assert.equal(Number((await one('SELECT mastery_score AS m FROM topic_mastery WHERE user_id = ? AND topic_id = ?', [u.id, SQL])).m), 72); assert.equal((await one('SELECT total_xp AS x FROM user_rewards WHERE user_id = ?', [u.id])).x, 340);
  });
  test('a new student: a lesson after the evaluation saves no score, only "nothing known yet"', async () => { const u = await person(db); await take(u, DBMS, [R, R, R, R, R]); await per.startLesson(u.id, SQL); assert.deepEqual(await one('SELECT knowledge, knowledge_score FROM learner_profiles WHERE user_id = ? AND topic_id = ?', [u.id, SQL]), { knowledge: 'unknown', knowledge_score: null }); });
});

describe('levels and lessons (EV-07)', () => {
  const MARKS = { dont_know: U, average: ['right', 'wrong', 'right'], strong: R }; const APPROACH = { dont_know: 'worked_example', average: 'discovery', strong: 'problem_first' }; const at = { dont_know: 0, average: 1, strong: 2 };
  for (const [lesson, topic, subject, i, n] of [['join', SQL, DBMS, 2, 5], ['search', SEARCH, AI, 1, 6]]) for (const level of Object.keys(MARKS)) test(`${lesson}, ${level}: the story and the other lesson start the same way, and the gate is open`, async () => {
    const u = await person(db); assert.equal((await per.storyLevels(u.id))[lesson], null); const v = await take(u, subject, Array.from({ length: n }, (_, k) => (k === i ? MARKS[level] : U))); assert.equal(v.result.topics[i].level, level);
    assert.equal((await per.storyLevels(u.id))[lesson].level, at[level]); assert.equal((await per.startLesson(u.id, topic)).choice.approach, APPROACH[level]); assert.equal((await per.storyLevels(u.id))[lesson].level, at[level]); gate.forgetEvaluationGate(u.id); assert.equal((await gate.evaluationGateStatus(u.id)).reason, 'done');
  });
  for (const [lesson, topic, subject, i, n] of [['join', SQL, DBMS, 2, 5], ['search', SEARCH, AI, 1, 6]]) test(`${lesson}: a later topic test decides, in both directions; the result of the evaluation stays as history; a new evaluation counts again`, async () => {
    for (const [first, score, want] of [['strong', 20, 0], ['dont_know', 95, 2], ['strong', 65, 1]]) {
      const u = await person(db); await take(u, subject, Array.from({ length: n }, (_, k) => (k === i ? MARKS[first] : U))); await per.startLesson(u.id, topic); await db.query("UPDATE subject_evaluations SET completed_at = completed_at - INTERVAL 1 HOUR WHERE user_id = ?", [u.id]); await db.query("UPDATE approach_choices SET created_at = created_at - INTERVAL 1 HOUR WHERE user_id = ?", [u.id]);
      await topicTest(u, topic, score, (await one('SELECT NOW() AS n')).n); assert.equal((await per.storyLevels(u.id))[lesson].level, want, `${first} then ${score}`);
      assert.equal({ worked_example: 0, discovery: 1, problem_first: 2 }[(await per.startLesson(u.id, topic)).choice.approach], want); assert.equal((await ev.overview(u.id)).subjects.find((x) => x.id === subject).result.topics[i].level, first);
      await db.query("UPDATE assessment_attempts SET completed_at = completed_at - INTERVAL 1 HOUR WHERE user_id = ?", [u.id]); await take(u, subject, Array.from({ length: n }, (_, k) => (k === i ? MARKS.average : U))); assert.equal((await per.storyLevels(u.id))[lesson].level, 1);
    }
  });
  test('the approach a student chose comes first, before and after a topic test', async () => {
    const u = await person(db); await take(u, DBMS, [R, R, R, R, R]); const { available } = await per.startLesson(u.id, SQL); assert.ok(available.some((a) => a.approach === 'worked_example')); await per.switchApproach(u.id, SQL, 'worked_example'); assert.equal((await per.storyLevels(u.id)).join.level, 0); await topicTest(u, SQL, 95, (await one('SELECT NOW() AS n')).n); assert.equal((await per.storyLevels(u.id)).join.level, 0); assert.equal((await per.startLesson(u.id, SQL)).choice.source, 'student');
  });
  test('without an evaluation: nothing for a new student, the learning score for the others', async () => { assert.deepEqual(await per.storyLevels((await person(db)).id), { join: null, search: null }); assert.deepEqual((await per.storyLevels((await veteran(90)).id)).join, { level: 2, name: 'Strong' }); assert.deepEqual(await per.storyLevels((await person(db, { semester: 3 })).id), { join: null, search: null }); });
  test('the level rules, for every possible end of a topic', async () => {
    for (const [marks, level] of [[R, 'strong'], [['right', 'right', 'wrong'], 'average'], [['wrong', 'right', 'right'], 'average'], [['right', 'right', 'unsure'], 'average'], [['right', 'unsure'], 'dont_know'], [['right', 'wrong', 'unsure'], 'dont_know'], [['right', 'wrong', 'wrong'], 'dont_know'], [['wrong', 'wrong'], 'dont_know'], [U, 'dont_know']]) { const u = await person(db); const v = await take(u, DBMS, [marks]); assert.equal(v.topics_done, 1, marks.join()); const end = await ev.finish(u.id, v.id, v.answered); assert.deepEqual(end.result.topics.map((t) => t.level), [level, 'dont_know', 'dont_know', 'dont_know', 'dont_know'], marks.join()); }
  });
  test('the most questions: 15 and 18', async () => { const u = await person(db); assert.equal((await take(u, DBMS, Array(5).fill(R))).answered, 15); assert.equal((await take(u, AI, Array(6).fill(R))).answered, 18); });
  test('while the test runs, the page gets no answer, no mark and no seed', async () => { const u = await person(db); for (const subject of [DBMS, AI]) { let v = await ev.start(u.id, subject); while (v.status === 'in_progress') { const text = JSON.stringify(v); assert.doesNotMatch(text, /"(answer|seed|idea|marks|levels?|level_name|right|wrong|correct|result|known|learn)":/i); assert.deepEqual(Object.keys(v.question).filter((k) => !['topic', 'no', 'of', 'mode', 'ask', 'visual'].includes(k)), []); v = await ev.answer(u.id, v.id, { answered: v.answered, response: await reply(v) }); } } });
});

// docs/MONDAY_DEMO_GUIDE.md, "Reset a demo student". The statements come from the guide itself.
test('the reset of the demo guide: that student gets the evaluation again, a real student and the other demo students keep everything', async () => {
  const guide = fs.readFileSync(new URL('../../docs/MONDAY_DEMO_GUIDE.md', import.meta.url), 'utf8'); const sql = /```sql\n([\s\S]*?)```/.exec(guide.slice(guide.indexOf('## Reset a demo student')))[1].split(/;\s*\n/).map((x) => x.trim()).filter((x) => x && !/^USE /.test(x)); assert.ok(sql.length);
  const mail = async (u, m) => { await db.query('UPDATE users SET email = ? WHERE id = ?', [m, u.id]); return u; };
  const demo = await mail(await person(db), 'demo1@example.test'); const other = await mail(await person(db), 'demo2@example.test'); const real = await veteran();
  for (const u of [demo, other, real]) { await take(u, DBMS, [R, R, R, R, R]); await ev.afterCommit(u.id); assert.equal((await gate.evaluationGateStatus(u.id)).required, false); }
  const all = async (u) => [await everything(u.id), await rows('SELECT * FROM subject_evaluations WHERE user_id = ?', [u.id]), await one('SELECT * FROM users WHERE id = ?', [u.id])]; const was = await Promise.all([other, real].map(all));
  const run = async (email) => { const c = await db.getConnection(); try { for (const x of sql) await c.query(x.replace('demo1@example.test', email)); } finally { c.release(); } gate.forgetEvaluationGate(); }; // a new start of the backend forgets too
  await run('demo1@example.test'); assert.equal((await gate.evaluationGateStatus(demo.id)).required, true); assert.deepEqual((await ev.overview(demo.id)).subjects.map((x) => x.state), ['new', 'new']); assert.deepEqual(await Promise.all([other, real].map(all)), was);
  const { email } = await one('SELECT email FROM users WHERE id = ?', [real.id]); await run(email); assert.deepEqual(await Promise.all([other, real].map(all)), was, 'an address that is no demo address resets nobody');
  await take(demo, AI, [R, R, R, R, R, R]); await ev.afterCommit(demo.id); assert.equal((await gate.evaluationGateStatus(demo.id)).required, false);
});

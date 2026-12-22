// The scripts that make the demo accounts, run on the test database only: their wrong answers are real attempts,
// so the evaluation is one the app accepts.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { ok } from '../lib/client.mjs';
import { admin, closeDb, db, fromJson, unique } from '../lib/users.mjs';
import { dbTarget } from '../lib/env.mjs';
import { runScript } from '../fixtures/seed.mjs';
import { gradeAnswer } from '../../backend/src/services/grading.js';
import { gradeTask } from '../../backend/src/tasks/index.js';
import { meaningfulAnswer, neededAnswers } from '../../backend/src/tasks/logic/meaningful.js';

const tag = unique('seed');
const env = { SEED_EMAIL: `demo@${tag}.local`, SEED_USN: `${tag}D`.toUpperCase(), SEED_DOMAIN: `${tag}.local`, SEED_USN_PREFIX: tag.toUpperCase(), API: `${process.env.TEST_API_URL}/api` };
let a;
before(async () => { a = await admin(); });
after(closeDb);

const answersOf = async (email) => {
  const [rows] = await db().execute(
    `SELECT at.id, at.kind, at.status, at.ended_reason, x.response, x.is_correct, x.partial_score, q.qtype, q.presentation, q.options
       FROM users u JOIN assessment_attempts at ON at.user_id = u.id JOIN assessment_answers x ON x.attempt_id = at.id JOIN assessment_questions q ON q.id = x.question_id
      WHERE u.email = ? ORDER BY x.id`, [email]);
  return rows.map((r) => ({ ...r, response: fromJson(r.response), real: meaningfulAnswer({ qtype: r.qtype, presentation: fromJson(r.presentation), options: fromJson(r.options) }, fromJson(r.response)) }));
};
const levels = async (email) => {
  const [[u]] = await db().execute('SELECT id FROM users WHERE email = ?', [email]);
  return { id: u.id, state: await ok('GET', `/ml/kt/students/${u.id}/state`, { token: a.token }) };
};

test('demo student: a completed evaluation made of real attempts, wrong ones included, and levels from it', async () => {
  const r = await runScript(dbTarget(), 'seed_demo_student.mjs', [], { env });
  assert.equal(r.code, 0, r.out);
  const rows = await answersOf(env.SEED_EMAIL);
  const evaluation = rows.filter((x) => x.kind === 'evaluation');
  assert.ok(evaluation.length >= 8 && evaluation.every((x) => x.status === 'completed' && x.ended_reason === null));
  assert.ok(evaluation.some((x) => !x.is_correct), 'the plan has wrong answers too');
  assert.deepEqual(rows.filter((x) => !x.real).map((x) => [x.kind, x.response]), [], 'one-click answers');
  assert.ok(evaluation.filter((x) => x.real).length >= neededAnswers(evaluation.length));
  const { state } = await levels(env.SEED_EMAIL);
  assert.ok(state.topics.filter((t) => t.level !== 'unassessed').length >= 4);
});

test('personas: through the gate without a rejected evaluation, their wrong test answers are real attempts', async () => {
  const r = await runScript(dbTarget(), 'seed_personas.mjs', [], { env });
  assert.equal(r.code, 0, r.out);
  for (const who of ['asha', 'rahul', 'kiran', 'meera']) {
    const email = `${who}.demo@${env.SEED_DOMAIN}`;
    const rows = await answersOf(email);
    assert.deepEqual(rows.filter((x) => !x.real).map((x) => [who, x.response]), [], 'one-click answers');
    const { id, state } = await levels(email);
    await ok('POST', `/admin/students/${id}/reset-device`, { token: a.token }); // the script signed up on its own device
    const { token } = await ok('POST', '/auth/login', { body: { email, password: 'Demo@2026', device: 'Test' } });
    assert.equal((await ok('GET', '/assessments/evaluation/status', { token })).required, false, who);
    const sql = state.topics.find((t) => t.topic_id === 42).level;
    // rahul's estimate is 79 to 80, on the edge of Strong, and moves with the seconds between his two tests
    assert.ok(({ asha: ['weak'], rahul: ['developing', 'strong'] }[who] ?? ['unassessed']).includes(sql), `${who}: ${sql}`);
  }
});

test('every task and visual question has a wrong attempt that is real and earns nothing', async () => {
  const { wrongAttempt } = await import('../../backend/scripts/wrongAttempt.mjs');
  const [rows] = await db().query('SELECT id, qtype, correct, presentation, options FROM assessment_questions WHERE is_active = 1 AND presentation IS NOT NULL');
  assert.ok(rows.length >= 20);
  const bad = [];
  for (const q of rows) {
    const [key, presentation, options] = [q.correct, q.presentation, q.options].map(fromJson);
    const response = wrongAttempt(q);
    if (response === null) continue;
    const g = q.qtype === 'task' ? await gradeTask(presentation, key, response) : gradeAnswer(q.qtype, key, response);
    if (!meaningfulAnswer({ qtype: q.qtype, presentation, options }, response) || g.is_correct || g.partial_score !== 0) bad.push([q.id, q.qtype, presentation.task ?? presentation.kind, response, g.partial_score]);
  }
  assert.deepEqual(bad, []);
});

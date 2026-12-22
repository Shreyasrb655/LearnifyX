// Steve only knows the student's current topics; when that list cannot be read he answers without student context.
import '../lib/unit-env.mjs';
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const { default: pool } = await import('../../backend/src/config/database.js');
const { brief } = await import('../../backend/src/controllers/steveController.js');
const T = (topic_id, topic_name, knowledge, level) => ({ topic_id, topic_name, knowledge, level });
globalThis.fetch = async () => new Response(JSON.stringify({ student: { name: 'Asha K' }, answers: 9, overall: { knowledge: 70 }, topics: [T(42, 'Old SQL', 30, 'weak'), T(51, 'Statics', 66, 'developing')] }), { status: 200 });

test('the topic list fails: no student context, no error', async () => {
  let lookup = 0;
  const m = mock.method(pool, 'execute', async (sql) => { if (/FROM users WHERE/.test(sql)) { lookup += 1; throw new Error('database gone'); } return [[]]; });
  const warn = mock.method(console, 'warn', () => {});
  const answer = await new Promise((resolve, reject) => { brief({ user: { id: 1, role: 'STUDENT' }, query: { topic_id: '51' } }, { status() { return this; }, json: resolve }, reject); });
  m.mock.restore(); warn.mock.restore();
  assert.equal(lookup, 1, 'the current topics were not looked up');
  assert.deepEqual(answer.data, { first_name: null, topic_level: null, weak_topics: [], developing_topics: [] });
});

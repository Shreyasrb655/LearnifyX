// Phase 1 corrections: the model answers but the student's current topics cannot be read (no database in
// unit tests). Both roadmap endpoints must say "unavailable" (503), never show the unchecked model row and
// never pass the failure off as an empty list.
import '../lib/unit-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

let asked = 0;
// The model's answer is given in place of fetch, not by a local server: on Windows, Node can die while it
// closes fetch's sockets when the runner ends the process (libuv UV_HANDLE_CLOSING), after the test passed.
globalThis.fetch = async (url) => {
  const { pathname } = new URL(url);
  if (pathname.startsWith('/reco/')) asked += 1;
  return Response.json(pathname.startsWith('/reco/')
    ? { status: 'ok', fallback: null, neighbours: { k: 5 }, recommendations: [{ topic_id: 99, rank: 1, topic_name: 'Old topic', reason: 'x' }] }
    : { topics: [{ topic_id: 99, knowledge: 30, level: 'weak' }] });
};
const ml = await import('../../backend/src/controllers/mlController.js');

test('a failed catalogue lookup is a 503 for the student and the teacher', async () => {
  const res = { json: (b) => assert.fail(`answered ${JSON.stringify(b)}`) };
  for (const [name, call] of [['student', () => ml.getMyRecommendations({ user: { id: 1 }, query: { limit: '1' } }, res)],
    ['teacher', () => ml.getStudentRecommendations({ params: { studentId: '1' }, query: {} }, res)]]) {
    await assert.rejects(call, (e) => e.statusCode === 503 && /^Recommendations are unavailable/.test(e.message), name);
  }
  assert.equal(asked, 2, 'the model did answer');
});

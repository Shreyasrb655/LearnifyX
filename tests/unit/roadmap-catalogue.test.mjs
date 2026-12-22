// Phase 1 corrections: the model answers but the student's current topics cannot be read (no database in
// unit tests). Both roadmap endpoints must say "unavailable" (503), never show the unchecked model row and
// never pass the failure off as an empty list.
import '../lib/unit-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

let asked = 0;
const mlUp = http.createServer((req, res) => {
  if (req.url.startsWith('/reco/')) asked += 1;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(req.url.startsWith('/reco/')
    ? { status: 'ok', fallback: null, neighbours: { k: 5 }, recommendations: [{ topic_id: 99, rank: 1, topic_name: 'Old topic', reason: 'x' }] }
    : { topics: [{ topic_id: 99, knowledge: 30, level: 'weak' }] }));
});
await new Promise((r) => mlUp.listen(0, '127.0.0.1', r));
process.env.ML_SERVICE_URL = `http://127.0.0.1:${mlUp.address().port}`;
const ml = await import('../../backend/src/controllers/mlController.js');
test.after(() => { mlUp.closeAllConnections(); mlUp.close(); });

test('a failed catalogue lookup is a 503 for the student and the teacher', async () => {
  const res = { json: (b) => assert.fail(`answered ${JSON.stringify(b)}`) };
  for (const [name, call] of [['student', () => ml.getMyRecommendations({ user: { id: 1 }, query: { limit: '1' } }, res)],
    ['teacher', () => ml.getStudentRecommendations({ params: { studentId: '1' }, query: {} }, res)]]) {
    await assert.rejects(call, (e) => e.statusCode === 503 && /^Recommendations are unavailable/.test(e.message), name);
  }
  assert.equal(asked, 2, 'the model did answer');
});

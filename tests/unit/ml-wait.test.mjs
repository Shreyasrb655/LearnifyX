// personalise-fixes 5: the dashboard after the evaluation stayed on grey placeholders for 30+ s. On
// Render the ML service sleeps through a 30-minute evaluation; the API waited ML_SERVICE_TIMEOUT_MS
// (30 s) for it, the browser gave up at 25 s and retried the same slow call. Now the student's own
// knowledge and roadmap reads wait at most STUDENT_ML_WAIT_MS, well inside the browser's limit, then
// answer (the saved knowledge marked stale = "Updating...", or 503 = roadmap ordered by knowledge).
import '../lib/unit-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';

// An ML service that accepts the connection and never answers (asleep / waking up).
const sockets = new Set();
const hung = http.createServer(() => { /* never answers */ });
hung.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
await new Promise((r) => hung.listen(0, '127.0.0.1', r));
Object.assign(process.env, { ML_SERVICE_URL: `http://127.0.0.1:${hung.address().port}`, ML_SERVICE_TIMEOUT_MS: '30000' });

const { STUDENT_ML_WAIT_MS, mlRequest } = await import('../../backend/src/services/mlService.js');
const { ktStateOrFallback } = await import('../../backend/src/services/ktStateStore.js');
const ml = await import('../../backend/src/controllers/mlController.js');

const browserLimit = Number(fs.readFileSync(new URL('../../frontend/src/services/api.js', import.meta.url), 'utf8').match(/timeout:\s*(\d+)/)[1]);
const resOf = () => { const r = { body: null, json(b) { r.body = b; return r; } }; return r; };
const timed = async (fn) => { const t = Date.now(); let error = null; let value = null; try { value = await fn(); } catch (e) { error = e; } return { ms: Date.now() - t, error, value }; };

test.after(() => { for (const s of sockets) s.destroy(); hung.close(); });

test('student ML reads wait far less than the browser does', () => {
  assert.ok(STUDENT_ML_WAIT_MS <= 8000, `${STUDENT_ML_WAIT_MS} ms`);
  assert.ok(STUDENT_ML_WAIT_MS + 5000 < browserLimit, `API waits ${STUDENT_ML_WAIT_MS} ms, the browser ${browserLimit} ms`);
});

test('a hung ML service: knowledge falls back to the saved state (stale) within the wait', async () => {
  const r = await timed(() => ktStateOrFallback(1, () => mlRequest('/kt/student/1/state', { timeoutMs: STUDENT_ML_WAIT_MS }), async () => ({ topics: [], stale: true })));
  assert.equal(r.error, null);
  assert.equal(r.value.stale, true);
  assert.ok(r.ms < STUDENT_ML_WAIT_MS + 1500, `${r.ms} ms`);
});

test('a hung ML service: the dashboard endpoints answer within seconds, never hang', async () => {
  const req = { user: { id: 1 }, query: { limit: '10' } };
  const [kt, reco] = await Promise.all([timed(() => ml.getMyKtState(req, resOf())), timed(() => ml.getMyRecommendations(req, resOf()))]);
  for (const [name, r] of [['kt/me/state', kt], ['reco/me', reco]]) {
    assert.ok(r.ms < STUDENT_ML_WAIT_MS + 1500, `${name} took ${r.ms} ms`);
    // No database in unit tests, so no saved state: a 503 the dashboard shows at once (no browser retry).
    if (r.error) assert.equal(r.error.statusCode, 503, `${name}: ${r.error.message}`);
  }
});

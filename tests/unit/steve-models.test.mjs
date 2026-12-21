// personalise-fixes 6: Steve rested for every question on the live site. The model names were all
// still valid; the flash models answered 503 "high demand" or hung, and the chat profile retried the
// same busy model. Now the flash-lite models are in the list, a busy model is skipped at once, and each
// failure is logged with one clear reason.
import '../lib/unit-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.GEMINI_API_KEY = 'unit-test-key-not-real';
const S = await import('../../backend/src/services/steveService.js');

test('the model list has fallbacks that answered when the flash models were busy', () => {
  assert.equal(new Set(S.STEVE_MODELS).size, S.STEVE_MODELS.length);
  assert.ok(S.STEVE_MODELS.filter((m) => /-lite/.test(m)).length >= 2);
  assert.ok(S.STEVE_MODELS.findIndex((m) => /-lite/.test(m)) <= 1, 'a lite model comes second at the latest');
  assert.equal(S.STEVE_PROFILES.chat.retryOverloaded, false);
});

test('lite models get no thinking budget (they refuse 0 with 400 INVALID_ARGUMENT)', () => {
  assert.equal(S.generationConfigFor('gemini-3.5-flash-lite').thinkingConfig, undefined);
  assert.deepEqual(S.generationConfigFor('gemini-3.6-flash').thinkingConfig, { thinkingBudget: 0 });
});

test('every failure gets one clear reason, without the key', () => {
  const sdk = (status, text) => Object.assign(new Error(`[GoogleGenerativeAI Error]: Error fetching from https://x/models/m:generateContent?key=unit-test-key-not-real: [${status} ${text}] details`), { status });
  assert.equal(S.failureReason(sdk(503, 'Service Unavailable'), 8000), '503 high demand (overloaded)');
  assert.equal(S.failureReason(sdk(404, 'Not Found'), 8000), '404 model not found or retired');
  assert.equal(S.failureReason(sdk(429, 'Too Many Requests'), 8000), '429 quota used up (rate or daily limit)');
  assert.equal(S.failureReason(sdk(403, 'Forbidden'), 8000), '403 key refused or API not enabled');
  assert.equal(S.failureReason(Object.assign(new Error('API key not valid'), { status: 400 }), 8000), '400 key invalid');
  assert.equal(S.failureReason(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' }), 8000), 'timeout after 8000 ms');
  assert.equal(S.failureReason(new Error('This model is currently experiencing high demand.'), 8000), '503 high demand (overloaded)');
  assert.doesNotMatch(S.failureReason(new Error('odd failure with key=unit-test-key-not-real'), 8000), /unit-test-key-not-real/);
});

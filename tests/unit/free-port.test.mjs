// The test runner picks the ports of its servers one after the other, before any of them listens. The system may offer the
// same free port twice; then the API and the web server got one port, and the web server stopped (GitHub run 47, round 2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { freePort } from '../lib/services.mjs';

test('the runner never gives two of its servers the same port', async () => {
  const offers = [44597, 44597, 44597, 40001, 44597, 40001, 40002]; const offer = async () => offers.shift();
  assert.deepEqual([await freePort(offer), await freePort(offer), await freePort(offer)], [44597, 40001, 40002]);
  const real = await Promise.all(Array.from({ length: 20 }, () => freePort()));
  assert.equal(new Set(real).size, 20); assert.ok(real.every((p) => Number.isInteger(p) && p > 1023));
});

// The HTTP client of the API tests. Every request is logged (method, path, status) for the coverage gate.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { RUN_DIR } from './env.mjs';

export const REQUEST_LOG = path.join(RUN_DIR, 'requests.jsonl');

/**
 * api('GET', '/subjects', { token }) -> { status, json, text, headers, ms }. Paths are below /api.
 * Never retries and never throws on an error status.
 */
export async function api(method, route, { token, body, raw, headers = {}, cookie, base = process.env.TEST_API_URL } = {}) {
  const started = performance.now();
  const res = await fetch(`${base}/api${route}`, {
    method,
    headers: { ...(body !== undefined || raw !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* CSV or empty */ }
  fs.appendFileSync(REQUEST_LOG, `${JSON.stringify({ m: method, p: route.split('?')[0], s: res.status })}\n`);
  return { status: res.status, json, text, headers: res.headers, ms: performance.now() - started };
}

/** Asserts the status (and success flag) and returns data. */
export async function ok(method, route, opts = {}, status = [200, 201]) {
  const r = await api(method, route, opts);
  assert.ok([status].flat().includes(r.status), `${method} ${route}: expected ${status}, got ${r.status} ${r.text.slice(0, 400)}`);
  assert.equal(r.json?.success, true, `${method} ${route}: success is not true`);
  return r.json.data;
}

/** Asserts an error: right status, success false, a readable message, and no internals in it. */
export async function fails(method, route, opts, status, message) {
  const r = await api(method, route, opts);
  const what = `${method} ${route} ${opts?.body ? JSON.stringify(opts.body).slice(0, 160) : ''}`;
  assert.ok([status].flat().includes(r.status), `${what}: expected ${status}, got ${r.status} ${r.text.slice(0, 300)}`);
  assert.equal(r.json?.success, false, `${what}: success is not false`);
  assert.ok(typeof r.json.message === 'string' && r.json.message.length > 2, `${what}: no message`);
  assert.doesNotMatch(r.text, /ER_[A-Z_]+|SELECT |INSERT |node_modules|\bat .*\.js:\d+/, `${what}: the error shows internals`);
  if (message) assert.match(r.json.message, message instanceof RegExp ? message : new RegExp(message), what);
  return r.json;
}

/** Asserts an object has at least these keys, with these types: shape(x, { id: 'number', name: 'string?' }). */
export function shape(value, spec, where = 'response') {
  assert.ok(value && typeof value === 'object', `${where}: not an object`);
  for (const [k, t] of Object.entries(spec)) {
    const v = value[k];
    if (t.endsWith('?') && v === null) continue;
    const want = t.replace('?', '');
    const got = Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v;
    assert.equal(got, want, `${where}.${k}`);
    if (want === 'number') assert.ok(Number.isFinite(v), `${where}.${k} is ${v}`);
  }
  return value;
}

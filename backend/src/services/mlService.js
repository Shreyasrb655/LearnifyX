import { env } from '../config/environment.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Thin client for the internal Python ML service (ml-service/).
 * The browser never calls it directly; controllers call this after auth.
 */
export async function mlRequest(path, { method = 'GET', body, query, timeoutMs = env.ML_SERVICE_TIMEOUT_MS } = {}) {
  const url = new URL(env.ML_SERVICE_URL + path);
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }

  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (env.ML_SERVICE_TOKEN) headers['X-Internal-Token'] = env.ML_SERVICE_TOKEN;

  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const reason = error.name === 'TimeoutError' ? 'timed out' : 'is not reachable';
    if (env.IS_PRODUCTION) throw new ApiError(503, `The ML service ${reason}. It may be waking up; try again in a minute.`);
    throw new ApiError(503, `The ML service ${reason}. Start it with: cd ml-service; .venv\\Scripts\\python -m uvicorn app.main:app --port 8000`);
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // FastAPI puts its message in `detail`; pass 4xx through, hide 5xx internals.
    const detail = typeof data?.detail === 'string' ? data.detail : null;
    if (res.status >= 500) throw new ApiError(502, 'The ML service failed to handle the request.');
    throw new ApiError(res.status, detail || 'ML service request failed.');
  }
  return data;
}

// Phase 14: ML status for /api/health. Cached briefly so frequent health checks don't hammer
// (or keep awake) the ML service. Never throws; reports only status, never the URL or token.
let mlHealthCache = { at: 0, value: null };
export async function mlHealth({ timeoutMs = 4000, maxAgeMs = 30000 } = {}) {
  if (mlHealthCache.value && Date.now() - mlHealthCache.at < maxAgeMs) return mlHealthCache.value;
  const started = Date.now();
  let value;
  try {
    const res = await fetch(`${env.ML_SERVICE_URL}/health`, { signal: AbortSignal.timeout(timeoutMs) });
    const data = await res.json().catch(() => null);
    value = res.ok
      ? { ok: data?.status === 'ok', status: data?.status || 'unknown', database_ok: !!data?.database?.ok, latency_ms: Date.now() - started }
      : { ok: false, status: `http_${res.status}` };
  } catch (error) {
    value = { ok: false, status: error.name === 'TimeoutError' ? 'timeout (it may be waking up)' : 'unreachable' };
  }
  mlHealthCache = { at: Date.now(), value };
  return value;
}

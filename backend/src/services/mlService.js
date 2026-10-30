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

import { ApiError } from '../utils/ApiError.js';
import { mlRequest, STUDENT_ML_WAIT_MS } from './mlService.js';

// Opening the dashboard needs a student's knowledge state in several requests at once (knowledge, roadmap,
// lesson profile, Steve). Those that overlap share one ML call. Nothing is kept once the call has answered.
const inFlight = new Map(); // userId -> promise
const handingIn = new Map(); // userId -> hand-ins running now

const ask = (id, timeoutMs) => mlRequest(`/kt/student/${id}/state`, { timeoutMs });

/** One student's state from the ML service. Every caller keeps its own limit; the shared call runs to the longest. */
export function ktState(userId, { timeoutMs = STUDENT_ML_WAIT_MS } = {}) {
  const id = Number(userId);
  if (handingIn.has(id)) return ask(id, timeoutMs); // this may be read before or after the marks are saved: not for others
  let shared = inFlight.get(id);
  if (!shared) {
    shared = ask(id, Math.max(timeoutMs, STUDENT_ML_WAIT_MS)).finally(() => { if (inFlight.get(id) === shared) inFlight.delete(id); });
    inFlight.set(id, shared);
  }
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new ApiError(503, 'The ML service timed out.')), timeoutMs); });
  return Promise.race([shared, limit]).finally(() => clearTimeout(timer));
}

/** Runs a hand-in. A call that began before it ended is never joined afterwards: its state may lack the new answers. */
export async function duringHandIn(userId, fn) {
  const id = Number(userId);
  inFlight.delete(id);
  handingIn.set(id, (handingIn.get(id) ?? 0) + 1);
  try { return await fn(); } finally {
    const left = handingIn.get(id) - 1;
    if (left > 0) handingIn.set(id, left); else handingIn.delete(id);
  }
}

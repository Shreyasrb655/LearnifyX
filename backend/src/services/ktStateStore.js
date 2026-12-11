import pool from '../config/database.js';
import { KT_STRONG_FROM, KT_WEAK_BELOW } from './personalise/profileRules.js';
import { evaluationStartsOf } from './evaluationStarts.js';

// Final pass A3: while the ML service is asleep (Render free tier), a student's knowledge is the last
// state it returned (kt_state_cache), marked stale so pages say "updating...", with the evaluation's
// starting levels laid over it (they come from the database, so they are never out of date). "Not
// assessed" then only means there truly is no evidence. A student with no saved state yet but an
// accepted evaluation gets a state built from the evaluation alone.

const LEVELS = ['strong', 'developing', 'weak', 'unassessed'];
const bands = { weak_below: KT_WEAK_BELOW, strong_from: KT_STRONG_FROM };
const levelOf = (v) => (v >= KT_STRONG_FROM ? 'strong' : v >= KT_WEAK_BELOW ? 'developing' : 'weak');

export async function saveKtState(userId, state) {
  if (!state || !Array.isArray(state.topics)) return;
  const { stale, ...clean } = state;
  await pool.execute(
    'INSERT INTO kt_state_cache (user_id, state) VALUES (?, ?) ON DUPLICATE KEY UPDATE state = VALUES(state), updated_at = CURRENT_TIMESTAMP',
    [userId, JSON.stringify(clean)]);
}

/** Recomputes the summary fields from topics (weakest first, Not assessed last). */
export function finishState(state) {
  const topics = [...state.topics].sort((a, b) => (a.level === 'unassessed') - (b.level === 'unassessed') || a.knowledge - b.knowledge);
  const assessed = topics.filter((t) => t.level !== 'unassessed' && t.knowledge != null);
  return {
    ...state,
    topics,
    summary: Object.fromEntries(LEVELS.map((l) => [l, topics.filter((t) => t.level === l).length])),
    overall: { ...(state.overall ?? {}), knowledge: assessed.length ? Math.round((10 * assessed.reduce((n, t) => n + t.knowledge, 0)) / assessed.length) / 10 : null },
    to_strengthen: topics.filter((t) => t.level === 'weak'),
  };
}

/** The saved state (or one built from the evaluation) marked stale, or null when there is no evidence at all. */
export async function fallbackKtState(userId) {
  const [[row]] = await pool.execute('SELECT state, updated_at FROM kt_state_cache WHERE user_id = ?', [userId]);
  const starts = await evaluationStartsOf(userId);
  let state = row ? JSON.parse(row.state) : null;
  if (!state && !starts.size) return null;
  if (!state) state = { answers: 0, overall: { knowledge: null, level: null }, topics: [], bands };
  const topics = state.topics.map((t) => ({ ...t }));
  const missing = [...starts.keys()].filter((id) => !topics.some((t) => Number(t.topic_id) === id));
  if (missing.length) {
    const [named] = await pool.query(
      'SELECT t.id AS topic_id, t.name AS topic_name, s.id AS subject_id, s.name AS subject_name FROM topics t JOIN subjects s ON s.id = t.subject_id WHERE t.id IN (?)', [missing]);
    for (const n of named) topics.push({ ...n, answers: starts.get(Number(n.topic_id)).items });
  }
  for (const t of topics) {
    const st = starts.get(Number(t.topic_id));
    if (st) Object.assign(t, { knowledge: st.knowledge, level: st.level, source: 'evaluation' });
    else if (t.level !== 'unassessed' && t.knowledge != null) t.level = levelOf(t.knowledge);
  }
  return finishState({ ...state, bands: state.bands ?? bands, topics, stale: true, saved_at: row?.updated_at ?? null });
}

/** ML state via `fetch`; saved on success. If the ML service is down (502/503/timeout), the fallback. */
export async function ktStateOrFallback(userId, fetch) {
  try {
    const state = await fetch();
    saveKtState(userId, state).catch(() => {});
    return state;
  } catch (err) {
    if (![502, 503].includes(err?.statusCode)) throw err;
    const fallback = await fallbackKtState(userId).catch(() => null);
    if (!fallback) throw err;
    return fallback;
  }
}

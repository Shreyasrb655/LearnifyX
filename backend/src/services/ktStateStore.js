import pool from '../config/database.js';
import { KT_STRONG_FROM, KT_WEAK_BELOW } from './personalise/profileRules.js';
import { evaluationStartsFor } from './evaluationStarts.js';
import { averageOf } from '../utils/average.js';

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

/** Recomputes the summary fields from topics (weakest first, Not assessed last). The overall figure has four
 * decimals, as the ML service sends it: the page rounds it down once and takes the level from it. */
export function finishState(state) {
  const topics = [...state.topics].sort((a, b) => (a.level === 'unassessed') - (b.level === 'unassessed') || a.knowledge - b.knowledge);
  const assessed = topics.filter((t) => t.level !== 'unassessed' && t.knowledge != null);
  return {
    ...state,
    topics,
    summary: Object.fromEntries(LEVELS.map((l) => [l, topics.filter((t) => t.level === l).length])),
    overall: { ...(state.overall ?? {}), knowledge: averageOf(assessed.map((t) => t.knowledge), 4) },
    to_strengthen: topics.filter((t) => t.level === 'weak'),
  };
}

/** Map(userId -> the saved state, or one built from the evaluation, marked stale). Nobody without any evidence. */
export async function fallbackKtStates(userIds) {
  const out = new Map();
  if (!userIds.length) return out;
  const [rows] = await pool.query('SELECT user_id, state, updated_at FROM kt_state_cache WHERE user_id IN (?)', [userIds]);
  const saved = new Map(rows.map((r) => [Number(r.user_id), r]));
  const startsOf = await evaluationStartsFor(userIds);
  const names = new Map(); // topics on the evaluation that a saved state does not list yet
  const found = userIds.map(Number).filter((id) => saved.has(id) || startsOf.has(id)).map((id) => {
    const row = saved.get(id);
    const starts = startsOf.get(id) ?? new Map();
    const state = row ? JSON.parse(row.state) : { answers: 0, overall: { knowledge: null, level: null }, topics: [], bands };
    const missing = [...starts.keys()].filter((t) => !state.topics.some((x) => Number(x.topic_id) === t));
    for (const t of missing) names.set(t, null);
    return { id, row, starts, state, missing };
  });
  if (names.size) {
    const [named] = await pool.query(
      'SELECT t.id AS topic_id, t.name AS topic_name, s.id AS subject_id, s.name AS subject_name FROM topics t JOIN subjects s ON s.id = t.subject_id WHERE t.id IN (?)', [[...names.keys()]]);
    for (const n of named) names.set(Number(n.topic_id), n);
  }
  for (const { id, row, starts, state, missing } of found) {
    const topics = state.topics.map((t) => ({ ...t }));
    for (const t of missing) if (names.get(t)) topics.push({ ...names.get(t), answers: starts.get(t).items });
    for (const t of topics) {
      const st = starts.get(Number(t.topic_id));
      if (st) Object.assign(t, { knowledge: st.knowledge, level: st.level, source: 'evaluation' });
      else if (t.level !== 'unassessed' && t.knowledge != null) t.level = levelOf(t.knowledge);
    }
    out.set(id, finishState({ ...state, bands: state.bands ?? bands, topics, stale: true, saved_at: row?.updated_at ?? null }));
  }
  return out;
}

/** The same for one student, or null when there is no evidence at all. */
export const fallbackKtState = async (userId) => (await fallbackKtStates([userId])).get(Number(userId)) ?? null;

/** ML state via `fetch`; saved on success. If the ML service is down (502/503/timeout), the fallback. */
export async function ktStateOrFallback(userId, fetch, fallback = fallbackKtState) {
  try {
    const state = await fetch();
    saveKtState(userId, state).catch(() => {});
    return state;
  } catch (err) {
    if (![502, 503].includes(err?.statusCode)) throw err;
    const saved = await fallback(userId).catch(() => null);
    if (!saved) throw err;
    return saved;
  }
}

// Final pass B10: the teacher's cohort pages (Monitoring > Overview / Students) too. The last cohort
// answers the ML service gave are kept in kt_state_cache under reserved ids <= 0 (no student has one):
//   0 / -1: KT cohort with / without synthetic students, -2 / -3: at-risk cohort with / without.
export const COHORT_SLOT = { kt: (synthetic) => (synthetic ? 0 : -1), risk: (synthetic) => (synthetic ? -2 : -3) };
const savedRefs = new Map();
export async function saveCohort(slot, data) {
  if (!data || savedRefs.get(slot) === data) return; // the same in-memory answer is saved once
  savedRefs.set(slot, data);
  await pool.execute(
    'INSERT INTO kt_state_cache (user_id, state) VALUES (?, ?) ON DUPLICATE KEY UPDATE state = VALUES(state), updated_at = CURRENT_TIMESTAMP',
    [slot, JSON.stringify(data)]);
}
export async function loadCohort(slot) {
  const [[row]] = await pool.execute('SELECT state, updated_at FROM kt_state_cache WHERE user_id = ?', [slot]);
  return row ? { data: JSON.parse(row.state), saved_at: row.updated_at } : null;
}

/** The teacher's list while the ML service sleeps: a row from each student's own saved state, the one their pages
 * show then, so the list and the student's page agree. Students with neither a state nor an evaluation are left out. */
export async function savedCohortRows(userIds) {
  const states = await fallbackKtStates(userIds);
  return new Map([...states].map(([id, s]) => [id, {
    id, overall: s.overall, summary: s.summary,
    weakest: s.to_strengthen.slice(0, 3).map(({ topic_id, topic_name, knowledge }) => ({ topic_id, topic_name, knowledge })),
  }]));
}

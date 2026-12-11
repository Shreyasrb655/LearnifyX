// Decision #5 (11 Dec 2026): a student registered less than 7 days ago shows "Too new to tell"
// instead of a risk level, on every screen. The at-risk model itself is unchanged: its prediction
// is only replaced for display (and left out of the at-risk counts, which count these students
// separately as "too new").
import pool from '../config/database.js';

export const TOO_NEW_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export const isTooNew = (createdAt, now = Date.now()) =>
  createdAt != null && now - new Date(createdAt).getTime() < TOO_NEW_DAYS * DAY_MS;

/** What every screen gets in place of a risk prediction for a too-new student. */
export const tooNewRisk = (createdAt) => ({
  too_new: true,
  level: 'too_new',
  at_risk: false,
  probability: null,
  top_factors: [],
  factors: [],
  label: null,
  registered_at: createdAt ?? null,
  too_new_days: TOO_NEW_DAYS,
});

/** Map of user id -> created_at for the given ids that registered less than 7 days ago. */
export async function tooNewIds(ids) {
  if (!ids.length) return new Map();
  const cutoff = new Date(Date.now() - TOO_NEW_DAYS * DAY_MS);
  const [rows] = await pool.query('SELECT id, created_at FROM users WHERE id IN (?) AND created_at > ?', [ids, cutoff]);
  return new Map(rows.map((r) => [Number(r.id), r.created_at]));
}

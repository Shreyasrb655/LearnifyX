import pool from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';

// ---------- tunables ----------

export const XP = {
  EVALUATION: 50, // first completed evaluation only; retakes still update mastery but pay 0
  TOPIC_TEST_BASE: 10, // first completed test on a topic
};
// Bonus for a topic-test score: 0-10. Retakes earn only the rise in this bonus over the previous best.
const scoreBonus = (pct) => (pct == null ? 0 : Math.round(pct / 10));

export const BADGES = [
  { key: 'first_evaluation', name: 'First Steps', description: 'Complete your first evaluation test' },
  { key: 'first_strong', name: 'Topic Mastered', description: 'Reach Strong mastery in a topic' },
  { key: 'three_strong', name: 'Triple Threat', description: 'Reach Strong mastery in 3 topics' },
  { key: 'perfect_score', name: 'Perfectionist', description: 'Score 100% on a topic test' },
  { key: 'streak_3', name: 'On a Roll', description: 'Complete a test 3 days in a row' },
];

// Steve skins unlock at total_xp thresholds; the frontend owns how each looks.
export const STEVE_SKINS = [
  { key: 'default', name: 'Sage Steve', xp_required: 0 },
  { key: 'ocean', name: 'Ocean Steve', xp_required: 100 },
  { key: 'ember', name: 'Ember Steve', xp_required: 250 },
  { key: 'violet', name: 'Violet Steve', xp_required: 500 },
  { key: 'gold', name: 'Golden Steve', xp_required: 1000 },
];

// ---------- awarding ----------

/**
 * XP for one graded attempt. topics: [{ score, skipped, prev_best_topic_test_score }] from submitAttempt.
 * evaluationsCompleted counts completed evaluations including this one.
 */
export function xpForAttempt(kind, topics, { evaluationsCompleted = 1 } = {}) {
  if (kind === 'evaluation') return evaluationsCompleted === 1 ? XP.EVALUATION : 0;
  const t = topics.find((x) => !x.skipped);
  if (!t) return 0;
  const prevBest = t.prev_best_topic_test_score;
  if (prevBest == null) return XP.TOPIC_TEST_BASE + scoreBonus(t.score);
  return Math.max(0, scoreBonus(t.score) - scoreBonus(prevBest));
}

/**
 * Award XP, advance the daily streak and grant any newly met badges for a completed attempt.
 * Runs inside submitAttempt's transaction. Returns { xp_awarded, total_xp, current_streak, newly_earned_badges }.
 */
export async function awardForAttempt(conn, userId, { kind, overallPct, topics }) {
  await conn.execute('INSERT IGNORE INTO user_rewards (user_id) VALUES (?)', [userId]);
  const [[r]] = await conn.execute(
    `SELECT total_xp, current_streak, longest_streak,
            DATEDIFF(CURDATE(), last_active_date) AS days_since
     FROM user_rewards WHERE user_id = ? FOR UPDATE`,
    [userId]
  );

  const [[{ evaluations }]] = await conn.execute(
    "SELECT COUNT(*) AS evaluations FROM assessment_attempts WHERE user_id = ? AND kind = 'evaluation' AND status = 'completed'",
    [userId]
  );
  const xpAwarded = xpForAttempt(kind, topics, { evaluationsCompleted: Number(evaluations) });
  // Same day: unchanged. Yesterday: +1. Older or never: restart at 1.
  const daysSince = r.days_since == null ? null : Number(r.days_since);
  const streak = daysSince === 0 ? r.current_streak : daysSince === 1 ? r.current_streak + 1 : 1;
  const longest = Math.max(r.longest_streak, streak);
  const totalXp = r.total_xp + xpAwarded;

  await conn.execute(
    `UPDATE user_rewards
     SET total_xp = ?, current_streak = ?, longest_streak = ?, last_active_date = CURDATE()
     WHERE user_id = ?`,
    [totalXp, streak, longest, userId]
  );

  const [[{ strong }]] = await conn.execute(
    "SELECT COUNT(*) AS strong FROM topic_mastery WHERE user_id = ? AND state = 'strong'", [userId]
  );
  const met = {
    first_evaluation: kind === 'evaluation',
    first_strong: Number(strong) >= 1,
    three_strong: Number(strong) >= 3,
    perfect_score: kind === 'topic' && Number(overallPct) >= 100,
    streak_3: streak >= 3,
  };
  const newlyEarned = [];
  for (const badge of BADGES) {
    if (!met[badge.key]) continue;
    const [res] = await conn.execute('INSERT IGNORE INTO user_badges (user_id, badge_key) VALUES (?, ?)', [userId, badge.key]);
    if (res.affectedRows === 1) newlyEarned.push(badge);
  }

  return { xp_awarded: xpAwarded, total_xp: totalXp, current_streak: streak, newly_earned_badges: newlyEarned };
}

// ---------- reading / skins ----------

export async function getRewards(userId) {
  const [[r]] = await pool.execute(
    `SELECT total_xp, current_streak, longest_streak, last_active_date, selected_koji_skin,
            DATEDIFF(CURDATE(), last_active_date) AS days_since
     FROM user_rewards WHERE user_id = ?`,
    [userId]
  );
  const [earned] = await pool.execute('SELECT badge_key, earned_at FROM user_badges WHERE user_id = ?', [userId]);
  const earnedAt = new Map(earned.map((b) => [b.badge_key, b.earned_at]));

  const totalXp = r?.total_xp ?? 0;
  const selected = r?.selected_koji_skin ?? 'default';
  // A streak whose last day is before yesterday is already broken; show 0 rather than the stale count.
  const streak = r && r.days_since != null && Number(r.days_since) <= 1 ? r.current_streak : 0;

  return {
    total_xp: totalXp,
    current_streak: streak,
    longest_streak: r?.longest_streak ?? 0,
    last_active_date: r?.last_active_date ?? null,
    badges: BADGES.map((b) => ({ ...b, earned: earnedAt.has(b.key), earned_at: earnedAt.get(b.key) ?? null })),
    skins: STEVE_SKINS.map((s) => ({ ...s, unlocked: totalXp >= s.xp_required, selected: s.key === selected })),
    selected_skin: selected,
  };
}

export async function selectSkin(userId, skinKey) {
  const skin = STEVE_SKINS.find((s) => s.key === skinKey);
  if (!skin) throw ApiError.badRequest(`Unknown Steve skin "${skinKey}"`);
  const [[r]] = await pool.execute('SELECT total_xp FROM user_rewards WHERE user_id = ?', [userId]);
  if ((r?.total_xp ?? 0) < skin.xp_required) {
    throw ApiError.forbidden(`${skin.name} unlocks at ${skin.xp_required} XP`);
  }
  await pool.execute(
    `INSERT INTO user_rewards (user_id, selected_koji_skin) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE selected_koji_skin = VALUES(selected_koji_skin)`,
    [userId, skin.key]
  );
  return getRewards(userId);
}

export const rewardService = { awardForAttempt, getRewards, selectSkin, xpForAttempt };

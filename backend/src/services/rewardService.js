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
  // Earned through the 7-day streak quest, not checked directly.
  { key: 'streak_7', name: 'Week Warrior', description: 'Keep a 7-day streak' },
];

// ---------- levels ----------

// XP needed to reach each level. Levels 1-6 sit exactly on the skin thresholds, so every level from 2 to 6
// unlocks a Steve skin. After that each step is 250 XP bigger than the last: 2750, 4000, 5500, 7250...
const LEVEL_XP = [0, 100, 250, 500, 1000, 1750];

/** Total XP needed to reach `level` (1-based; level 1 is 0 XP). */
export function levelThreshold(level) {
  if (level <= LEVEL_XP.length) return LEVEL_XP[Math.max(1, level) - 1];
  let xp = LEVEL_XP[LEVEL_XP.length - 1];
  let step = 750;
  for (let l = LEVEL_XP.length + 1; l <= level; l++) {
    step += 250;
    xp += step;
  }
  return xp;
}

export function levelFor(totalXp) {
  let level = 1;
  while (totalXp >= levelThreshold(level + 1)) level++;
  return level;
}

/** { level, level_xp, next_level_xp, xp_into_level, xp_to_next, progress_pct } for a total. */
export function levelInfo(totalXp) {
  const level = levelFor(totalXp);
  const floor = levelThreshold(level);
  const next = levelThreshold(level + 1);
  return {
    level,
    level_xp: floor,
    next_level_xp: next,
    xp_into_level: totalXp - floor,
    xp_to_next: next - totalXp,
    progress_pct: Math.round(((totalXp - floor) / (next - floor)) * 100),
  };
}

// Steve skins: six character designs that unlock at total_xp thresholds. The server owns the gate;
// how each one looks (and its picker label) lives in frontend/src/components/steve/steveSkins.js,
// which uses the same keys. 'default' is the Steve book-sprite (kept as the key so existing rows still match).
// Skin n unlocks at level n, so the XP thresholds are the level curve's: 0/100/250/500/1000/1750.
export const STEVE_SKINS = [
  ['default', 'Steve'], ['byte', 'Byte'], ['pip', 'Pip'], ['sage', 'Sage'], ['nova', 'Nova'], ['ember', 'Ember'],
].map(([key, name], i) => ({ key, name, level_required: i + 1, xp_required: levelThreshold(i + 1) }));

// ---------- quests ----------

const PASS_PCT = 50; // a topic test "passes" from the Developing band up

// Each quest's progress is derived live from existing data (questMetrics); user_quests only records
// completion so the reward is paid once. None of them measure XP, so quest XP can never complete
// another quest: the award chain is a single pass by construction.
export const QUESTS = [
  { key: 'tests_5', name: 'Warm-up', description: 'Complete 5 topic tests', metric: 'topic_tests', target: 5, xp: 40 },
  { key: 'pass_5', name: 'Pass Master', description: `Pass 5 topic tests (${PASS_PCT}% or more)`, metric: 'topic_passes', target: 5, xp: 60 },
  { key: 'perfect_1', name: 'Flawless', description: 'Score 100% on a topic test', metric: 'perfect_tests', target: 1, xp: 30 },
  { key: 'master_3', name: 'Triple Mastery', description: 'Master 3 topics (Strong in a topic test)', metric: 'strong_topics', target: 3, xp: 100 },
  { key: 'streak_7', name: 'Week Warrior', description: 'Keep a 7-day streak', metric: 'longest_streak', target: 7, xp: 100, badge: 'streak_7' },
];

async function questMetrics(conn, userId) {
  const [[m]] = await conn.execute(
    `SELECT
       (SELECT COUNT(*) FROM assessment_attempts WHERE user_id = ? AND kind = 'topic' AND status = 'completed') AS topic_tests,
       (SELECT COUNT(*) FROM assessment_attempts WHERE user_id = ? AND kind = 'topic' AND status = 'completed' AND score_pct >= ?) AS topic_passes,
       (SELECT COUNT(*) FROM assessment_attempts WHERE user_id = ? AND kind = 'topic' AND status = 'completed' AND score_pct >= 100) AS perfect_tests,
       (SELECT COUNT(*) FROM topic_mastery WHERE user_id = ? AND state = 'strong') AS strong_topics,
       (SELECT COALESCE(MAX(longest_streak), 0) FROM user_rewards WHERE user_id = ?) AS longest_streak`,
    [userId, userId, PASS_PCT, userId, userId, userId]
  );
  return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Number(v)]));
}

// What the client sees of a quest (the metric name is internal).
const publicQuest = (q) => ({ key: q.key, name: q.name, description: q.description, target: q.target, xp: q.xp, badge: q.badge ?? null });


// The skin to show: the stored one if it still exists and is unlocked, else Steve. Covers the retired
// colour skins (ocean, violet, gold) and an Ember picked under the old, lower threshold.
function effectiveSkin(stored, totalXp) {
  const skin = STEVE_SKINS.find((s) => s.key === stored);
  return skin && totalXp >= skin.xp_required ? skin.key : 'default';
}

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
 * Award XP, advance the daily streak, grant newly met badges, then complete any quests now met
 * (once each, paying their XP and badge). Runs inside submitAttempt's transaction. Returns
 * { xp_awarded, quest_xp, total_xp, current_streak, newly_earned_badges, newly_completed_quests,
 *   level, level_before, level_up, newly_unlocked_skins }: everything the unlock reveals need.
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

  // Quests: one pass over the catalog after the test's own XP, streak and badges are in.
  const metrics = await questMetrics(conn, userId);
  const newlyCompleted = [];
  let questXp = 0;
  for (const quest of QUESTS) {
    if (metrics[quest.metric] < quest.target) continue;
    const [res] = await conn.execute('INSERT IGNORE INTO user_quests (user_id, quest_key) VALUES (?, ?)', [userId, quest.key]);
    if (res.affectedRows !== 1) continue; // already completed and paid
    questXp += quest.xp;
    newlyCompleted.push(publicQuest(quest));
    if (quest.badge) {
      const [b] = await conn.execute('INSERT IGNORE INTO user_badges (user_id, badge_key) VALUES (?, ?)', [userId, quest.badge]);
      if (b.affectedRows === 1) newlyEarned.push(BADGES.find((x) => x.key === quest.badge));
    }
  }
  const finalXp = totalXp + questXp;
  if (questXp) await conn.execute('UPDATE user_rewards SET total_xp = ? WHERE user_id = ?', [finalXp, userId]);

  const levelBefore = levelFor(r.total_xp);
  const level = levelInfo(finalXp);
  return {
    xp_awarded: xpAwarded,
    quest_xp: questXp,
    total_xp: finalXp,
    current_streak: streak,
    newly_earned_badges: newlyEarned,
    newly_completed_quests: newlyCompleted,
    level,
    level_before: levelBefore,
    level_up: level.level > levelBefore ? level.level : null,
    newly_unlocked_skins: STEVE_SKINS.filter((s) => r.total_xp < s.xp_required && finalXp >= s.xp_required),
  };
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
  const [done] = await pool.execute('SELECT quest_key, completed_at FROM user_quests WHERE user_id = ?', [userId]);
  const completedAt = new Map(done.map((q) => [q.quest_key, q.completed_at]));
  const metrics = await questMetrics(pool, userId);

  const totalXp = r?.total_xp ?? 0;
  const selected = effectiveSkin(r?.selected_koji_skin, totalXp);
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
    level: levelInfo(totalXp),
    // The track the XP journey draws: at least 8 levels, and always two past the current one.
    level_curve: Array.from({ length: Math.max(8, levelFor(totalXp) + 2) }, (_, i) => ({
      level: i + 1,
      xp: levelThreshold(i + 1),
      skin: STEVE_SKINS.find((s) => s.level_required === i + 1)?.key ?? null,
    })),
    quests: QUESTS.map((q) => ({
      ...publicQuest(q),
      progress: Math.min(metrics[q.metric], q.target),
      completed: completedAt.has(q.key),
      completed_at: completedAt.get(q.key) ?? null,
    })),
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

export const rewardService = { awardForAttempt, getRewards, selectSkin, xpForAttempt, levelFor, levelInfo, levelThreshold };

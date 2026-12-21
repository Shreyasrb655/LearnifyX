// personalise-fixes 1 + 2: the one place the dashboard words a topic's level (today's lesson, Up next,
// the full roadmap, the subject path). The words always match the topic's real level, with the same
// cuts as the server: Weak < 62 (inside it: < 45 basics, 45-61 has the basics), Developing, Strong >= 80.
// Pure (no React), so tests/unit/topic-reason.test.mjs checks every string against every level.

export const WEAK_BELOW = 62;
export const STRONG_FROM = 80;
export const GUIDED_FROM = 45; // backend/src/services/personalise/profileRules.js KT_GUIDED_FROM

const floor = (v) => Math.floor(Number(v));

/** 'unassessed' | 'weak' | 'developing' | 'strong' from a topic's level + knowledge (knowledge wins). */
export function topicLevel(t) {
  const k = t?.knowledge;
  if (t?.level === 'unassessed' || k == null || !Number.isFinite(Number(k))) return 'unassessed';
  return k >= STRONG_FROM ? 'strong' : k >= WEAK_BELOW ? 'developing' : 'weak';
}

/** Inside Weak: 'basics' (< 45) or 'guided' (45-61); null otherwise. */
export const weakTier = (t) => (topicLevel(t) !== 'weak' ? null : t.knowledge >= GUIDED_FROM ? 'guided' : 'basics');

/** { short, reason } for a topic, worded by its real level. */
export function topicReason(t) {
  const level = topicLevel(t);
  const k = level === 'unassessed' ? null : floor(t.knowledge);
  if (level === 'unassessed') return { level, short: 'Not assessed yet', reason: 'Not assessed yet: Steve starts this topic from the beginning.' };
  if (level === 'weak' && weakTier(t) === 'basics') return { level, short: 'Weak · start with the basics', reason: `Knowledge ${k} (Weak): Steve shows each worked example in full first.` };
  if (level === 'weak') return { level, short: "Weak · you've got the basics", reason: `Knowledge ${k} (Weak): you have the basics, so Steve starts each example and you finish it.` };
  if (level === 'developing') return { level, short: 'Still developing', reason: `Knowledge ${k} (Developing): a little more practice makes it strong.` };
  return { level, short: 'Already strong', reason: `Knowledge ${k} (Strong): a quick practice keeps it strong.` };
}

// The ML roadmap's own level sentences, replaced by ours so the two can never disagree.
const ML_LEVEL_TAIL = / ?(It is (one of your weak topics|still developing|not assessed yet|already strong)\.|Your starting level here is \w+, from your evaluation test\.)\s*$/;
// ML rows with no similar-learner data (old and new wording): the level wording alone says it better.
const ML_NO_DATA = /^(One of your weakest topics; learners like you have not reached it yet\.|Your weakest topic; similar learners have no data on it yet\.|Learners like you have not reached it yet\.|Similar learners have no data on it yet\.)$/;

/**
 * A roadmap row's reason: the similar-learner lead from the ML roadmap (if it has one), then the
 * level sentence. A row with no similar-learner data gets the level wording only.
 */
export function roadmapReason(t, mlReason, { fallback = false } = {}) {
  const own = topicReason(t);
  const lead = String(mlReason ?? '').replace(ML_LEVEL_TAIL, '').trim();
  if (fallback || !t.practised_by || !lead || ML_NO_DATA.test(lead)) return own.reason;
  return `${lead} ${own.reason}`;
}

/**
 * One short line for a roadmap topic: "7 of 12 similar learners · +5 pts", or (no similar-learner data)
 * its level in words: "Not assessed yet", "Weak · start with the basics", "Still developing".
 */
export function shortWhy(r, fallback) {
  if (fallback || !r.practised_by) return topicReason(r).short;
  const gain = r.mean_gain != null && r.mean_gain > 0 ? ` · +${Math.round(r.mean_gain)} pts` : '';
  return `${r.practised_by} of ${r.k} similar learners${gain}`;
}

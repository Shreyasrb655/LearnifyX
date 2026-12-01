/**
 * Phase 10 type -> video mapping and scoring. Pure functions (no DB), so the ranking can be tested
 * and explained line by line:
 *
 *   score = type match      +3 for the type's first-choice kind, +2 for its second choice
 *         + level match     +2 exact level, +0.5 one level away
 *         + shorter first   Struggling / Rushing only: up to +1 (shorter is higher), plus +1 when
 *                           under the type's length cap (Struggling < 10 min, Rushing < 6 min),
 *                           -1 when over it
 *         + KNN boost       +1 per similar learner (existing KNN neighbours) who marked it helpful (max +3),
 *                           -0.5 per neighbour who marked it not helpful
 *         - penalty         -6 if this student marked it not helpful, -2.5 if already watched
 */

export const TYPE_RULES = {
  struggling: { kinds: ['explainer', 'recap'], level: 'basic', maxSec: 600, shortFirst: true },
  rushing: { kinds: ['recap'], level: 'basic', maxSec: 360, shortFirst: true },
  disengaged: { kinds: ['motivation', 'recap'], level: 'basic' },
  developing: { kinds: ['worked_example'], level: 'intermediate' },
  strong: { kinds: ['deep_dive'], level: 'advanced' },
};

export const TYPE_LABEL = { struggling: 'Struggling', rushing: 'Rushing', disengaged: 'Disengaged', developing: 'Developing', strong: 'Strong' };

const LEVELS = ['basic', 'intermediate', 'advanced'];
const SHORT_SPAN_SEC = 1800;

/** Does this video fit the type's kinds (and length cap)? Used to decide when to ask YouTube for more. */
export function matchesType(v, type) {
  const r = TYPE_RULES[type];
  if (!r || !r.kinds.includes(v.kind)) return false;
  return !r.maxSec || (v.duration_sec != null && v.duration_sec < r.maxSec);
}

/**
 * Score one video for a learner type.
 * mine = { helpful: 1|0|null, watched: bool } for this student; knn = { helpful, notHelpful } neighbour counts.
 */
export function scoreVideo(v, type, { mine, knn } = {}) {
  const r = TYPE_RULES[type] || TYPE_RULES.developing;
  const parts = {};
  const ki = r.kinds.indexOf(v.kind);
  parts.type = ki === 0 ? 3 : ki === 1 ? 2 : 0;
  const dl = Math.abs(LEVELS.indexOf(v.level) - LEVELS.indexOf(r.level));
  parts.level = dl === 0 ? 2 : dl === 1 ? 0.5 : 0;
  parts.length = 0;
  if (r.shortFirst && v.duration_sec != null) {
    parts.length += 1 - Math.min(v.duration_sec, SHORT_SPAN_SEC) / SHORT_SPAN_SEC;
    if (r.maxSec) parts.length += v.duration_sec < r.maxSec ? 1 : -1;
  }
  parts.knn = knn ? Math.min(3, knn.helpful || 0) - 0.5 * (knn.notHelpful || 0) : 0;
  parts.penalty = 0;
  if (mine?.helpful === 0) parts.penalty -= 6;
  if (mine?.watched) parts.penalty -= 2.5;
  const score = Object.values(parts).reduce((a, b) => a + b, 0);
  return { score: Math.round(score * 100) / 100, parts };
}

/**
 * Rank videos for a type. feedback: Map videoId -> {helpful, watched}; knn: Map videoId -> {helpful, notHelpful}.
 * Ties: curated before YouTube, then shorter for Struggling/Rushing, then id.
 */
export function rankVideos(videos, type, { feedback = new Map(), knn = new Map() } = {}) {
  const r = TYPE_RULES[type] || TYPE_RULES.developing;
  return videos
    .map((v) => ({ ...v, ...scoreVideo(v, type, { mine: feedback.get(v.id), knn: knn.get(v.id) }) }))
    .sort((a, b) => b.score - a.score
      || (a.source === 'curated' ? 0 : 1) - (b.source === 'curated' ? 0 : 1)
      || (r.shortFirst ? (a.duration_sec ?? 1e9) - (b.duration_sec ?? 1e9) : 0)
      || a.id - b.id);
}

const KIND_PHRASE = {
  explainer: () => 'explains the basics step by step',
  worked_example: () => 'walks through a worked example',
  deep_dive: () => 'goes deeper than the lesson',
  recap: (v) => `is a quick ${Math.max(1, Math.round((v.duration_sec || 60) / 60))}-minute recap`,
  motivation: () => "shows why it matters",
};

const TYPE_OPENER = {
  struggling: (t) => `${t} looks tough right now`,
  rushing: (t) => `You went fast on the last ${t} test`,
  disengaged: (t) => `It's been a while since you opened ${t}`,
  developing: (t) => `You're Developing in ${t}`,
  strong: (t) => `You're Strong in ${t}`,
};

/** "You're Developing in Normalization - this walks through a worked example. 3 of 7 similar learners found it helpful." */
export function whyLine(v, type, topicName, { knn, neighbours = 0 } = {}) {
  const opener = (TYPE_OPENER[type] || TYPE_OPENER.developing)(topicName);
  const phrase = (KIND_PHRASE[v.kind] || KIND_PHRASE.explainer)(v);
  let line = `${opener} - this ${phrase}.`;
  if (knn?.helpful > 0 && neighbours > 0) line += ` ${knn.helpful} of ${neighbours} similar learners found it helpful.`;
  return line;
}

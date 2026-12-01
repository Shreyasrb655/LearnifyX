/**
 * Phase 12 video ranking. Driven by the student's CURRENT Phase 11 approach for the topic
 * (approach_choices, via personaliseService.currentApproach); there is no separate rules system here.
 * Pure functions (no DB), so the ranking can be tested and explained line by line:
 *
 *   score = misconception  +20 when the video targets a misconception that fired for this student on
 *                          this topic (so it ranks first), unless they marked it not helpful
 *         + kind match     +3 for the approach's first-choice kind, +2 for its second choice
 *         + level match    +2 exact level, +0.5 one level away
 *         + length         approaches with a length cap: +1 under the cap, -1 over it,
 *                          plus up to +1 for shorter (shortFirst)
 *         + KNN boost      +1 per similar learner (existing KNN neighbours) who marked it helpful (max +3),
 *                          -0.5 per neighbour who marked it not helpful
 *         - penalty        -6 if this student marked it not helpful, -2.5 if already watched
 */

export const APPROACH_RULES = {
  worked_example: { kinds: ['explainer', 'worked_example'], level: 'basic', maxSec: 600, shortFirst: true },
  discovery: { kinds: ['worked_example', 'explainer'], level: 'intermediate' },
  problem_first: { kinds: ['deep_dive'], level: 'advanced' },
  story: { kinds: ['motivation'], level: 'basic', maxSec: 480, shortFirst: true },
  recap_drill: { kinds: ['recap'], level: 'basic', maxSec: 360, shortFirst: true },
};

export const APPROACH_LABEL = {
  worked_example: 'Worked examples',
  discovery: 'Discovery',
  problem_first: 'Problem first',
  story: 'Story',
  recap_drill: 'Recap and drill',
};

export const MISCONCEPTION_BOOST = 20;
const LEVELS = ['basic', 'intermediate', 'advanced'];
const SHORT_SPAN_SEC = 1800;

const rulesFor = (approach) => APPROACH_RULES[approach] || APPROACH_RULES.discovery;

/** Does this video suit the approach (kind and length cap)? Used to decide when to ask YouTube for more. */
export function suits(v, approach) {
  const r = rulesFor(approach);
  if (!r.kinds.includes(v.kind)) return false;
  return !r.maxSec || (v.duration_sec != null && v.duration_sec < r.maxSec);
}

/**
 * Score one video.
 * mine = { helpful: 1|0|null, watched: bool }; knn = { helpful, notHelpful } neighbour counts;
 * fired = Set of misconception ids that fired for this student on this topic.
 */
export function scoreVideo(v, approach, { mine, knn, fired } = {}) {
  const r = rulesFor(approach);
  const parts = {};
  parts.misconception = v.misconception_id && fired?.has(v.misconception_id) && mine?.helpful !== 0 ? MISCONCEPTION_BOOST : 0;
  const ki = r.kinds.indexOf(v.kind);
  parts.kind = ki === 0 ? 3 : ki === 1 ? 2 : 0;
  const dl = Math.abs(LEVELS.indexOf(v.level) - LEVELS.indexOf(r.level));
  parts.level = dl === 0 ? 2 : dl === 1 ? 0.5 : 0;
  parts.length = 0;
  if (r.maxSec && v.duration_sec != null) parts.length += v.duration_sec < r.maxSec ? 1 : -1;
  if (r.shortFirst && v.duration_sec != null) parts.length += 1 - Math.min(v.duration_sec, SHORT_SPAN_SEC) / SHORT_SPAN_SEC;
  parts.knn = knn ? Math.min(3, knn.helpful || 0) - 0.5 * (knn.notHelpful || 0) : 0;
  parts.penalty = 0;
  if (mine?.helpful === 0) parts.penalty -= 6;
  if (mine?.watched) parts.penalty -= 2.5;
  const score = Object.values(parts).reduce((a, b) => a + b, 0);
  return { score: Math.round(score * 100) / 100, parts };
}

/**
 * Rank videos for an approach. feedback: Map videoId -> {helpful, watched}; knn: Map videoId -> {helpful, notHelpful}.
 * Ties: catalogue (curated/admin) before YouTube, then shorter for short-first approaches, then id.
 */
export function rankVideos(videos, approach, { feedback = new Map(), knn = new Map(), fired = new Set() } = {}) {
  const r = rulesFor(approach);
  const yt = (v) => (v.source === 'youtube' ? 1 : 0);
  return videos
    .map((v) => ({ ...v, ...scoreVideo(v, approach, { mine: feedback.get(v.id), knn: knn.get(v.id), fired }) }))
    .sort((a, b) => b.score - a.score
      || yt(a) - yt(b)
      || (r.shortFirst ? (a.duration_sec ?? 1e9) - (b.duration_sec ?? 1e9) : 0)
      || a.id - b.id);
}

export const minutes = (sec) => (sec == null ? null : Math.max(1, Math.round(sec / 60)));

const KIND_PHRASE = {
  explainer: 'explains it step by step',
  worked_example: 'walks through a worked example',
  deep_dive: 'goes deeper than the lesson',
  recap: 'is a quick recap',
  motivation: 'shows where it matters in the real world',
};

/**
 * "Your approach for Bayes is Worked examples, so this explains it step by step (7 min). 3 of 7 similar
 *  learners found it helpful."  Misconception videos lead with the mix-up instead.
 */
export function whyLine(v, approach, topicShort, { knn, neighbours = 0, misconceptionLabel } = {}) {
  const len = minutes(v.duration_sec) ? ` (${minutes(v.duration_sec)} min)` : '';
  let line;
  if (v.parts?.misconception > 0 && misconceptionLabel) {
    line = `You hit "${misconceptionLabel}" in the lesson, so this clears that up${len}.`;
  } else if (rulesFor(approach).kinds.includes(v.kind)) {
    line = `Your approach for ${topicShort} is ${APPROACH_LABEL[approach] || APPROACH_LABEL.discovery}, so this ${KIND_PHRASE[v.kind] || KIND_PHRASE.explainer}${len}.`;
  } else {
    // Not the approach's own kind: say what it is without claiming the approach picked it.
    line = `Also for ${topicShort}: this ${KIND_PHRASE[v.kind] || KIND_PHRASE.explainer}${len}.`;
  }
  if (knn?.helpful > 0 && neighbours > 0) line += ` ${knn.helpful} of ${neighbours} similar learners found it helpful.`;
  return line;
}

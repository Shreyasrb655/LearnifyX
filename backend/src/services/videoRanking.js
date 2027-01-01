/**
 * Phase 12 video ranking (ranking change of 2026-12-01). Pure functions (no DB), so every pick can be
 * tested and explained. Hard filters first, then a score:
 *
 *  a. LEVEL, from the Phase 11 knowledge band for the topic (KT estimate, else topic test):
 *       weak below 45 -> basic only, shortest first (personalise-fixes 1);
 *       weak 45-61 ("guided", same rule as the lesson) -> basic or intermediate, step-by-step first;
 *       developing -> intermediate (basic allowed as the 3rd pick only);
 *       strong -> advanced (intermediate allowed); not measured yet -> basic only.
 *     Never above the student's level, except one step up right after they passed the
 *     understanding check at their level.
 *  b. PACE, from the Phase 11 pace signal: slow -> slow/normal videos; normal -> normal;
 *     fast -> normal/dense; not measured yet -> slow/normal.
 *  then score:
 *  c. STYLE from the approach: +3 its first kind, +2 its second kind.
 *     level: +4 the student's own level, +5 a step-up level, 0 an allowed lower level.
 *     pace:  slow learners +1 under 10 min / -1 over, +1 one concept / -1 three or more, +1 a slow video;
 *            fast learners +1 a dense video, +1 a recap/worked example under 8 min, up to +1 for
 *            shorter, -1 over 15 min.
 *  d. MISCONCEPTION: +20 when the video targets a misconception that fired for this student on this
 *     topic (it still had to pass a and b), unless they marked it not helpful.
 *     After a FAILED check: the failed video -4, other explainers at that level +2.
 *  e. KNN +1 per similar learner who marked it helpful (max +3), -0.5 per one who didn't;
 *     -6 this student marked it not helpful; -2.5 already watched.
 */

export const LEVELS = ['basic', 'intermediate', 'advanced'];

// Style only: which kinds suit each approach (a score, never a filter).
export const APPROACH_KINDS = {
  worked_example: ['explainer', 'worked_example'],
  discovery: ['worked_example', 'explainer'],
  problem_first: ['deep_dive', 'worked_example'],
  story: ['motivation', 'explainer'],
  recap_drill: ['recap', 'explainer'],
};

export const APPROACH_LABEL = {
  worked_example: 'Worked examples',
  discovery: 'Discovery',
  problem_first: 'Problem first',
  story: 'Story',
  recap_drill: 'Recap and drill',
};

export const APPROACH_VARIANT_LABEL = { guided: 'Guided worked examples' };

export const MISCONCEPTION_BOOST = 20;

export const PACE_ALLOWED = {
  slow: ['slow', 'normal'],
  normal: ['normal'],
  fast: ['normal', 'dense'],
  unknown: ['slow', 'normal'],
};

/**
 * Which video levels a student may get. lastCheck = { passed, level } of their latest understanding
 * check on this topic (or null). Returns { primary, lower, stepUp }.
 */
export function levelGate(band, lastCheck = null, tier = null) {
  let primary;
  let lower = null;
  let also = null;
  if (band === 'strong') { primary = 'advanced'; lower = 'intermediate'; }
  else if (band === 'weak' && tier === 'guided') { primary = 'basic'; also = 'intermediate'; }
  else if (band === 'developing') { primary = 'intermediate'; lower = 'basic'; }
  else primary = 'basic'; // weak, or not measured yet
  let stepUp = null;
  // Passing at your level (or on the step-up video itself) keeps one level up open; never two.
  const next = LEVELS[LEVELS.indexOf(primary) + 1] ?? null;
  if (lastCheck?.passed && (lastCheck.level === primary || lastCheck.level === next)) stepUp = next;
  return { primary, lower, also, stepUp };
}

export const paceGate = (pace) => PACE_ALLOWED[pace] || PACE_ALLOWED.unknown;

/** Does a video pass the hard filters (level, then pace)? */
export function passesGates(v, gate, paces) {
  return [gate.primary, gate.lower, gate.also, gate.stepUp].includes(v.level) && paces.includes(v.pace);
}

const conceptCount = (v) => (Array.isArray(v.concepts) ? v.concepts.length : 1);

/**
 * Score one video that already passed the gates.
 * ctx = { approach, pace, gate, fired, mine, knn, lastCheck }
 */
export function scoreVideo(v, ctx) {
  const { approach, pace, gate, fired, mine, knn, lastCheck, tier = null } = ctx;
  const parts = {};
  parts.misconception = v.misconception_id && fired?.has(v.misconception_id) && mine?.helpful !== 0 ? MISCONCEPTION_BOOST : 0;
  parts.level = v.level === gate.stepUp ? 5 : v.level === gate.primary || v.level === gate.also ? 4 : 0;
  const kinds = APPROACH_KINDS[approach] || APPROACH_KINDS.discovery;
  const ki = kinds.indexOf(v.kind);
  parts.style = ki === 0 ? 3 : ki === 1 ? 2 : 0;
  parts.pace = 0;
  if (pace === 'slow') {
    if (v.duration_sec != null) parts.pace += v.duration_sec < 600 ? 1 : -1;
    const n = conceptCount(v);
    parts.pace += n <= 1 ? 1 : n >= 3 ? -1 : 0;
    if (v.pace === 'slow') parts.pace += 1;
  } else if (pace === 'fast') {
    // Fast learners: shorter and denser first.
    if (v.pace === 'dense') parts.pace += 1;
    if (['recap', 'worked_example'].includes(v.kind) && v.duration_sec != null && v.duration_sec < 480) parts.pace += 1;
    if (v.duration_sec != null) parts.pace += 1 - Math.min(v.duration_sec, 1200) / 1200 - (v.duration_sec > 900 ? 1 : 0);
  }
  // personalise-fixes 1: inside Weak the number decides the kind of video.
  //   basics (< 45): the shortest, most basic ones (up to +2 for short, +1 for one concept).
  //   guided (45-61): step-by-step (+1.5 a slow video, +1 a worked example), intermediate +0.5 over basic.
  parts.tier = 0;
  if (tier === 'basics') {
    if (v.duration_sec != null) parts.tier += 2 * (1 - Math.min(v.duration_sec, 900) / 900);
    if (conceptCount(v) <= 1) parts.tier += 1;
  } else if (tier === 'guided') {
    if (v.pace === 'slow') parts.tier += 1.5;
    if (v.kind === 'worked_example') parts.tier += 1;
    if (v.level === 'intermediate') parts.tier += 0.5;
  }
  parts.tier = Math.round(parts.tier * 100) / 100;
  parts.check = 0;
  if (lastCheck && !lastCheck.passed) {
    if (v.id === lastCheck.videoId) parts.check -= 4;
    else if (v.kind === 'explainer' && v.level === lastCheck.level) parts.check += 2;
  }
  // A YouTube result from a channel outside the reputable list ranks a little lower.
  parts.source = v.source === 'youtube' && v.reputable === false ? -1 : 0;
  parts.knn = knn ? Math.min(3, knn.helpful || 0) - 0.5 * (knn.notHelpful || 0) : 0;
  parts.penalty = 0;
  if (mine?.helpful === 0) parts.penalty -= 6;
  if (mine?.watched) parts.penalty -= 2.5;
  const score = Object.values(parts).reduce((a, b) => a + b, 0);
  return { score: Math.round(score * 100) / 100, parts };
}

/**
 * Filter, score and pick up to n. learner = { band, pace, approach }; extra = { fired, feedback, knn, lastCheck }.
 * Returns { picks, gate, paces, passed } (passed = how many videos got through the gates).
 * Developing learners: basic only as the 3rd pick. Ties: catalogue before YouTube, shorter, id.
 */
export function rankVideos(videos, learner, { fired = new Set(), feedback = new Map(), knn = new Map(), lastCheck = null } = {}, n = 3) {
  const tier = learner.band === 'weak' ? learner.tier ?? null : null;
  const gate = levelGate(learner.band, lastCheck, tier);
  const paces = paceGate(learner.pace);
  const yt = (v) => (v.source === 'youtube' ? 1 : 0);
  const scored = videos
    .filter((v) => passesGates(v, gate, paces))
    .map((v) => ({ ...v, ...scoreVideo(v, { approach: learner.approach, pace: learner.pace, tier, gate, fired, mine: feedback.get(v.id), knn: knn.get(v.id), lastCheck }) }))
    .sort((a, b) => b.score - a.score || yt(a) - yt(b) || (a.duration_sec ?? 1e9) - (b.duration_sec ?? 1e9) || a.id - b.id);
  // A step up after a passed check is one video, first; the rest stay at the student's level.
  const up = scored.filter((v) => v.level === gate.stepUp).slice(0, 1);
  const rest = scored.filter((v) => v.level !== gate.stepUp);
  let picks;
  if (up.length) picks = [...up, ...(learner.band === 'developing' ? rest.filter((v) => v.level !== 'basic').slice(0, 1).concat(rest.filter((v) => v.level === 'basic').slice(0, 1)) : rest)].slice(0, n);
  else if (learner.band === 'developing') {
    // Slots 1-2: intermediate (or a step-up); slot 3: the best remaining, basic allowed.
    picks = scored.filter((v) => v.level !== 'basic').slice(0, Math.min(2, n));
    if (picks.length === 2 && n > 2) picks.push(...scored.filter((v) => !picks.includes(v)).slice(0, n - 2));
  } else picks = scored.slice(0, n);
  if (learner.band === 'developing' && up.length && picks.length > 1 && picks[1].level === 'basic') picks.splice(1, 1); // basic only in slot 3
  // (A developing learner's basic video can only be the 3rd pick; with fewer intermediates, fewer show.)
  return { picks, gate, paces, passed: scored.length, gated: scored };
}

export const minutes = (sec) => (sec == null ? null : Math.max(1, Math.round(sec / 60)));

const KIND_NOUN = { explainer: 'explanation', worked_example: 'worked example', deep_dive: 'deep dive', recap: 'recap', motivation: 'real-world story' };
const PACE_ADJ = { slow: 'step-by-step ', dense: 'fast-paced ', normal: '' };

/** "You're still building Bayes (knowledge 30, Weak)" */
export function bandPhrase(knowledge, topicShort) {
  const k = knowledge || {};
  // The new evaluation test gives a level and no number (subjectEvaluationService.js).
  if (k.source === 'level_test') return { weak: `${topicShort} is new for you (evaluation test)`, developing: `You know some of ${topicShort} (evaluation test)`, strong: `You're strong in ${topicShort} (evaluation test)` }[k.band];
  const r = Math.round(Number(k.score));
  // decision #6: a test score is a number only, no level word (level words describe knowledge).
  if (k.source === 'topic_test' && ['weak', 'developing', 'strong'].includes(k.band)) return `You scored ${r}% on your ${topicShort} test`;
  const src = k.source === 'kt' ? `knowledge ${r}` : k.source === 'topic_test' ? `test score ${r}%`
    : k.source === 'evaluation' ? `starting estimate ${r} from your evaluation test` : null;
  if (k.band === 'weak' && k.tier === 'guided') return `You've got the basics of ${topicShort} (${src}, Weak)`;
  if (k.band === 'weak') return `You're still building ${topicShort} (${src}, Weak)`;
  if (k.band === 'developing') return `You're getting there in ${topicShort} (${src}, Developing)`;
  if (k.band === 'strong') return `You're strong in ${topicShort} (${src}, Strong)`;
  return `${topicShort} isn't measured for you yet, so I start simple`;
}

const PACE_PHRASE = { slow: 'like to go step by step', normal: 'learn at a steady pace', fast: 'move fast' };

/**
 * "You're still building Bayes (knowledge 30, Weak) and like to go step by step, so this is a basic
 *  6-minute step-by-step explanation." + misconception / check / approach / KNN sentences.
 */
export function whyLine(v, learner, topicShort, { knn, neighbours = 0, misconceptionLabel, gate, lastCheck } = {}) {
  const len = minutes(v.duration_sec);
  const body = `${v.level} ${len ? `${len}-minute ` : ''}${PACE_ADJ[v.pace] ?? ''}${KIND_NOUN[v.kind] || 'video'}`;
  const what = `${v.level === 'basic' ? 'a' : 'an'} ${body}`;
  const pace = PACE_PHRASE[learner.pace];
  let line = learner.knowledge?.band === 'weak' || learner.knowledge?.band === 'developing' || learner.knowledge?.band === 'strong'
    ? `${bandPhrase(learner.knowledge, topicShort)}${pace ? ` and ${pace}` : ''}, so this is ${what}.`
    : `${topicShort} isn't measured for you yet${pace ? ` and you ${pace}` : ''}, so I start with ${what}.`;
  if (v.parts?.misconception > 0 && misconceptionLabel) line = `You hit "${misconceptionLabel}" in the lesson, so this is ${what} that clears it up.`;
  else if (gate?.stepUp && v.level === gate.stepUp) line = `You passed the check on your last video, so this one steps up a level: ${what}.`;
  else if (lastCheck && !lastCheck.passed && v.parts?.check > 0) line = `The last video didn't click, so here's a different ${v.level} explanation${len ? ` (${len} min)` : ''}.`;
  const kinds = APPROACH_KINDS[learner.approach] || APPROACH_KINDS.discovery;
  const label = (learner.approach === 'worked_example' && APPROACH_VARIANT_LABEL[learner.variant]) || APPROACH_LABEL[learner.approach] || 'Discovery';
  if (kinds.includes(v.kind)) line += ` It suits your ${label} approach.`;
  if (knn?.helpful > 0 && neighbours > 0) line += ` ${knn.helpful} of ${neighbours} similar learners found it helpful.`;
  return line;
}

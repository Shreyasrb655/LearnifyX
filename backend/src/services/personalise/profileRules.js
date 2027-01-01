// Phase 11: the learner profile and the approach selector, as pure functions (no DB, no network),
// so every rule can be unit-tested and read out in a viva. personaliseService.js gathers the data.
//
// Profile, per student per topic:
//   knowledge      KT mastery band: weak (< 62) / developing / strong (>= 80), from ml-service.
//                  ml-service down or no KT answers yet -> the topic-test mastery band, else unknown.
//   pace           median of (this student's time on a mission / the cohort's median time on that
//                  mission): fast < 0.6, slow > 1.5, else normal. Needs 3+ finished missions.
//   misconceptions tagged wrong moves, counted per misconception id.
//   engagement     days since last activity, abandoned missions (left unfinished, never finished
//                  later), streak (consecutive active days up to today or yesterday).
//   effectiveness  per approach: mission completion rate, and the test-score change on each topic
//                  learned with it (first test after the approach vs where the student started).
//
// Approach rules (first match wins, as written in the Phase 11 spec):
//   1 knowledge weak, below 45                               -> worked_example (full demo, then "Your turn")
//     knowledge weak, 45-61                                  -> worked_example, guided variant (Steve
//                                                                starts each example, the student finishes it)
//     not assessed, for a student in the lessons on beginner access (Phase 1C) -> worked_example (full demo);
//                                                                exam-revision mode still wins
//   2 disengaged: 7+ days idle or 2+ abandoned missions      -> story
//   3 rushing (pace fast + 1.5+ wrong moves a mission)
//     or exam-revision mode                                  -> recap_drill
//   4 knowledge strong                                       -> problem_first
//   5 otherwise                                              -> discovery
// Effectiveness loop: if the rule's approach gave this student no mastery gain on 2+ topics, use the
// next-best approach instead (best measured gain first, then a fixed fallback order).

export const APPROACHES = ['worked_example', 'discovery', 'problem_first', 'story', 'recap_drill'];
export const APPROACH_LABEL = {
  worked_example: 'Worked examples',
  discovery: 'Discovery',
  problem_first: 'Problem first',
  story: 'Story',
  recap_drill: 'Recap and drill',
};
export const STEVE_ROLE = {
  worked_example: 'coach',
  discovery: 'guide',
  problem_first: 'challenger',
  story: 'storyteller',
  recap_drill: 'quizmaster',
};

export const KT_WEAK_BELOW = 62;
export const KT_STRONG_FROM = 80;
// personalise-fixes 1: inside Weak (< 62) the number still matters. Below 45 = still building the
// basics; 45-61 = has the basics. One rule for the approach, the video ranker and the dashboard.
export const KT_GUIDED_FROM = 45;
/** 'basics' (< 45) or 'guided' (45-61) for a weak score; null for any other band or no score. */
export const weakTier = (score) => {
  const s = Number(score);
  if (score == null || !Number.isFinite(s) || s >= KT_WEAK_BELOW) return null;
  return s >= KT_GUIDED_FROM ? 'guided' : 'basics';
};
export const VARIANT_LABEL = { guided: 'Guided worked examples' };
/** The label shown for an approach (+ its variant). */
export const approachLabel = (approach, variant = null) => (variant && approach === 'worked_example' && VARIANT_LABEL[variant]) || APPROACH_LABEL[approach];
export const PACE_FAST_BELOW = 0.6;
export const PACE_SLOW_ABOVE = 1.5;
export const PACE_MIN_MISSIONS = 3;
export const COHORT_MIN_SAMPLES = 5;
export const DEFAULT_MISSION_MS = 45000;
export const DISENGAGED_DAYS = 7;
export const ABANDONED_LIMIT = 2;
export const RUSH_WRONG_PER_MISSION = 1.5;
export const NO_GAIN_TOPICS = 2;
export const REMEDIATE_AFTER = 2;

// Next-best order per approach, used when the effectiveness loop rules an approach out and no
// approach has a measured gain to rank by.
export const FALLBACK = {
  worked_example: ['discovery', 'story', 'recap_drill', 'problem_first'],
  discovery: ['worked_example', 'story', 'problem_first', 'recap_drill'],
  problem_first: ['discovery', 'recap_drill', 'worked_example', 'story'],
  story: ['worked_example', 'discovery', 'recap_drill', 'problem_first'],
  recap_drill: ['worked_example', 'discovery', 'story', 'problem_first'],
};

const DAY_MS = 86400000;
export const BAND_LABEL = { weak: 'Weak', developing: 'Developing', strong: 'Strong', unknown: 'not measured yet' };
// Knowledge is shown floored everywhere (a 79.6 must not read "80 (Developing)"), like the screens.
const k0 = (x) => Math.floor(Number(x));
const r1 = (x) => Math.round(Number(x) * 10) / 10;

export function median(xs) {
  const a = xs.filter((x) => Number.isFinite(x)).sort((p, q) => p - q);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

// One mastery number, always labelled: "knowledge estimate" is the KT estimate (0-100), "test score"
// is the topic-test mastery (the badge in the lesson header). Never a bare "mastery (27)".
export function knowledgePhrase(k, topicName) {
  if (k.source === 'kt') return `your knowledge estimate for ${topicName} is ${k0(k.score)} (${BAND_LABEL[k.band]})`;
  // decision #6: a test score is shown as a number only; level words describe knowledge.
  if (k.source === 'topic_test') return `your test score in ${topicName} is ${r1(k.score)}%`;
  if (k.source === 'evaluation') return `your starting knowledge estimate for ${topicName} is ${k0(k.score)} (${BAND_LABEL[k.band]}), from your evaluation test`;
  if (k.source === 'level_test') return `your evaluation test says ${topicName} is ${{ weak: 'new for you', developing: 'average for you', strong: 'strong already' }[k.band]}`;
  return `${topicName} is not assessed yet`;
}

/** A pace ratio in words: "about a fifth of the usual time", "about twice the usual time". */
export function timeShare(ratio) {
  const words = [[0.2, 'a fifth of'], [0.25, 'a quarter of'], [1 / 3, 'a third of'], [0.5, 'half'], [2, 'twice'], [3, 'three times']];
  const hit = words.find(([v]) => Math.abs(ratio - v) / v <= 0.15);
  if (hit) return `about ${hit[1]} the usual time`;
  return `about ${Math.round(ratio * 100)}% of the usual time`;
}

export const bandOf = (score) => (score >= KT_STRONG_FROM ? 'strong' : score >= KT_WEAK_BELOW ? 'developing' : 'weak');

/**
 * Final pass A2: the evaluation asks only one or two tasks per topic, so its score on a topic (the share
 * of its ANSWERED tasks it got right, partial credit included) is shrunk toward the middle before it is
 * used as the starting knowledge: 0% -> 30, 50% -> 55, 100% -> 80, straight lines in between. A topic
 * with only one answered task says even less: right -> 70, wrong -> 35 (straight line for partial credit).
 * The ML service (ml-service/app/kt/starts.py) applies the same numbers; keep the two in step.
 */
export const EVAL_START_AT = { 0: 30, 50: 55, 100: 80 };
export const EVAL_START_ONE = { 0: 35, 100: 70 };
export function evaluationStart(score, items = 2) {
  const s = Math.min(100, Math.max(0, Number(score)));
  if (Number(items) === 1) return EVAL_START_ONE[0] + (EVAL_START_ONE[100] - EVAL_START_ONE[0]) * (s / 100);
  return s <= 50 ? EVAL_START_AT[0] + (EVAL_START_AT[50] - EVAL_START_AT[0]) * (s / 50)
    : EVAL_START_AT[50] + (EVAL_START_AT[100] - EVAL_START_AT[50]) * ((s - 50) / 50);
}

/**
 * kt: this topic's row from ml-service /kt/student/:id/state ({ knowledge, level, answers }) or null.
 * mastery: topic_mastery row ({ state, mastery_score }) or null.
 * evaluation: { score, answers } from the onboarding evaluation (topic_mastery.evaluation_score and how
 *   many of its answers were on this topic), or null.
 *
 * Phase 13 B: right after the evaluation, a topic's only evidence is its 2 evaluation answers. KT does
 * see them, but 2 answers barely move it from its prior (2/2 right reads ~63, 1/2 ~55: everyone looks
 * weak-to-developing). So until KT has seen more than the evaluation's answers on the topic (a lesson
 * check, a topic test) and there is no topic-test score, the evaluation's per-topic score is the
 * starting knowledge estimate. Official mastery (topic_mastery.mastery_score) is untouched.
 */
export function knowledgeFrom({ kt, mastery, topicName, evaluation = null }) {
  const tested = Boolean(mastery && mastery.state && mastery.state !== 'unassessed');
  const evalScore = evaluation && evaluation.score != null && Number.isFinite(Number(evaluation.score)) ? Number(evaluation.score) : null;
  const ktBeyondEval = Boolean(kt) && Number(kt.answers ?? 0) > Number(evaluation?.answers ?? 0);
  const startFromEval = evalScore !== null && !tested && !ktBeyondEval;
  if (!startFromEval && kt && kt.level && kt.level !== 'unassessed' && Number.isFinite(Number(kt.knowledge))) {
    const score = r1(kt.knowledge);
    const band = kt.level;
    return { band, score, tier: weakTier(band === 'weak' ? score : null), source: 'kt', reason: `Knowledge estimate for ${topicName}: ${k0(score)} (${BAND_LABEL[band]}), from knowledge tracing` };
  }
  if (mastery && mastery.state && mastery.state !== 'unassessed') {
    const score = r1(mastery.mastery_score ?? 0);
    const band = mastery.state;
    return { band, score, tier: band === 'weak' ? weakTier(Math.min(score, KT_WEAK_BELOW - 0.1)) : null, source: 'topic_test', reason: `Test score in ${topicName}: ${r1(score)}%${kt === null ? '; knowledge tracing was unavailable, so the test score is used' : ''}` };
  }
  if (evalScore !== null) {
    const score = r1(evaluationStart(evalScore, evaluation.answers ?? 2));
    const band = bandOf(score);
    return { band, score, tier: weakTier(band === 'weak' ? score : null), source: 'evaluation', reason: `Starting knowledge estimate for ${topicName}: ${k0(score)} (${BAND_LABEL[band]}), from your evaluation test` };
  }
  return { band: 'unknown', score: null, tier: null, source: 'none', reason: `${topicName} is not assessed yet, so the default approach is used` };
}

/**
 * own: this student's finished missions [{ mission_id, duration_ms, wrong_moves }] (newest first),
 *   in this topic when there are enough, else across topics (scope says which).
 * cohort: { [mission_id]: [other students' durations] }.
 */
export function paceFrom({ own, cohort, scope = 'topic', topicName }) {
  const sample = own.slice(0, 20);
  if (sample.length < PACE_MIN_MISSIONS) {
    return { pace: 'unknown', ratio: null, medianMs: null, wrongPerMission: null, missions: sample.length,
      reason: `Pace isn't measured yet (${sample.length} of ${PACE_MIN_MISSIONS} missions finished)` };
  }
  let defaults = 0;
  const ratios = sample.map((m) => {
    const others = cohort[m.mission_id] ?? [];
    let base = others.length >= COHORT_MIN_SAMPLES ? median(others) : null;
    if (!base) {
      base = DEFAULT_MISSION_MS;
      defaults += 1;
    }
    return m.duration_ms / base;
  });
  const ratio = r1(median(ratios) * 100) / 100;
  const pace = ratio < PACE_FAST_BELOW ? 'fast' : ratio > PACE_SLOW_ABOVE ? 'slow' : 'normal';
  const medianMs = median(sample.map((m) => m.duration_ms));
  const wrongPerMission = r1(sample.reduce((n, m) => n + (m.wrong_moves ?? 0), 0) / sample.length);
  const where = scope === 'topic' ? `in ${topicName}` : 'across your topics';
  const base = defaults === sample.length ? `the ${DEFAULT_MISSION_MS / 1000} s default (too few other students yet)`
    : defaults ? 'the class median (default where too few students)' : 'the class median';
  return {
    pace, ratio, medianMs, wrongPerMission, missions: sample.length, scope,
    reason: `Your median mission ${where} takes ${Math.round(medianMs / 1000)} s, ${timeShare(ratio)} (compared with ${base}): ${pace}`,
  };
}

/** events: [{ misconception_id, event: 'fired'|'remediated', created_at }] oldest first; catalog: { id: { label } }. */
export function misconceptionsFrom(events, catalog = {}) {
  const by = {};
  for (const e of events) {
    const m = (by[e.misconception_id] ??= { id: e.misconception_id, label: catalog[e.misconception_id]?.label ?? e.misconception_id, fired: 0, remediated: 0, sinceRemedy: 0 });
    if (e.event === 'fired') {
      m.fired += 1;
      m.sinceRemedy += 1;
    } else {
      m.remediated += 1;
      m.sinceRemedy = 0;
    }
  }
  return Object.values(by).sort((a, b) => b.fired - a.fired).map((m) => ({
    ...m,
    active: m.sinceRemedy >= REMEDIATE_AFTER,
    reason: `${m.label}: ${m.fired} time${m.fired === 1 ? '' : 's'}${m.remediated ? `, mini-lesson done ${m.remediated}x` : ''}`,
  }));
}

/** activityDays: distinct active dates ('YYYY-MM-DD', any order); lastActivity: Date|null; abandoned: count. */
export function engagementFrom({ lastActivity, abandoned, activityDays = [], now = new Date(), today }) {
  const daysIdle = lastActivity ? Math.floor((now - lastActivity) / DAY_MS) : null;
  const days = new Set(activityDays);
  const iso = (d) => d.toISOString().slice(0, 10);
  let streak = 0;
  // today: the DB's own date ('YYYY-MM-DD'), so day boundaries match DATE(created_at).
  const day = new Date(`${today ?? iso(now)}T00:00:00Z`);
  if (!days.has(iso(day))) day.setUTCDate(day.getUTCDate() - 1);
  while (days.has(iso(day))) {
    streak += 1;
    day.setUTCDate(day.getUTCDate() - 1);
  }
  const idle = daysIdle != null && daysIdle >= DISENGAGED_DAYS;
  const left = abandoned >= ABANDONED_LIMIT;
  const parts = [];
  if (idle) parts.push(`${daysIdle} days since your last activity`);
  if (left) parts.push(`${abandoned} missions left unfinished`);
  const reason = parts.length ? parts.join(' and ')
    : daysIdle == null ? 'First visit: no activity yet'
      : `Active ${daysIdle === 0 ? 'today' : `${daysIdle} day${daysIdle === 1 ? '' : 's'} ago`}, ${abandoned} unfinished mission${abandoned === 1 ? '' : 's'}, ${streak}-day streak`;
  return { daysIdle, abandoned, streak, disengaged: idle || left, reason };
}

/**
 * missionStats: { [approach]: { completed, abandoned } } across all topics.
 * episodes: [{ approach, topicId, topicName, baseline, after }] one per topic learned with an approach
 *   (after = the first topic-test score once the approach was in use, null = no test yet).
 */
export function effectivenessFrom({ missionStats = {}, episodes = [] }) {
  const out = {};
  for (const a of APPROACHES) {
    const st = missionStats[a] ?? { completed: 0, abandoned: 0 };
    const tried = st.completed + st.abandoned;
    const eps = episodes.filter((e) => e.approach === a && e.after != null).map((e) => ({ ...e, gain: r1(e.after - e.baseline) }));
    const noGain = eps.filter((e) => e.gain <= 0);
    out[a] = {
      completed: st.completed,
      abandoned: st.abandoned,
      completionRate: tried ? r1((st.completed / tried) * 100) / 100 : null,
      topics: eps.map((e) => ({ topicId: e.topicId, topicName: e.topicName, baseline: e.baseline, after: e.after, gain: e.gain })),
      meanGain: eps.length ? r1(eps.reduce((n, e) => n + e.gain, 0) / eps.length) : null,
      noGainTopics: noGain.map((e) => e.topicName),
    };
  }
  return out;
}

/** Which rule fires for a profile (before the effectiveness loop). */
export function ruleFor(profile, { revision = false, beginner = false } = {}) {
  const k = profile.knowledge;
  const e = profile.engagement;
  const p = profile.pace;
  if (k.band === 'weak') {
    // personalise-fixes 1: a weak student who already has the basics (45-61) gets the guided variant.
    const tier = k.tier ?? weakTier(k.score) ?? 'basics';
    if (tier === 'guided') {
      return { approach: 'worked_example', variant: 'guided', rule: 'weak_guided',
        why: `${knowledgePhrase(k, profile.topicName)}, so you've got the basics: Steve starts each example and you finish it` };
    }
    return { approach: 'worked_example', rule: 'weak', why: `${knowledgePhrase(k, profile.topicName)}, so Steve shows each example in full first` };
  }
  // Phase 1C: support, not a level: the topic stays not assessed. Its first real evidence gives it a band, and the rules below.
  if (beginner && !revision && k.band === 'unknown') {
    return { approach: 'worked_example', rule: 'beginner', why: `${knowledgePhrase(k, profile.topicName)} and you're starting from the basics, so Steve shows each example in full first` };
  }
  if (e.disengaged) return { approach: 'story', rule: 'disengaged', why: e.reason.charAt(0).toLowerCase() + e.reason.slice(1) };
  const rushing = p.pace === 'fast' && (p.wrongPerMission ?? 0) >= RUSH_WRONG_PER_MISSION;
  if (rushing) return { approach: 'recap_drill', rule: 'rushing', why: `you finish missions in ${timeShare(p.ratio)} but make ${p.wrongPerMission} wrong moves a mission` };
  if (revision) return { approach: 'recap_drill', rule: 'revision', why: 'you are in exam-revision mode' };
  if (k.band === 'strong') return { approach: 'problem_first', rule: 'strong', why: knowledgePhrase(k, profile.topicName) };
  return {
    approach: 'discovery', rule: 'default',
    why: `${knowledgePhrase(k, profile.topicName)}, so you explore the scene yourself`,
  };
}

/**
 * The approach for this lesson, with its reason.
 *   beginner: the student is in the lessons on beginner access (evaluationGate.js).
 *   available: approaches with content for this topic (discovery is always there).
 * Returns { approach, label, role, rule, source: 'rules'|'effectiveness', reason, ruleApproach, ruledOut }
 */
export function selectApproach(profile, { revision = false, beginner = false, available = APPROACHES } = {}) {
  const base = ruleFor(profile, { revision, beginner });
  const eff = profile.effectiveness ?? {};
  const failed = (a) => (eff[a]?.noGainTopics?.length ?? 0) >= NO_GAIN_TOPICS;
  const can = (a) => a === 'discovery' || available.includes(a);
  let approach = base.approach;
  let source = 'rules';
  let loopNote = '';
  const ruledOut = [];

  if (failed(approach)) {
    ruledOut.push(approach);
    const order = FALLBACK[approach];
    const measured = order.filter((a) => can(a) && !failed(a) && (eff[a]?.meanGain ?? 0) > 0).sort((a, b) => eff[b].meanGain - eff[a].meanGain);
    const next = measured[0] ?? order.find((a) => can(a) && !failed(a)) ?? 'discovery';
    const topics = eff[approach].noGainTopics.slice(0, 2).join(' and ');
    loopNote = `${APPROACH_LABEL[approach]} didn't raise your test score in ${topics}, so trying ${APPROACH_LABEL[next]} instead`;
    approach = next;
    source = 'effectiveness';
  }
  let unavailable = '';
  if (!can(approach)) {
    unavailable = ` (${APPROACH_LABEL[approach]} isn't written for this topic yet, so Discovery)`;
    approach = 'discovery';
  }
  // "and you made the most progress with this approach last time": only when it is measurably best.
  const gains = APPROACHES.filter((a) => eff[a]?.meanGain != null);
  const best = gains.sort((a, b) => eff[b].meanGain - eff[a].meanGain)[0];
  const progress = best === approach && eff[approach].meanGain > 0 ? ' and you made the most progress with this approach last time' : '';

  const variant = approach === base.approach ? base.variant ?? null : null;
  const label = approachLabel(approach, variant);
  const reason = source === 'effectiveness'
    ? `${label}: ${base.why}, but ${loopNote}${progress ? `; you made the most progress with it before` : ''}${unavailable}`
    : `${label}: ${base.why}${progress}${unavailable}`;
  return {
    approach,
    variant,
    label,
    role: STEVE_ROLE[approach],
    rule: base.rule,
    source,
    reason,
    ruleApproach: base.approach,
    ruledOut,
  };
}

/**
 * Effectiveness episodes from the choice log and topic-test history.
 *   choices: [{ topic_id, topic_name, approach, mastery_at_choice, profile_score, created_at }] oldest first
 *   tests:   [{ topic_id, score_pct, completed_at }] completed topic tests, oldest first
 * A test is credited to the approach in use when it was taken; an episode's baseline is the test
 * mastery (else the knowledge score) when that approach was first chosen on the topic; `after` is the
 * first test taken while it was in use.
 */
export function episodesFrom(choices, tests) {
  const byTopic = {};
  for (const c of choices) (byTopic[c.topic_id] ??= []).push(c);
  const eps = [];
  for (const [topicId, list] of Object.entries(byTopic)) {
    // Runs of the same approach.
    const runs = [];
    for (const c of list) {
      const last = runs[runs.length - 1];
      if (last && last.approach === c.approach) continue;
      runs.push({ approach: c.approach, start: new Date(c.created_at), topicName: c.topic_name,
        baseline: c.mastery_at_choice != null ? Number(c.mastery_at_choice) : c.profile_score != null ? Number(c.profile_score) : 0 });
    }
    runs.forEach((run, i) => {
      const end = runs[i + 1]?.start ?? new Date(8640000000000000);
      const t = tests.find((x) => String(x.topic_id) === String(topicId) && new Date(x.completed_at) >= run.start && new Date(x.completed_at) < end);
      eps.push({ approach: run.approach, topicId: Number(topicId), topicName: run.topicName, baseline: run.baseline, after: t ? Number(t.score_pct) : null });
    });
  }
  return eps;
}

/**
 * Admin view: per topic, the approach in use, who chose it, how often it switched and the
 * test-score change since the current approach started.
 *   choices: [{ topic_id, topic_name, approach, source, reason, mastery_at_choice, created_at }] oldest first
 *   mastery: { [topic_id]: { state, mastery_score } } (topic-test mastery now)
 * Returns rows sorted by the latest choice, each { topicId, topicName, approach, source, reason,
 * switches, since, startScore, nowScore, change, history: [{ at, from, to, source, reason }] (newest first) }.
 */
export function approachSummary(choices, mastery = {}) {
  const byTopic = new Map();
  for (const c of choices) {
    const t = byTopic.get(c.topic_id) ?? { topicId: c.topic_id, topicName: c.topic_name, list: [] };
    t.list.push(c);
    byTopic.set(c.topic_id, t);
  }
  const num = (v) => (v == null ? null : Number(v));
  const rows = [...byTopic.values()].map(({ topicId, topicName, list }) => {
    const history = [];
    let runStart = 0;
    list.forEach((c, i) => {
      const prev = list[i - 1];
      if (!prev || prev.approach !== c.approach) {
        history.push({ at: c.created_at, from: prev?.approach ?? null, to: c.approach, source: c.source, reason: c.reason });
        runStart = i;
      }
    });
    const cur = list[list.length - 1];
    const start = list[runStart];
    const m = mastery[topicId];
    const nowScore = m && m.state !== 'unassessed' ? num(m.mastery_score) : null;
    const startScore = num(start.mastery_at_choice);
    return {
      topicId, topicName, approach: cur.approach, source: cur.source, reason: cur.reason,
      switches: history.length - 1, since: start.created_at, startScore, nowScore,
      change: nowScore != null ? Math.round((nowScore - (startScore ?? 0)) * 10) / 10 : null,
      history: history.reverse(),
      lastAt: cur.created_at,
    };
  });
  return rows.sort((a, b) => new Date(b.lastAt) - new Date(a.lastAt));
}

// Phase 11 E: the visual test's question ORDER by approach (same pool, same grader).
// worked_example: easy to hard; problem_first: hard to easy; every other approach: as served.
const RANK = { easy: 0, medium: 1, hard: 2 };
export function testOrderFor(approach) {
  return approach === 'worked_example' ? 'easy_to_hard' : approach === 'problem_first' ? 'hard_to_easy' : 'as_served';
}
/** Reorder questions (stable within a difficulty); returns a new array, never drops or adds one. */
export function orderQuestions(questions, order) {
  if (order === 'as_served') return questions;
  const dir = order === 'hard_to_easy' ? -1 : 1;
  return questions.map((q, i) => ({ q, i })).sort((a, b) => dir * ((RANK[a.q.difficulty] ?? 1) - (RANK[b.q.difficulty] ?? 1)) || a.i - b.i).map((x) => x.q);
}

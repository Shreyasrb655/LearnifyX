/**
 * Phase 12 video classifier (pure, no network). From a video's title, description, duration and
 * channel it decides: level (basic | intermediate | advanced), pace (slow | normal | dense), kind,
 * the topic concepts it covers, the prerequisites it assumes, a misconception it targets, whether it
 * is relevant to the topic at all, and a reason string naming every signal used.
 *
 * Captions/transcripts are NOT used: the YouTube Data API only lets a video's owner download
 * captions (captions.download needs OAuth as the owner), so with an API key the inputs are the
 * title, description, duration and channel. An admin can override level and pace.
 */

// Per topic: concepts (id -> phrases that show it), misconception phrases, and prerequisites by level.
export const TOPIC_LEXICON = {
  42: {
    concepts: {
      keys: ['primary key', 'foreign key', 'keys in dbms', 'candidate key'],
      select_where: ['select', 'where clause', 'where ', 'filter', 'comparison operator'],
      joins: ['join', 'joins', 'cartesian', 'cross join', 'inner join', 'left join', 'outer join'],
      set_ops: ['union', 'intersect', 'except', 'minus', 'set operation'],
      group_having: ['group by', 'having', 'aggregate', 'count(', 'avg(', 'sum('],
      clause_order: ['order of execution', 'execution order', 'logical order', 'order by'],
      relational_algebra: ['relational algebra', 'projection', 'selection operator', 'natural join'],
      subqueries: ['subquery', 'subqueries', 'nested quer', 'correlated'],
    },
    topicWords: ['sql', 'query', 'queries', 'database', 'dbms', 'mysql', 'relational algebra', 'postgres'],
    misconceptions: {
      'sql.where_having': ['where vs having', 'where and having', 'having vs where', 'having and where'],
      'sql.join_no_on': ['cartesian', 'cross join', 'missing join condition'],
    },
    prerequisites: {
      basic: ['Tables, rows and columns'],
      intermediate: ['SELECT, FROM and WHERE', 'Primary and foreign keys'],
      advanced: ['Joins and GROUP BY', 'Set notation (relational algebra)'],
    },
  },
  49: {
    concepts: {
      conditional: ['conditional probability', 'p(a|b)', 'p(a | b)', 'given that'],
      bayes_rule: ["bayes' theorem", 'bayes theorem', 'bayes rule', "bayes' rule", 'posterior', 'prior', 'likelihood'],
      base_rate: ['base rate', 'prevalence', 'rare disease'],
      testing: ['false positive', 'false negative', 'medical test', 'test positive', 'screening', 'covid'],
      updating: ['update', 'updating', 'beliefs', 'evidence', 'second test'],
      inference: ['bayesian inference', 'bayesian statistics', 'estimation', 'conjugate', 'prior distribution', 'posterior distribution'],
      networks: ['belief network', 'bayesian network', 'naive bayes'],
    },
    topicWords: ['bayes', 'bayesian', 'probability', 'uncertainty', 'conditional'],
    misconceptions: {
      'bayes.inverse': ['false positive', 'p(a|b) vs p(b|a)', 'confusion of the inverse', 'inverse fallacy'],
      'bayes.base_rate': ['base rate', 'bayesian trap', 'base-rate', 'medical test paradox'],
    },
    prerequisites: {
      basic: ['Fractions and percentages', 'What a probability is'],
      intermediate: ['Conditional probability P(A | B)'],
      advanced: ['Probability distributions', 'Some calculus (integrals)'],
    },
  },
};

const BASIC_SIGNALS = ['beginner', 'beginners', 'introduction', 'intro ', 'intro to', 'basics', 'basic ', 'what is', 'simplest',
  'simple', 'for dummies', '101', 'explained simply', 'easy', 'clearly explained', 'start here', 'from scratch', 'in 100 seconds'];
// No bare 'lecture' or 'statistics': a numbered syllabus lecture ("Lec-14 ... Probability and Statistics")
// is standard course material, not advanced.
const ADVANCED_SIGNALS = ['advanced', 'inference', 'derivation', 'proof', 'theory', 'estimation', 'bayesian statistics',
  'graduate', 'in depth', 'in-depth', 'deep dive', 'optimization', 'conjugate', 'complex', 'correlated', 'mit opencourseware', 'nptel'];
// Channels whose numbered lectures follow the university syllabus: their videos default to intermediate.
const SYLLABUS_CHANNELS = ['gate smashers', 'neso academy', "jenny's lectures cs it", 'mahesh huddar', 'knowledge gate'];
const INTERMEDIATE_SIGNALS = ['example', 'examples', 'solved', 'numerical', 'problem', 'problems', 'practice', 'how to', 'exercise',
  'interview', 'step by step', 'tutorial', 'query', 'queries', 'false positive'];
const UNIVERSITY_CHANNELS = ['mit opencourseware', 'nptel', 'stanford', 'harvard', 'cmu', 'iit', 'nptel iit', 'berkeley'];

const SLOW_SIGNALS = ['step by step', 'step-by-step', 'for beginners', 'absolute beginners', 'simplest', 'slowly', 'explained simply',
  'easy', 'from scratch', 'eli5', 'gentle', 'clearly explained', 'beginner'];
const DENSE_SIGNALS = ['in 100 seconds', 'seconds', 'quick', 'crash course', 'one shot', 'full course', 'complete course', 'cheat sheet',
  'in 5 minutes', 'in 3 minutes', 'in 2 minutes', 'in 1 minute', 'under a minute', 'in 3 hours', 'rapid', 'speedrun', 'complete topic'];

const RECAP_SIGNALS = ['in 100 seconds', 'quick', 'recap', 'revision', 'summary', 'in 5 minutes', 'in 3 minutes', 'under a minute', 'quick proof'];
const MOTIVATION_SIGNALS = ['why ', 'real world', 'real-world', 'used in', 'career', 'industry', 'power of', 'trap', 'thinking', 'ways sql'];
const WORKED_SIGNALS = ['example', 'solved', 'numerical', 'problem', 'practice', 'exercise', 'scenario', 'using bayes'];
const DEEP_SIGNALS = ['lecture', 'in depth', 'in-depth', 'deep dive', 'geometry', 'complete', 'inference'];

const has = (text, words) => words.filter((w) => text.includes(w));
const uniq = (a) => [...new Set(a)];

/**
 * v = { title, description?, duration_sec, channel }. Returns
 * { level, pace, kind, concepts, prerequisites, misconception_id, relevant, reason }.
 */
export function classifyVideo(v, topicId) {
  const lex = TOPIC_LEXICON[topicId] || { concepts: {}, topicWords: [], misconceptions: {}, prerequisites: {} };
  const title = String(v.title || '').toLowerCase();
  const desc = String(v.description || '').toLowerCase().slice(0, 1500);
  const channel = String(v.channel || '').toLowerCase();
  const text = `${title} \n ${desc}`;
  const sec = Number(v.duration_sec) || 0;
  const min = sec / 60;
  const why = [];

  // Concepts: title hits count fully; description hits only when the title says nothing.
  const concepts = [];
  for (const [id, words] of Object.entries(lex.concepts)) if (has(title, words).length) concepts.push(id);
  if (!concepts.length) for (const [id, words] of Object.entries(lex.concepts)) if (has(desc, words).length) concepts.push(id);
  // A general video on the topic ("SQL Explained", "The Bayesian Trap") covers its overview.
  if (!concepts.length && has(title, lex.topicWords).length) concepts.push('overview');
  const topicHits = has(text, lex.topicWords);
  const titleConcepts = Object.values(lex.concepts).some((words) => has(title, words).length);
  const relevant = concepts.length > 0 && topicHits.length > 0 && (titleConcepts || has(title, lex.topicWords).length > 0);
  why.push(`concepts: ${concepts.join(', ') || 'none found'}${relevant ? '' : ' (not relevant to the topic)'}`);

  // Level: signals in the title count 2, in the description 1; length and university channels add.
  // Descriptions are full of keywords and channel blurbs, so they add at most 1.
  const score = (words) => has(title, words).length * 2 + Math.min(1, has(desc, words).length * 0.5);
  let basic = score(BASIC_SIGNALS);
  let adv = score(ADVANCED_SIGNALS);
  const mid = score(INTERMEDIATE_SIGNALS);
  const notes = [];
  if (min >= 25) { adv += 1; notes.push(`${Math.round(min)} min long`); }
  if (has(channel, SYLLABUS_CHANNELS).length) { adv -= 2; notes.push(`syllabus lecture channel (${v.channel})`); }
  if (min > 0 && min < 4) { basic += 1; notes.push('under 4 min'); }
  if (has(channel, UNIVERSITY_CHANNELS).length) { adv += 2; notes.push(`university channel (${v.channel})`); }
  if (concepts.includes('inference') || concepts.includes('relational_algebra')) { adv += 1; notes.push('advanced concept'); }
  let level = 'intermediate';
  if (adv >= 3 && adv > basic) level = 'advanced';
  else if (basic >= 2 && basic > adv && basic >= mid) level = 'basic';
  const lvWords = uniq([...has(title, BASIC_SIGNALS).map((w) => `"${w.trim()}"`), ...has(title, ADVANCED_SIGNALS).map((w) => `"${w.trim()}"`), ...has(title, INTERMEDIATE_SIGNALS).map((w) => `"${w.trim()}"`)]);
  why.push(`level ${level} (basic ${basic}, intermediate ${mid}, advanced ${adv}${lvWords.length ? `; title: ${lvWords.join(' ')}` : ''}${notes.length ? `; ${notes.join(', ')}` : ''})`);

  // Pace: compressed teaching is dense, deliberate single-idea teaching is slow.
  const slowHits = has(text, SLOW_SIGNALS);
  const denseHits = has(title, DENSE_SIGNALS);
  // "in 15 minutes", "in just 10 minutes", "in 100 seconds": a whole subject squeezed into a fixed time.
  const squeezed = title.match(/\bin (?:just |under |about )?\d+ (?:minutes?|mins?|seconds?|hours?)\b/);
  if (squeezed) denseHits.push(squeezed[0]);
  const perMin = min > 0 ? concepts.length / min : 0;
  let pace = 'normal';
  const paceWhy = [];
  if (denseHits.length || (min > 0 && min < 3) || (concepts.length >= 3 && min < 10) || min >= 120) {
    pace = 'dense';
    if (denseHits.length) paceWhy.push(`title: ${denseHits.map((w) => `"${w}"`).join(' ')}`);
    if (min > 0 && min < 3) paceWhy.push('under 3 min');
    if (concepts.length >= 3 && min < 10) paceWhy.push(`${concepts.length} concepts in ${Math.round(min)} min`);
    if (min >= 120) paceWhy.push('a whole course in one video');
  } else if (slowHits.length && concepts.length <= 2 && min >= 4) {
    pace = 'slow';
    paceWhy.push(`${slowHits.map((w) => `"${w}"`).join(' ')}, ${concepts.length || 1} concept${concepts.length > 1 ? 's' : ''} over ${Math.round(min)} min`);
  } else {
    paceWhy.push(`${concepts.length} concept${concepts.length === 1 ? '' : 's'} in ${Math.round(min)} min, no speed words`);
  }
  why.push(`pace ${pace} (${paceWhy.join('; ')}${perMin ? `; ${perMin.toFixed(2)} concepts/min` : ''})`);

  // Kind.
  let kind = 'explainer';
  if (has(title, RECAP_SIGNALS).length && sec <= 360) kind = 'recap';
  else if (has(title, MOTIVATION_SIGNALS).length) kind = 'motivation';
  else if (level === 'advanced' || has(title, DEEP_SIGNALS).length || min >= 25) kind = 'deep_dive';
  else if (has(title, WORKED_SIGNALS).length) kind = 'worked_example';
  why.push(`kind ${kind}`);

  // Misconception: title only, so a passing mention in a description doesn't tag it.
  let misconception = null;
  for (const [id, words] of Object.entries(lex.misconceptions)) if (has(title, words).length) { misconception = id; break; }
  if (misconception) why.push(`targets ${misconception}`);

  // Prerequisites: everything below the video's level, plus its own level's entry for non-basic.
  const P = lex.prerequisites;
  const prerequisites = level === 'basic' ? (P.basic || []) : level === 'intermediate' ? (P.intermediate || []) : [...(P.intermediate || []), ...(P.advanced || [])];

  return { level, pace, kind, concepts, prerequisites, misconception_id: misconception, relevant, reason: why.join('; ') };
}

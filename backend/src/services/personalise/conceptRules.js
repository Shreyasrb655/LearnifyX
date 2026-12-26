// Which idea of a topic a student should do next, as pure functions (no DB), so every rule can be unit-tested and
// read out in a viva. An "idea" is a chapter of the topic's scene lesson: "Joins", "Locks and 2PL". Every way of
// teaching (approach) has the same chapters in the same order, so the evidence of all of them can be put together.
//
// Checks (nobody helps) decide:  an answered task of a finished test  ·  the drill questions on an idea, in "Check yourself"
//                                or in a recap
// Practice (Steve helps) does not decide, but it counts after a check that went wrong.
//   shown       the newest check was right, every question of it
//   needs_work  the newest check was not right, and the idea has not been practised since
//   practised   practised, and not checked since
//   One right query with ORDER BY ends an ordering mistake, but does not show the whole idea of ordering.
//   new         nothing yet. Not answered, or "I don't know this yet", is not a wrong answer: it stays new
//
// Next (first match wins, in the order of the lesson):  needs_work -> practise it  ·  new -> learn it  ·
// practised -> check it  ·  all shown -> done.  A topic without any evidence has no next idea: start the lesson.
// A topic test has tasks on some of the ideas only. Practised ideas it can check come first; the others need "Check yourself"
// (in_test: false), or a student with full marks would be sent to the same test for ever.
// Read only: scores, mastery and the knowledge estimate are not touched, and one topic says nothing about another.

/** The idea each task checks: task_key (tasks/bank.js) -> chapter id (scripts/content/ise4_*_scene.json). */
export const TASK_IDEA = {
  'agent-1': 'ch-agent-reflex', 'agent-2': 'ch-agent-reflex', 'agent-3': 'ch-agent-model', 'agent-e1': 'ch-agent-reflex', 'agent-e2': 'ch-agent-reflex',
  'search-1': 'ch-search-run', 'search-2': 'ch-search-run', 'search-3': 'ch-search-ucs', 'search-e1': 'ch-search-run', 'search-e2': 'ch-search-run',
  'sql-1': 'ch-filter', 'sql-2': 'ch-join', 'sql-3': 'ch-agg', 'sql-e1': 'ch-filter', 'sql-e2': 'ch-agg',
  'norm-1': 'ch-2nf', 'norm-2': 'ch-3nf', 'norm-3': 'ch-3nf', 'norm-e1': 'ch-2nf', 'norm-e2': 'ch-3nf',
};
/** Tasks that ask for more than their idea: norm-3 is about BCNF, which no chapter teaches. Right, it shows 3NF too; wrong, it says nothing about 3NF. */
const BEYOND = new Set(['norm-3']);

/** The idea behind ORDER BY. No task is about it alone, but the marking of a task that asks for an order tells it apart. */
export const ORDER_IDEA = 'ch-order';

/**
 * What the stored marking of an SQL answer (assessment_answers.rubric, tasks/logic/sqlTask.js) says about its order: 'right', 'wrong'
 * (the right columns and rows, in another order than asked), or null: no order was asked, more is wrong, or it cannot be read.
 */
export function orderOf(rubric) {
  let r = rubric;
  if (typeof r === 'string') try { r = JSON.parse(r); } catch { return null; }
  if (!Array.isArray(r?.steps)) return null;
  const ok = (label) => r.steps.find((x) => x?.label === label)?.ok;
  if (ok('The query runs') !== true || ok('Right number of columns') !== true || ok('Right rows') !== true) return null;
  return { true: 'right', false: 'wrong' }[ok('Rows in the asked order')] ?? null;
}

/** One drill over all ideas, in the order of the lesson ("Reasoning under Uncertainty"): its part for idea i has this id. */
export const drillPart = (id, i) => `${id}#${i + 1}`;

/** What every lesson step is about: Map(step id -> { idea, check }). check: the drill questions on that idea. */
export function stepIdeas(scene, approaches) {
  const chapters = scene?.chapters ?? [];
  const steps = new Map();
  const add = (list) => {
    if (list?.length !== chapters.length) return; // a recap runs over all ideas at once
    list.forEach((c, i) => (c.missions ?? []).forEach((m) => {
      if (!m.kind) steps.set(m.id, { idea: chapters[i].id, check: false });
    }));
  };
  add(chapters);
  for (const a of Object.values(approaches ?? {})) add(a?.chapters);
  const drills = (approaches?.recap_drill?.chapters ?? []).flatMap((c) => c.missions ?? []).filter((m) => m.kind === 'drill');
  chapters.forEach((c, i) => {
    if (drills.length === chapters.length) steps.set(drills[i].id, { idea: c.id, check: true });
    else if (drills.length === 1) steps.set(drillPart(drills[0].id, i), { idea: c.id, check: true });
  });
  if (drills.length === 1) steps.set(drills[0].id, { idea: null, check: true }); // the whole drill: all ideas at once
  return steps;
}

const time = (v) => new Date(v).getTime();

/**
 * scene, approaches: the lesson's content. answers: [{ task_key, is_correct, partial_score, rubric, at, kind }], answered tasks of finished
 * tests. missions: [{ mission_id, wrong_moves, at }], finished lesson steps. Both in any order.
 */
export function ideasOf({ scene, approaches, answers = [], missions = [] }) {
  const steps = stepIdeas(scene, approaches);
  const checks = new Map(); const practice = new Map();
  const newest = (map, id, x) => { const had = map.get(id); if (!had || time(x.at) >= time(had.at)) map.set(id, x); };
  let misordered = null; // the newest answer with the right rows in the wrong order, until a later answer has the order right
  for (const a of [...answers].sort((p, q) => time(p.at) - time(q.at))) {
    if (BEYOND.has(a.task_key) && !a.is_correct) continue;
    const id = TASK_IDEA[a.task_key]; const order = id ? orderOf(a.rubric) : null;
    if (order === 'wrong') misordered = { at: a.at, from: a.kind, right: false, order: true };
    else if (order === 'right' && misordered && time(a.at) > time(misordered.at)) misordered = null;
    // Only the order was wrong: what the task is about was right.
    const x = { at: a.at, from: a.kind, right: Boolean(a.is_correct) || order === 'wrong', partly: !a.is_correct && Number(a.partial_score) > 0 };
    const had = checks.get(id);
    // Two tasks of one test on the same idea: it is shown when both are right.
    if (id && had && time(had.at) === time(a.at) && !had.right) continue;
    if (id) newest(checks, id, x);
  }
  for (const m of [...missions].sort((p, q) => time(p.at) - time(q.at))) {
    const s = steps.get(m.mission_id);
    if (!s) continue;
    const right = Number(m.wrong_moves) === 0;
    // One drill over all ideas: without a miss it shows them all; a miss does not say on which idea, so it is practice.
    if (!s.idea) for (const c of scene.chapters) newest(right ? checks : practice, c.id, { at: m.at, from: 'drill', right });
    else if (s.check) newest(checks, s.idea, { at: m.at, from: 'drill', right, partly: true });
    else newest(practice, s.idea, { at: m.at });
  }
  if (misordered) newest(checks, ORDER_IDEA, misordered);
  return (scene?.chapters ?? []).map((c) => {
    const check = checks.get(c.id); const done = practice.get(c.id);
    const since = done && (!check || time(done.at) > time(check.at));
    const state = check?.right ? 'shown' : since ? 'practised' : check ? 'needs_work' : 'new';
    return { id: c.id, title: c.title, state, check: check ? { from: check.from, right: check.right, partly: check.partly, order: Boolean(check.order), at: check.at } : null };
  });
}

const TEST_NAME = { topic: 'your topic test', class_test: 'your class test', evaluation: 'your evaluation' };

function whyWork({ title, check }) {
  if (check.from === 'drill') return `You missed a question on "${title}" in your last check.`;
  if (check.order) return `In ${TEST_NAME[check.from] ?? 'your last test'}, your rows were right, but not in the order that was asked.`;
  return `In ${TEST_NAME[check.from] ?? 'your last test'}, the task on "${title}" was ${check.partly ? 'only partly right' : 'not right yet'}.`;
}

/**
 * The next idea: { kind: 'practise' | 'learn' | 'check' | 'done' | 'start', idea, title, reason }; a check also has in_test.
 * testTasks: the task keys the topic's own test can serve.
 */
export function nextIdea(ideas, testTasks = []) {
  const first = (state) => ideas.find((x) => x.state === state);
  if (!ideas.length || ideas.every((x) => x.state === 'new')) return { kind: 'start', idea: null, title: null, reason: null };
  const say = (kind, x, reason) => ({ kind, idea: x.id, title: x.title, reason });
  const work = first('needs_work');
  if (work) return say('practise', work, whyWork(work));
  const fresh = first('new');
  if (fresh) return say('learn', fresh, `You have not worked on "${fresh.title}" yet.`);
  const tested = new Set(testTasks.map((k) => TASK_IDEA[k]));
  const check = ideas.find((x) => x.state === 'practised' && tested.has(x.id)) ?? first('practised');
  if (check) return { ...say('check', check, `You practised "${check.title}". Now show it without help.`), in_test: tested.has(check.id) };
  return { kind: 'done', idea: null, title: null, reason: 'You have shown every idea of this topic on your own.' };
}

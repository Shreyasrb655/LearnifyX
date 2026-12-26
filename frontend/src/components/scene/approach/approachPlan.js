// Phase 11: turns a lesson + an approach into the plan the scene engine runs. No React, so the node
// harness (approach.test.mjs) plays exactly what the browser plays.
//
// discovery     = lesson.scene.chapters, unchanged.
// the other four = lesson.approaches.approaches[<name>].chapters. A chapter is still one scene; its
//   "missions" are steps: an ordinary mission, or a worked example / story panels / summary / drill.
// Misconceptions (lesson.approaches.misconceptions) carry a 1-2 mission mini-lesson; the engine detours
// into it when the same misconception fires twice, then returns to where the student was.

export const APPROACH_ORDER = ['worked_example', 'discovery', 'problem_first', 'story', 'recap_drill'];

export const APPROACH_META = {
  worked_example: { label: 'Worked examples', role: 'coach', blurb: 'Steve solves one first, then you try two like it.' },
  discovery: { label: 'Discovery', role: 'guide', blurb: 'Explore the scene and find the ideas yourself.' },
  problem_first: { label: 'Problem first', role: 'challenger', blurb: 'Start with a hard problem; theory only if you need it.' },
  story: { label: 'Story', role: 'storyteller', blurb: 'Solve a real-world case, one chapter at a time.' },
  recap_drill: { label: 'Recap and drill', role: 'quizmaster', blurb: 'A two-minute recap, then quick-fire questions.' },
};

// personalise-fixes 1: the guided variant of worked examples (weak, knowledge 45-61). Same content,
// faded: Steve plays only the first part of each worked example, then the student finishes it.
export const VARIANT_META = {
  guided: { label: 'Guided worked examples', blurb: 'Steve starts each example, you finish it.' },
};
export const GUIDED_INTRO = "You've got the basics, so I'll start you off and you finish it.";
/** Beats Steve plays in a guided worked example: the first half (at least 1, never all of 2+). */
export const guidedBeats = (n) => (n <= 1 ? n : Math.max(1, Math.min(n - 1, Math.ceil(n / 2))));

/**
 * A worked step, faded for the guided variant: Steve plays the first beats only, then it is the
 * student's turn. The skipped beats' actions (`rest`) are still applied when the student moves on,
 * so the next mission starts from the same scene state as after the full demo.
 */
export function fadeWorked(step, first) {
  const n = step.script?.length ?? 0;
  const keep = guidedBeats(n);
  return {
    ...step,
    title: step.title ? step.title.replace(/^Watch me:\s*/i, 'Start with me: ') : step.title,
    script: step.script.slice(0, keep),
    rest: step.script.slice(keep).flatMap((b) => (b.action ? [b.action].flat() : [])),
    faded: n - keep,
    guided: true,
    ...(first ? { intro: GUIDED_INTRO } : {}),
  };
}

/** The kind of a step (missions have no kind). */
export const stepKind = (m) => m?.kind ?? 'mission';
/** Steps the engine runs as players (Steve drives, the student watches or answers chips). */
export const PLAYER_KINDS = new Set(['worked', 'panels', 'summary', 'drill']);

/** The scene a step runs on: its own (a recap or drill that moves between scenes), else its chapter's. */
export const specOf = (chapter, i) => chapter.missions[i]?.scene ?? chapter.scene;

/**
 * Apply scene actions in order (one action or an array). { type: '@init', config? } starts the scene
 * fresh from the step's config (+ overrides): how a drill question or recap slide sets up its state
 * on scenes that have no 'setup' action of their own. { type: '@clear' } drops the selections the way
 * the engine does between missions (so replaying earlier missions' moves reaches their exact state).
 */
export function applyActions(mod, state, actions, config = {}) {
  let s = state;
  for (const a of Array.isArray(actions) ? actions : [actions]) {
    if (!a) continue;
    if (a.type === '@init') s = mod.init({ ...config, ...(a.config ?? {}) });
    else if (a.type === '@clear') s = mod.clearSelection ? mod.clearSelection(s) : s;
    else s = mod.reduce(s, a).state;
  }
  return s;
}

/** Which approaches a lesson can run (discovery whenever it has a scene). */
export function availableApproaches(lesson) {
  const extra = lesson?.approaches?.approaches ?? {};
  return APPROACH_ORDER.filter((a) => (a === 'discovery' ? Boolean(lesson?.scene?.chapters?.length) : Boolean(extra[a]?.chapters?.length)));
}

/**
 * The plan for one approach. kinds: the scene kinds this build can draw (a Set or an object); chapters
 * of other kinds are dropped, like usableChapters does for discovery.
 */
export function buildPlan(lesson, approach, kinds, { variant = null } = {}) {
  const has = (k) => (kinds instanceof Set ? kinds.has(k) : Boolean(kinds?.[k]));
  const usable = (chs) => (chs ?? []).filter((c) => has(c?.scene?.kind) && c.missions?.length && c.missions.every((m) => !m.scene || has(m.scene.kind)));
  const content = lesson?.approaches ?? {};
  const ap = approach === 'discovery' ? null : content.approaches?.[approach];
  const name = ap || approach === 'discovery' ? approach : 'discovery';
  const disc = usable(lesson?.scene?.chapters);
  // Every approach collects the topic's concepts exactly as discovery names them: an approach chapter
  // that matches a discovery chapter (same position, same number of chapters) owns that chapter's
  // concepts; a recap chapter owns all of them; a drill chapter none.
  const conceptsOf = (c) => c.missions.map((m) => m.concept_reveal).filter(Boolean);
  const own = (chs) => chs.map((c, i) => ({
    ...c,
    concepts: chs.length === disc.length ? conceptsOf(disc[i])
      : c.missions.some((m) => m.kind === 'summary') ? disc.flatMap(conceptsOf) : [],
  }));
  let chapters = name === 'discovery' ? disc : own(usable(ap.chapters));
  const guided = name === 'worked_example' && variant === 'guided';
  if (guided) {
    let first = true;
    chapters = chapters.map((c) => ({
      ...c,
      missions: c.missions.map((m) => {
        if (m.kind !== 'worked') return m;
        const out = fadeWorked(m, first);
        first = false;
        return out;
      }),
    }));
  }
  const triggers = {};
  if (name === 'discovery') for (const t of content.triggers ?? []) triggers[`${t.mission}:${t.chip}`] = t.misconception;
  const misconceptions = {};
  for (const [id, m] of Object.entries(content.misconceptions ?? {})) {
    if (m?.lesson && has(m.lesson.scene?.kind)) misconceptions[id] = { id, label: m.label, explain: m.explain, chapter: { id: `mc:${id}`, title: m.lesson.title, scene: m.lesson.scene, missions: m.lesson.missions } };
  }
  return {
    approach: name,
    ...APPROACH_META[name],
    ...(guided ? { variant: 'guided', ...VARIANT_META.guided } : { variant: null }),
    hintAfter: ap?.hint_after ?? 2,
    chapters,
    // Phase 3: the objective said at the start of each chapter (content: approaches.objectives, by the lesson's chapter id).
    // An approach chapter that matches a lesson chapter (same position) has that one; a recap or drill chapter has none.
    objectives: chapters.map((c, i) => (chapters.length === disc.length ? content.objectives?.[disc[i].id] ?? null : null)),
    misconceptions,
    triggers,
    // Each approach keeps its own resume point; discovery keeps the original key.
    progressKey: name === 'discovery' ? '' : `.${name}`,
  };
}

/**
 * "Check yourself": the drill questions of the recap, one step for each idea (chapter) of the lesson, on its live scene and
 * without a recap before it. Steve explains a miss and it comes back, but it counts. null when a topic has no drill for each
 * idea. The server knows the steps by their ids (backend conceptRules.js: stepIdeas, drillPart).
 */
export function buildCheck(lesson, kinds) {
  const plan = buildPlan(lesson, 'recap_drill', kinds);
  const ideas = lesson?.scene?.chapters ?? [];
  const drills = plan.approach === 'recap_drill' ? plan.chapters.flatMap((c) => c.missions.filter((m) => m.kind === 'drill').map((m) => ({ ...m, scene: specOf({ scene: c.scene, missions: [m] }, 0) }))) : [];
  let steps = drills;
  if (drills.length === 1 && ideas.length > 1 && drills[0].questions.length % ideas.length === 0) { // one drill over all ideas, in their order
    const n = drills[0].questions.length / ideas.length;
    steps = ideas.map((_, i) => ({ ...drills[0], id: `${drills[0].id}#${i + 1}`, questions: drills[0].questions.slice(i * n, (i + 1) * n) }));
  }
  if (!ideas.length || steps.length !== ideas.length) return null;
  return {
    ...plan, check: true, progressKey: '.check', misconceptions: {}, objectives: [], // no mini-lesson in the middle of it; the next lesson has it
    chapters: steps.map((m, i) => ({ id: `check:${ideas[i].id}`, title: ideas[i].title, scene: m.scene, missions: [{ ...m, title: ideas[i].title }], concepts: [] })),
  };
}

/** Where a chapter of the lesson (the server's "idea") is in this plan; -1 in a recap, which has other chapters. */
export const chapterOf = (lesson, plan, idea) => {
  const all = lesson?.scene?.chapters ?? [];
  return plan.chapters.length === all.length ? all.findIndex((c) => c.id === idea) : -1;
};

/** The other direction of chapterOf: the lesson chapter (the idea) that chapter i of this plan teaches, or null (a recap or drill). */
export const ideaOf = (lesson, plan, i) => {
  const all = lesson?.scene?.chapters ?? [];
  return plan?.chapters?.length === all.length ? all[i]?.id ?? null : null;
};

/** The misconception a predict chip fires: the chip's own mc, else a discovery trigger. */
export function chipMisconception(plan, mission, chip) {
  if (!chip || chip.id === mission?.predict?.answer) return null;
  return chip.mc ?? plan.triggers[`${mission.id}:${chip.id}`] ?? null;
}

// ---------- problem-first flow ----------
// A chapter is [challenge, theory..., extra challenge]. Theory missions are skipped unless the student
// fails the challenge twice or asks; then they run, and the flow returns to the challenge.

/** ctx: { theoryOpen, theoryDone, returnTo } for this chapter (the engine keeps one per chapter). */
export function nextMissionIndex(chapter, i, ctx = {}) {
  const ms = chapter.missions;
  const cur = ms[i];
  if (cur?.gate === 'theory' && ctx.returnTo != null && !ms.slice(i + 1).some((m) => m.gate === 'theory')) {
    return { index: ctx.returnTo, ctx: { ...ctx, theoryDone: true, returnTo: null } };
  }
  for (let j = i + 1; j < ms.length; j += 1) {
    if (ms[j].gate === 'theory' && !(ctx.theoryOpen && !ctx.theoryDone)) continue;
    return { index: j, ctx };
  }
  return { index: -1, ctx };
}

/** Open the theory missions of a chapter from mission i (a failed or skipped challenge). null = none to open. */
export function openTheory(chapter, i, ctx = {}) {
  if (ctx.theoryOpen && !ctx.theoryDone) return null;
  if (ctx.theoryDone) return null;
  const first = chapter.missions.findIndex((m) => m.gate === 'theory');
  if (first < 0) return null;
  return { index: first, ctx: { ...ctx, theoryOpen: true, returnTo: i } };
}

/** How many missions of a chapter the student will meet on the shortest path (for the mission dots). */
export const visibleMissions = (chapter, ctx = {}) => chapter.missions.filter((m) => m.gate !== 'theory' || (ctx.theoryOpen && !ctx.theoryDone) || ctx.theoryDone);

// ---------- misconceptions ----------
export const REMEDIATE_AFTER = 2;

/** Local count of fires since the last mini-lesson (used when the server can't be reached). */
export function trackMisconception(counts, id) {
  const n = (counts[id] ?? 0) + 1;
  return { counts: { ...counts, [id]: n }, count: n, remediate: n >= REMEDIATE_AFTER };
}
export const clearMisconception = (counts, id) => ({ ...counts, [id]: 0 });

// Validation for scene lessons (lessons.scene) and visual test questions (assessment_questions.presentation).
// Used by load_content.mjs before any DB work. Pure: returns nothing, pushes messages into `errors`.
//
// Scene lesson:
//   { version: 1, chapters: [chapter, ...], recap_intro?: string }
//   chapter  { id, title, scene: { kind: SCENE_KINDS, config?: object }, max_missions?: 6|7, missions: [3-5 missions, or up to max_missions] }
//   (a mission added to an existing chapter later carries added_later: true, and goes after the old ones)
//   mission  { id, arc: discover|apply|twist|predict, goal (<= 15 words, an action),
//              success: condition, steve: { start, success, progress?, hint?, wrong? },
//              highlight?: [element ids], hint_target?: id, demo?: { tap: id } | { drag: [from, to] },
//              predict?: { prompt, chips: [2-4 {id, label}], answer: chip id },
//              concept_reveal?: label, wrong?: [{ when: condition, line, highlight?: [ids] }],
//              narrate?: { <action type>: line }, on_start?: { type, ... } (a scene action applied when
//              the mission opens, e.g. the join twist bringing in new rows) }
//   Mission arc inside a chapter runs discover -> apply -> twist -> predict (each at least once, in
//   that order), and every chapter has at least one prediction.
//   condition: { path, op, value? } | { all: [conditions] } | { any: [conditions] } | { not: condition }
//
// Visual question: a normal question plus presentation { kind, ... } whose kind fixes the qtype:
//   tap_rows -> multi, join_pick -> multi, clause_order -> ordering, having_slider -> numeric,
//   count_entry -> numeric, venn_region -> mcq.
//   The presentation is sent to the browser, so it must never contain an answer.

export const SCENE_KINDS = [
  'sql_tables', 'sql_filter', 'sql_join', 'sql_sets', 'sql_aggregate', 'sql_order',
  'db_files', 'db_levels', 'db_models',
  'er_keys', 'er_build', 'er_map',
  'nf_atomic', 'nf_partial', 'nf_transitive', 'nf_bcnf',
  'txn_atomic', 'txn_interleave', 'txn_locks',
  'search_map', 'search_run', 'informed_grid', 'bayes_dots', 'ml_boundary',
  'agent_peas', 'agent_world', 'logic_world',
];
export const MISSION_ARCS = ['discover', 'apply', 'twist', 'predict'];
export const CONDITION_OPS = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'includes', 'set_eq', 'len_eq', 'len_gte', 'truthy', 'falsy'];
const NO_VALUE_OPS = ['truthy', 'falsy'];

export const PRESENTATION_QTYPE = {
  tap_rows: 'multi',
  join_pick: 'multi',
  clause_order: 'ordering',
  having_slider: 'numeric',
  count_entry: 'numeric',
  venn_region: 'mcq',
};
export const VENN_REGIONS = ['A_ONLY', 'BOTH', 'B_ONLY', 'NEITHER'];
const ANSWER_KEYS = /^(correct|answer|answers|solution|expected|is_correct)$/i;

const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const words = (s) => s.trim().split(/\s+/).length;

export function validateCondition(c, where, errors, depth = 0) {
  const err = (msg) => errors.push(`${where}: ${msg}`);
  if (!isObj(c)) return err('condition must be an object');
  if (depth > 6) return err('condition nests too deep');
  if ('all' in c || 'any' in c) {
    const list = c.all ?? c.any;
    if (!Array.isArray(list) || list.length === 0) return err('all/any needs a non-empty array');
    list.forEach((x, i) => validateCondition(x, `${where}.${'all' in c ? 'all' : 'any'}[${i}]`, errors, depth + 1));
    return undefined;
  }
  if ('not' in c) return validateCondition(c.not, `${where}.not`, errors, depth + 1);
  if (!isStr(c.path)) err('condition needs a path');
  if (!CONDITION_OPS.includes(c.op)) err(`op must be one of ${CONDITION_OPS.join('|')}`);
  else if (!NO_VALUE_OPS.includes(c.op) && !('value' in c)) err(`op ${c.op} needs a value`);
  return undefined;
}

function validateMission(m, where, errors, ids) {
  const err = (msg) => errors.push(`${where}: ${msg}`);
  if (!isObj(m)) return err('mission must be an object');
  if (!isStr(m.id)) err('id is required');
  else if (ids.has(m.id)) err(`duplicate mission id "${m.id}"`);
  else ids.add(m.id);
  if (!MISSION_ARCS.includes(m.arc)) err(`arc must be one of ${MISSION_ARCS.join('|')}`);
  if (!isStr(m.goal)) err('goal is required');
  else if (words(m.goal) > 15) err(`goal must be one line of at most 15 words (has ${words(m.goal)})`);
  validateCondition(m.success, `${where} success`, errors);
  const s = m.steve;
  if (!isObj(s)) err('steve lines are required');
  else {
    if (!isStr(s.start)) err('steve.start is required');
    if (!isStr(s.success)) err('steve.success is required');
    ['progress', 'hint', 'wrong'].forEach((k) => {
      if (s[k] !== undefined && !isStr(s[k])) err(`steve.${k} must be a string`);
    });
    Object.entries(s).forEach(([k, v]) => {
      if (isStr(v) && v.length > 220) err(`steve.${k} is over 220 characters (Steve speaks it aloud: keep it short)`);
    });
  }
  if (m.highlight !== undefined && !(Array.isArray(m.highlight) && m.highlight.every(isStr))) err('highlight must be an array of element ids');
  if (m.hint_target !== undefined && !isStr(m.hint_target)) err('hint_target must be an element id');
  if (m.demo !== undefined) {
    const d = m.demo;
    const ok = isObj(d) && (isStr(d.tap) || (Array.isArray(d.drag) && d.drag.length === 2 && d.drag.every(isStr)));
    if (!ok) err('demo must be {tap: id} or {drag: [fromId, toId]}');
  }
  if (m.predict !== undefined) {
    const p = m.predict;
    if (!isObj(p) || !isStr(p.prompt)) err('predict needs a prompt');
    else if (!Array.isArray(p.chips) || p.chips.length < 2 || p.chips.length > 4 || !p.chips.every((c) => isStr(c?.id) && isStr(c?.label)))
      err('predict.chips must be 2-4 {id, label}');
    else if (new Set(p.chips.map((c) => c.id)).size !== p.chips.length) err('predict chip ids must be unique');
    else if (!p.chips.some((c) => c.id === p.answer)) err('predict.answer must be one of the chip ids');
    else if (p.chips.some((c) => c.mc !== undefined && (!isStr(c.mc) || c.id === p.answer))) err('predict chip mc must be a misconception id, and never on the answer');
  }
  if (m.concept_reveal !== undefined && !(isStr(m.concept_reveal) && m.concept_reveal.length <= 60)) err('concept_reveal must be a label of at most 60 characters');
  if (m.wrong !== undefined) {
    if (!Array.isArray(m.wrong)) err('wrong must be an array');
    else m.wrong.forEach((w, i) => {
      if (!isObj(w) || !isStr(w.line)) return err(`wrong[${i}] needs a line`);
      validateCondition(w.when, `${where} wrong[${i}].when`, errors);
      if (w.highlight !== undefined && !(Array.isArray(w.highlight) && w.highlight.every(isStr))) err(`wrong[${i}].highlight must be element ids`);
      if (w.mc !== undefined && !isStr(w.mc)) err(`wrong[${i}].mc must be a misconception id`);
      if (w.edge !== undefined && typeof w.edge !== 'boolean') err(`wrong[${i}].edge must be true or false`);
      return undefined;
    });
  }
  if (m.added_later !== undefined && m.added_later !== true) err('added_later must be true when given');
  if (m.narrate !== undefined && !(isObj(m.narrate) && Object.values(m.narrate).every(isStr))) err('narrate must map action types to lines');
  const oneAction = (a) => isObj(a) && isStr(a.type);
  if (m.on_start !== undefined && !(oneAction(m.on_start) || (Array.isArray(m.on_start) && m.on_start.length > 0 && m.on_start.every(oneAction))))
    err('on_start must be a scene action {type, ...} or a list of them');
  return undefined;
}

export function validateScene(scene, where, errors) {
  const err = (msg) => errors.push(`${where}: ${msg}`);
  if (!isObj(scene)) return err('scene must be an object');
  if (scene.version !== 1) err('scene.version must be 1');
  if (!Array.isArray(scene.chapters) || scene.chapters.length === 0) return err('scene.chapters must be a non-empty array');
  const chapterIds = new Set();
  const missionIds = new Set();
  scene.chapters.forEach((ch, ci) => {
    const cw = `${where} chapter[${ci}] "${ch?.id ?? '?'}"`;
    if (!isObj(ch)) return errors.push(`${cw}: must be an object`);
    if (!isStr(ch.id)) errors.push(`${cw}: id is required`);
    else if (chapterIds.has(ch.id)) errors.push(`${cw}: duplicate chapter id`);
    else chapterIds.add(ch.id);
    if (!isStr(ch.title)) errors.push(`${cw}: title is required`);
    if (!isObj(ch.scene) || !SCENE_KINDS.includes(ch.scene.kind)) errors.push(`${cw}: scene.kind must be one of ${SCENE_KINDS.join('|')}`);
    else if (ch.scene.config !== undefined && !isObj(ch.scene.config)) errors.push(`${cw}: scene.config must be an object`);
    // Phase 4: a chapter may hold up to 7 missions only when it says so (max_missions: 6 or 7), and every mission past the
    // fifth must be marked added_later, so records saved before it existed still count the chapter as done.
    if (ch.max_missions !== undefined && !(Number.isInteger(ch.max_missions) && ch.max_missions >= 6 && ch.max_missions <= 7)) {
      return errors.push(`${cw}: max_missions must be 6 or 7`);
    }
    const most = ch.max_missions ?? 5;
    if (!Array.isArray(ch.missions) || ch.missions.length < 3 || ch.missions.length > most) {
      return errors.push(`${cw}: a chapter needs 3-${most} missions${most === 5 ? '' : ' (max_missions)'}`);
    }
    if (ch.missions.slice(5).some((m) => m?.added_later !== true)) errors.push(`${cw}: a mission past the fifth must be added_later`);
    ch.missions.forEach((m, mi) => validateMission(m, `${cw} mission[${mi}] "${m?.id ?? '?'}"`, errors, missionIds));
    // Arc: discover -> apply -> twist -> predict, each present, never going backwards.
    const arcs = ch.missions.map((m) => MISSION_ARCS.indexOf(m?.arc));
    if (arcs.every((a) => a >= 0)) {
      if (arcs.some((a, i) => i > 0 && a < arcs[i - 1])) errors.push(`${cw}: missions must follow the arc ${MISSION_ARCS.join(' -> ')}`);
      const missing = MISSION_ARCS.filter((_, i) => !arcs.includes(i));
      if (missing.length) errors.push(`${cw}: the arc is missing ${missing.join(', ')}`);
    }
    if (!ch.missions.some((m) => m?.predict)) errors.push(`${cw}: needs at least one prediction`);
    return undefined;
  });
  return undefined;
}

/** Paths of any keys inside the presentation that look like an answer. */
function answerKeys(v, at = 'presentation', out = []) {
  if (Array.isArray(v)) v.forEach((x, i) => answerKeys(x, `${at}[${i}]`, out));
  else if (isObj(v)) Object.entries(v).forEach(([k, x]) => {
    if (ANSWER_KEYS.test(k)) out.push(`${at}.${k}`);
    answerKeys(x, `${at}.${k}`, out);
  });
  return out;
}

function validateTables(tables, where, errors) {
  if (!Array.isArray(tables) || tables.length === 0) return errors.push(`${where}: presentation.tables must be a non-empty array`);
  tables.forEach((t, i) => {
    const tw = `${where} presentation.tables[${i}]`;
    if (!isStr(t?.name)) errors.push(`${tw}: name is required`);
    if (!Array.isArray(t?.columns) || !t.columns.every(isStr)) errors.push(`${tw}: columns must be strings`);
    if (!Array.isArray(t?.rows) || !t.rows.every((r) => Array.isArray(r?.cells) && r.cells.length === (t.columns?.length ?? -1)))
      errors.push(`${tw}: each row needs cells matching the columns`);
  });
  return undefined;
}

/** q has already passed the normal question checks; this adds the presentation rules. */
export function validatePresentation(q, where, errors) {
  const err = (msg) => errors.push(`${where}: ${msg}`);
  const p = q.presentation;
  if (!isObj(p)) return err('presentation must be an object');
  const want = PRESENTATION_QTYPE[p.kind];
  if (!want) return err(`presentation.kind must be one of ${Object.keys(PRESENTATION_QTYPE).join('|')}`);
  if (q.qtype !== want) err(`presentation ${p.kind} answers a ${want} question, not ${q.qtype}`);
  const leaks = answerKeys(p);
  if (leaks.length) err(`presentation is sent to the browser and must not carry an answer (${leaks.join(', ')})`);
  if (p.sql !== undefined && !isStr(p.sql)) err('presentation.sql must be a string');
  const optionKeys = (q.options ?? []).map((o) => o.key);

  switch (p.kind) {
    case 'tap_rows':
    case 'join_pick': {
      validateTables(p.tables, where, errors);
      const tapTable = (p.tables ?? []).find((t) => t?.name === p.tap_table);
      if (!tapTable) return err('presentation.tap_table must name one of the tables');
      const rowKeys = (tapTable.rows ?? []).map((r) => r.key);
      if (!rowKeys.every(isStr)) return err('every row in the tap table needs a key');
      if (rowKeys.length !== optionKeys.length || !rowKeys.every((k) => optionKeys.includes(k)))
        err(`the tap table's row keys (${rowKeys.join(',')}) must be exactly the option keys (${optionKeys.join(',')})`);
      break;
    }
    case 'clause_order':
      if (p.lanes !== undefined && !(Array.isArray(p.lanes) && p.lanes.every(isStr))) err('presentation.lanes must be strings');
      break;
    case 'having_slider': {
      const s = p.slider;
      if (!isObj(s) || !isNum(s.min) || !isNum(s.max) || !isNum(s.step) || s.step <= 0 || s.min >= s.max) err('presentation.slider needs min < max and step > 0');
      else if (s.format !== undefined && !['k', 'plain', 'percent'].includes(s.format)) err('presentation.slider.format must be k|plain|percent');
      if (p.dots_note !== undefined && !isStr(p.dots_note)) err('presentation.dots_note must be a string');
      if (!Array.isArray(p.groups) || p.groups.length < 2 || !p.groups.every((g) => isStr(g?.label) && Array.isArray(g?.values) && g.values.every(isNum)))
        err('presentation.groups must be [{label, values: [numbers]}] (at least 2)');
      break;
    }
    case 'count_entry':
      validateTables(p.tables, where, errors);
      if (!isStr(p.sql)) err('count_entry needs the query in presentation.sql');
      if (p.count_label !== undefined && !isStr(p.count_label)) err('presentation.count_label must be a string');
      break;
    case 'venn_region':
      if (!optionKeys.every((k) => VENN_REGIONS.includes(k))) err(`venn option keys must be regions: ${VENN_REGIONS.join('|')}`);
      if (!isObj(p.sets) || !isStr(p.sets.a?.label) || !isStr(p.sets.b?.label)) err('presentation.sets needs a and b, each with a label');
      break;
    default:
  }
  return undefined;
}

// ---------------- Phase 11: approaches (lessons.approaches) ----------------
//   { version: 1,
//     misconceptions: { <id>: { label, explain, lesson: { title, scene: {kind, config?}, missions: [1-2 missions] } } },
//     triggers?: [{ mission: <discovery mission id>, chip: <its wrong predict chip id>, misconception: <id> }],
//     approaches: { worked_example?|problem_first?|story?|recap_drill?: { role?, hint_after?, chapters: [chapter] } } }
//   An approach chapter is { id, title, scene, missions: [1-6 steps] }; a step is a mission (as above,
//   plus frame?, gate?: 'theory', challenge?, extra?, why?: { prompt, chips, answer, explain }) or one of:
//     worked  { id, kind, title, setup?: action, script: [2-8 { line, target?, action? }], concept_reveal?, expect? }
//     panels  { id, kind, title, panels: [2-3 { icon, title, text, setup? }] }
//     summary { id, kind, title, slides: [1-10 { label, line, setup?, ms }] } (an approach's summaries: 90-150 s in all)
//     drill   { id, kind, title, questions: [2-10 { id, prompt, setup?, chips: [2-4 {id, label, mc?}], answer, explain, check? }] }
//             (an approach's drills: 8-10 questions in all)
//   Any step may carry scene: { kind, config? } to run on another scene than its chapter's (a recap
//   or drill that walks through several scenes). setup / on_start / a script action may be one
//   action or a list; { type: '@init', config? } starts the scene fresh. A mission may carry
//   reject_mc: { <action type>: <misconception> } so a move the scene itself rejects is tagged too.
//   mc (on a wrong rule or a chip) tags a misconception; every id used must be defined, 2-3 per topic.
//   Discovery is the scene itself, unchanged: `triggers` map its existing wrong prediction chips to misconceptions.

export const APPROACH_KINDS = ['worked_example', 'problem_first', 'story', 'recap_drill'];
export const STEP_KINDS = ['mission', 'worked', 'panels', 'summary', 'drill'];
export const PANEL_ICONS = ['stethoscope', 'flask', 'question', 'snow', 'sun', 'doctor', 'mail', 'shield', 'bank', 'map', 'database', 'cart', 'users', 'book'];

function validateChips(chips, answer, where, errors, mcs) {
  if (!Array.isArray(chips) || chips.length < 2 || chips.length > 4 || !chips.every((c) => isStr(c?.id) && isStr(c?.label))) return errors.push(`${where}: chips must be 2-4 {id, label}`);
  if (new Set(chips.map((c) => c.id)).size !== chips.length) errors.push(`${where}: chip ids must be unique`);
  if (!chips.some((c) => c.id === answer)) errors.push(`${where}: answer must be one of the chip ids`);
  chips.forEach((c) => {
    if (c.mc === undefined) return;
    if (c.id === answer) errors.push(`${where}: the answer chip must not carry a misconception`);
    if (!mcs.has(c.mc)) errors.push(`${where}: unknown misconception "${c.mc}"`);
  });
  return undefined;
}

// A scene action, or a list of them; { type: '@init', config? } starts the scene fresh (Phase 11).
const isAction = (a) => (Array.isArray(a) ? a.length > 0 && a.every((x) => isObj(x) && isStr(x.type)) : isObj(a) && isStr(a.type));

function validateStep(st, where, errors, ids, mcs) {
  const err = (msg) => errors.push(`${where}: ${msg}`);
  const kind = st?.kind ?? 'mission';
  if (!STEP_KINDS.includes(kind)) return err(`kind must be one of ${STEP_KINDS.join('|')}`);
  if (st?.scene !== undefined && !(isObj(st.scene) && SCENE_KINDS.includes(st.scene.kind) && (st.scene.config === undefined || isObj(st.scene.config))))
    err(`scene must be { kind: ${SCENE_KINDS.join('|')}, config? }`);
  if (kind === 'mission') {
    validateMission(st, where, errors, ids);
    if (st.reject_mc !== undefined) {
      if (!isObj(st.reject_mc)) err('reject_mc must map a rejected action type to a misconception');
      else Object.values(st.reject_mc).forEach((x) => { if (!mcs.has(x)) err(`reject_mc: unknown misconception "${x}"`); });
    }
    (st.wrong ?? []).forEach((w, i) => { if (w?.mc && !mcs.has(w.mc)) err(`wrong[${i}]: unknown misconception "${w.mc}"`); });
    (st.predict?.chips ?? []).forEach((c) => { if (c?.mc && !mcs.has(c.mc)) err(`predict: unknown misconception "${c.mc}"`); });
    if (st.frame !== undefined && !(isStr(st.frame) && st.frame.length <= 120)) err('frame must be a line of at most 120 characters');
    if (st.gate !== undefined && st.gate !== 'theory') err("gate must be 'theory'");
    if (st.why !== undefined) {
      if (!isObj(st.why) || !isStr(st.why.prompt) || !isStr(st.why.explain)) err('why needs a prompt and an explain line');
      else validateChips(st.why.chips, st.why.answer, `${where} why`, errors, mcs);
    }
    return undefined;
  }
  if (!isStr(st.id)) err('id is required');
  else if (ids.has(st.id)) err(`duplicate step id "${st.id}"`);
  else ids.add(st.id);
  if (!isStr(st.title)) err('title is required');
  if (st.setup !== undefined && !isAction(st.setup)) err('setup must be a scene action');
  if (kind === 'worked') {
    if (!Array.isArray(st.script) || st.script.length < 2 || st.script.length > 8) return err('script needs 2-8 beats');
    st.script.forEach((b, i) => {
      if (!isStr(b?.line) || b.line.length > 220) err(`script[${i}].line is required (at most 220 characters)`);
      if (b?.action !== undefined && !isAction(b.action)) err(`script[${i}].action must be a scene action`);
      if (b?.target !== undefined && !isStr(b.target)) err(`script[${i}].target must be an element id`);
    });
    if (st.concept_reveal !== undefined && !(isStr(st.concept_reveal) && st.concept_reveal.length <= 60)) err('concept_reveal must be at most 60 characters');
  } else if (kind === 'panels') {
    if (!Array.isArray(st.panels) || st.panels.length < 2 || st.panels.length > 3) return err('panels needs 2-3 panels');
    st.panels.forEach((p, i) => {
      if (!isStr(p?.title) || !isStr(p?.text) || p.text.length > 220) err(`panels[${i}] needs a title and text (at most 220 characters)`);
      if (!PANEL_ICONS.includes(p?.icon)) err(`panels[${i}].icon must be one of ${PANEL_ICONS.join('|')}`);
      if (p?.setup !== undefined && !isAction(p.setup)) err(`panels[${i}].setup must be a scene action`);
    });
  } else if (kind === 'summary') {
    if (!Array.isArray(st.slides) || st.slides.length < 1 || st.slides.length > 10) return err('summary needs 1-10 slides');
    st.slides.forEach((s, i) => {
      if (!isStr(s?.label) || s.label.length > 60) err(`slides[${i}].label is required (at most 60 characters)`);
      if (!isStr(s?.line) || s.line.length > 220) err(`slides[${i}].line is required (at most 220 characters)`);
      if (!isNum(s?.ms) || s.ms < 5000) err(`slides[${i}].ms must be at least 5000`);
      if (s?.setup !== undefined && !isAction(s.setup)) err(`slides[${i}].setup must be a scene action`);
    });

  } else if (kind === 'drill') {
    if (!Array.isArray(st.questions) || st.questions.length < 1 || st.questions.length > 10) return err('a drill step needs 1-10 questions');
    const qids = new Set();
    st.questions.forEach((q, i) => {
      const qw = `${where} questions[${i}]`;
      if (!isStr(q?.id) || qids.has(q.id)) errors.push(`${qw}: needs a unique id`);
      else qids.add(q.id);
      if (!isStr(q?.prompt) || !isStr(q?.explain)) errors.push(`${qw}: needs a prompt and an explain line`);
      if (q?.setup !== undefined && !isAction(q.setup)) errors.push(`${qw}: setup must be a scene action`);
      validateChips(q?.chips, q?.answer, qw, errors, mcs);
      if (q?.check !== undefined && !(isObj(q.check) && isStr(q.check.path) && (isNum(q.check.near) || 'value' in q.check))) errors.push(`${qw}: check must be { path, near } or { path, value }`);
    });
  }
  return undefined;
}

function validateApproachChapter(ch, where, errors, ids, mcs, { min = 1, max = 6 } = {}) {
  if (!isObj(ch)) return errors.push(`${where}: must be an object`);
  if (!isStr(ch.id)) errors.push(`${where}: id is required`);
  if (!isStr(ch.title)) errors.push(`${where}: title is required`);
  if (!isObj(ch.scene) || !SCENE_KINDS.includes(ch.scene.kind)) errors.push(`${where}: scene.kind must be one of ${SCENE_KINDS.join('|')}`);
  else if (ch.scene.config !== undefined && !isObj(ch.scene.config)) errors.push(`${where}: scene.config must be an object`);
  if (!Array.isArray(ch.missions) || ch.missions.length < min || ch.missions.length > max) return errors.push(`${where}: needs ${min}-${max} steps`);
  ch.missions.forEach((m, i) => validateStep(m, `${where} step[${i}] "${m?.id ?? '?'}"`, errors, ids, mcs));
  return undefined;
}

/** scene: the topic's discovery scene (for trigger checks and mission-id clashes), or null to skip those. */
export function validateApproaches(a, where, errors, scene) {
  const err = (msg) => errors.push(`${where} approaches: ${msg}`);
  if (!isObj(a)) return err('must be an object');
  if (a.version !== 1) err('version must be 1');
  const mcs = new Set(Object.keys(isObj(a.misconceptions) ? a.misconceptions : {}));
  if (mcs.size < 2 || mcs.size > 3) err(`define 2-3 misconceptions (has ${mcs.size})`);
  const ids = new Set((scene?.chapters ?? []).flatMap((c) => (c.missions ?? []).map((m) => m.id)));
  Object.entries(a.misconceptions ?? {}).forEach(([id, m]) => {
    const mw = `${where} misconception "${id}"`;
    if (!isObj(m) || !isStr(m.label) || m.label.length > 80 || !isStr(m.explain)) return errors.push(`${mw}: needs a label (at most 80 characters) and explain`);
    if (!isObj(m.lesson) || !isStr(m.lesson.title)) return errors.push(`${mw}: needs a lesson { title, scene, missions }`);
    validateApproachChapter({ id: `mc:${id}`, ...m.lesson }, `${mw} lesson`, errors, ids, mcs, { min: 1, max: 2 });
    if ((m.lesson.missions ?? []).some((s) => (s?.kind ?? 'mission') !== 'mission')) errors.push(`${mw}: a mini-lesson is 1-2 missions`);
    return undefined;
  });
  // Phase 3: one objective for each chapter (idea) of the lesson, said at the start of that chapter in every approach.
  if (a.objectives !== undefined) {
    if (!isObj(a.objectives)) err('objectives must map chapter ids to one line each');
    else {
      Object.entries(a.objectives).forEach(([id, line]) => {
        if (scene?.chapters && !scene.chapters.some((c) => c.id === id)) err(`objectives: "${id}" is not a chapter of the lesson`);
        if (!isStr(line) || words(line) > 15) err(`objectives.${id}: one line of at most 15 words`);
        else if (!/^[A-Z][a-z]+\b/.test(line) || /^(Learn|Understand|Know|Study)\b/.test(line)) err(`objectives.${id}: start with what the student will do (not "Learn ...")`);
      });
      (scene?.chapters ?? []).forEach((c) => { if (!isStr(a.objectives[c.id])) err(`objectives: chapter "${c.id}" has none`); });
    }
  }
  if (a.triggers !== undefined && !Array.isArray(a.triggers)) err('triggers must be an array');
  else if (a.triggers !== undefined && scene) {
    a.triggers.forEach((t, i) => {
      const m = (scene.chapters ?? []).flatMap((c) => c.missions ?? []).find((x) => x.id === t?.mission);
      if (!m) return err(`triggers[${i}]: "${t?.mission}" is not a discovery mission`);
      if (!m.predict?.chips?.some((c) => c.id === t.chip) || m.predict.answer === t.chip) err(`triggers[${i}]: chip "${t.chip}" must be a wrong prediction chip of ${t.mission}`);
      if (!mcs.has(t.misconception)) err(`triggers[${i}]: unknown misconception "${t.misconception}"`);
      return undefined;
    });
  }
  if (!isObj(a.approaches) || !Object.keys(a.approaches).length) return err('approaches must name at least one approach');
  Object.entries(a.approaches).forEach(([name, ap]) => {
    const aw = `${where} approach ${name}`;
    if (!APPROACH_KINDS.includes(name)) return errors.push(`${aw}: must be one of ${APPROACH_KINDS.join('|')} (discovery is the scene itself)`);
    if (!isObj(ap) || !Array.isArray(ap.chapters) || !ap.chapters.length) return errors.push(`${aw}: needs chapters`);
    if (ap.hint_after !== undefined && ![1, 2].includes(ap.hint_after)) errors.push(`${aw}: hint_after must be 1 or 2`);
    const chIds = new Set();
    ap.chapters.forEach((ch, i) => {
      if (chIds.has(ch?.id)) errors.push(`${aw} chapter[${i}]: duplicate chapter id`);
      chIds.add(ch?.id);
      validateApproachChapter(ch, `${aw} chapter[${i}] "${ch?.id ?? '?'}"`, errors, ids, mcs);
    });
    // Approaches change HOW, never WHAT: every scene of the discovery lesson appears in every approach.
    if (scene?.chapters) {
      const used = new Set(ap.chapters.flatMap((c) => [c?.scene?.kind, ...(c?.missions ?? []).map((m) => m?.scene?.kind)]));
      const missing = [...new Set(scene.chapters.map((c) => c.scene?.kind))].filter((k) => !used.has(k));
      if (missing.length) errors.push(`${aw}: must cover every concept of the topic; missing scenes ${missing.join(', ')}`);
    }
    const steps = ap.chapters.flatMap((c) => c.missions ?? []);
    const has = (k) => steps.some((s) => (s?.kind ?? 'mission') === k);
    if (name === 'worked_example' && !ap.chapters.every((c) => c.missions?.[0]?.kind === 'worked')) errors.push(`${aw}: every chapter opens with a worked example`);
    if (name === 'story' && !ap.chapters.every((c) => c.missions?.[0]?.kind === 'panels')) errors.push(`${aw}: every chapter opens with story panels`);
    if (name === 'story') ap.chapters.forEach((c, i) => {
      const st = c.story;
      if (!isObj(st) || !isStr(st.character) || !PANEL_ICONS.includes(st.icon) || !isStr(st.situation) || st.situation.length > 140)
        errors.push(`${aw} chapter[${i}]: needs story { character, icon, situation (at most 140 characters) } for the story strip`);
    });
    if (name === 'recap_drill') {
      if (!(has('summary') && has('drill'))) errors.push(`${aw}: needs a summary and a drill`);
      // The summary may run over several scenes (one step each) but is about two minutes in all;
      // the drill likewise has 8-10 questions in all.
      const ms = steps.filter((x) => x?.kind === 'summary').reduce((n, x) => n + (x.slides ?? []).reduce((k, y) => k + (y?.ms ?? 0), 0), 0);
      if (ms < 90000 || ms > 150000) errors.push(`${aw}: the recap runs about 2 minutes: 90-150 s in all (has ${Math.round(ms / 1000)} s)`);
      const qs = steps.filter((x) => x?.kind === 'drill').reduce((n, x) => n + (x.questions?.length ?? 0), 0);
      if (qs < 8 || qs > 10) errors.push(`${aw}: the drill has 8-10 questions in all (has ${qs})`);
    }
    if (name === 'problem_first') {
      ap.chapters.forEach((c, i) => {
        const ms = c.missions ?? [];
        if (!ms[0]?.challenge) errors.push(`${aw} chapter[${i}]: opens with a challenge mission`);
        if (!ms.some((m) => m?.gate === 'theory')) errors.push(`${aw} chapter[${i}]: needs theory missions (gate: 'theory')`);
        if (!ms.some((m) => m?.extra)) errors.push(`${aw} chapter[${i}]: needs an extra challenge`);
        ms.filter((m) => (m?.kind ?? 'mission') === 'mission').forEach((m) => { if (!m.predict) errors.push(`${aw} ${m.id}: problem-first predicts before every mission`); });
      });
    }
    return undefined;
  });
  return undefined;
}

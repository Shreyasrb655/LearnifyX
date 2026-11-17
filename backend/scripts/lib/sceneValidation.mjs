// Validation for scene lessons (lessons.scene) and visual test questions (assessment_questions.presentation).
// Used by load_content.mjs before any DB work. Pure: returns nothing, pushes messages into `errors`.
//
// Scene lesson:
//   { version: 1, chapters: [chapter, ...], recap_intro?: string }
//   chapter  { id, title, scene: { kind: SCENE_KINDS, config?: object }, missions: [3-5 missions] }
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
  'nf_atomic', 'nf_partial', 'nf_transitive',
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
  }
  if (m.concept_reveal !== undefined && !(isStr(m.concept_reveal) && m.concept_reveal.length <= 60)) err('concept_reveal must be a label of at most 60 characters');
  if (m.wrong !== undefined) {
    if (!Array.isArray(m.wrong)) err('wrong must be an array');
    else m.wrong.forEach((w, i) => {
      if (!isObj(w) || !isStr(w.line)) return err(`wrong[${i}] needs a line`);
      validateCondition(w.when, `${where} wrong[${i}].when`, errors);
      if (w.highlight !== undefined && !(Array.isArray(w.highlight) && w.highlight.every(isStr))) err(`wrong[${i}].highlight must be element ids`);
      return undefined;
    });
  }
  if (m.narrate !== undefined && !(isObj(m.narrate) && Object.values(m.narrate).every(isStr))) err('narrate must map action types to lines');
  if (m.on_start !== undefined && !(isObj(m.on_start) && isStr(m.on_start.type))) err('on_start must be a scene action {type, ...}');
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
    if (!Array.isArray(ch.missions) || ch.missions.length < 3 || ch.missions.length > 5) {
      return errors.push(`${cw}: a chapter needs 3-5 missions`);
    }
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

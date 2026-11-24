// Idempotent content loader: topics + lessons + assessment_questions for one or more subjects.
// Usage (from backend/): node scripts/load_content.mjs <file.json> [--dry-run] [--source ai_reviewed|ai_generated|manual]
//   --source sets lessons.source and assessment_questions.source (default ai_reviewed). Use ai_generated
//   for drafts that haven't been reviewed yet.
// The file holds one subject object or an array of them:
//   { branch, semester, cycle?, subject, pool?, topics: [{ name, order, difficulty, lesson?, questions? }] }
//   or { pool: "evaluation", subjects: [ ...subject objects ] } to apply one pool to every subject.
// Rules:
//   - subject resolved by (branch, semester, name); sem 3-8 require cycle IS NULL. Not found or
//     ambiguous -> stop with an error, never guess.
//   - topic upserted by (subject_id, name), setting order_index + difficulty.
//   - lesson upserted (one per topic), source=<--source>, is_published=1.
//   - questions inserted (source=<--source>, is_active=1) unless the same prompt already exists
//     for that topic.
//   - everything is validated before any DB work; one transaction per subject.
// Evaluation pool ("pool": "evaluation", top-level or per subject): questions go in with
// is_evaluation=1 (the one-time diagnostic, never served in topic tests). Topics must already
// exist, they are never created or changed, and lessons are not touched. Dedupe is by
// (topic_id, prompt) within the evaluation pool.
// Lesson flow steps: a topic may carry `steps` (a sibling of `lesson`, i.e. topic.steps) - the ordered
// step-by-step flow written to lessons.steps as JSON. Each step: { id (unique string), type, ... }
//   concept    { title, body_md, visual?: {kind: code|image|table, ...}, reveal_md? }
//   widget     { widget (lessonWidgetsById key), intro_md? }
//   checkpoint { question: {qtype: mcq|numeric|fill_blank|ordering, prompt, options?, correct},
//                hints: [1-3 strings], praise, explanation_md, widget? }
//   predict    { prompt, question: {qtype, options?, correct}, reveal_md, praise }   (never gates)
//   token_assembly { prompt, skeleton (text with blanks {{1}}..{{n}} in order), tokens: [unique strings],
//                solution: [n distinct tokens, one per blank], hints: [1-3], praise, explanation_md,
//                live_output?: {kind: 'sql'} }
// Any step may carry steve_line (<=160 chars): Steve's line when it loads. The first step must be a
// predict, widget or token_assembly (a flow opens with something to do, not to read).
// Steps need the topic's lesson in the same file. When `steps` is absent, lessons.steps is left as-is.
// Scene lesson: a topic may carry `scene` (topic.scene, a sibling of `lesson`): chapters of missions,
// written to lessons.scene. Rules in lib/sceneValidation.mjs. The lesson may come from this file or
// already exist in the DB (a scene-only file never touches the lesson's text). Absent = left as-is.
// Approaches (Phase 11): a topic may carry `approaches` (topic.approaches): the worked_example /
// problem_first / story / recap_drill content and the topic's misconceptions, written to
// lessons.approaches. Rules in lib/sceneValidation.mjs (validateApproaches). The discovery approach is the
// scene itself (its triggers are checked against the topic's scene in the same file, or the DB's).
// Needs the lesson (from this file or the DB). Absent = left as-is.
// Visual test questions: a topic-pool question may carry `presentation` (see lib/sceneValidation.mjs);
// it goes into the topic's visual test pool instead of the standard topic test. Never in the evaluation.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import pool from '../src/config/database.js';
import { validateApproaches, validatePresentation, validateScene } from './lib/sceneValidation.mjs';

const TOPIC_DIFFICULTIES = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'];
const Q_DIFFICULTIES = ['easy', 'medium', 'hard'];
const OPTION_TYPES = ['mcq', 'multi', 'ordering'];
const NO_OPTION_TYPES = ['fill_blank', 'numeric', 'code_output'];
const POOLS = ['topic', 'evaluation'];
const STEP_TYPES = ['concept', 'widget', 'checkpoint', 'predict', 'token_assembly'];
const OPENER_TYPES = ['predict', 'widget', 'token_assembly'];
const LIVE_OUTPUT_KINDS = ['sql'];
const CHECKPOINT_QTYPES = ['mcq', 'numeric', 'fill_blank', 'ordering'];
const VISUAL_KINDS = ['code', 'image', 'table'];

const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const samePrompt = (a, b) => a.trim().replace(/\s+/g, ' ') === b.trim().replace(/\s+/g, ' ');

// ---------- validation ----------

function validateQuestion(q, where, errors) {
  const err = (msg) => errors.push(`${where}: ${msg}`);
  if (!Q_DIFFICULTIES.includes(q.difficulty)) err(`difficulty must be one of ${Q_DIFFICULTIES.join('|')}`);
  if (!isStr(q.prompt)) err('prompt is required');

  const qtype = q.qtype;
  if (![...OPTION_TYPES, ...NO_OPTION_TYPES].includes(qtype)) return err(`unknown qtype "${qtype}"`);

  let keys = [];
  if (OPTION_TYPES.includes(qtype)) {
    if (!Array.isArray(q.options) || q.options.length < 2) return err(`${qtype} needs at least 2 options`);
    if (!q.options.every((o) => o && isStr(o.key) && isStr(o.text))) return err('each option needs a key and text');
    keys = q.options.map((o) => o.key);
    if (new Set(keys).size !== keys.length) return err('option keys must be unique');
  } else if (q.options !== undefined && q.options !== null) {
    return err(`${qtype} must not have options`);
  }

  const c = q.correct;
  switch (qtype) {
    case 'mcq':
      if (!isStr(c) || !keys.includes(c)) err(`correct must be one option key (${keys.join(',')})`);
      break;
    case 'multi':
      if (!Array.isArray(c) || c.length === 0 || new Set(c).size !== c.length || !c.every((k) => keys.includes(k)))
        err('correct must be a non-empty array of distinct option keys');
      break;
    case 'ordering':
      if (!Array.isArray(c) || c.length !== keys.length || new Set(c).size !== c.length || !c.every((k) => keys.includes(k)))
        err('correct must list every option key exactly once');
      break;
    case 'fill_blank':
      if (!Array.isArray(c) || c.length === 0 || !c.every(isStr)) err('correct must be a non-empty array of accepted answers');
      break;
    case 'numeric':
      if (!c || typeof c !== 'object' || Array.isArray(c) || !isNum(c.value) || !isNum(c.tolerance) || c.tolerance < 0
        || !(c.unit === undefined || c.unit === null || typeof c.unit === 'string'))
        err('correct must be {value:number, tolerance:number>=0, unit?:string|null}');
      break;
    case 'code_output':
      if (!isStr(c)) err('correct must be the expected output string');
      break;
  }
}

function validateLesson(l, where, errors) {
  const err = (msg) => errors.push(`${where}: ${msg}`);
  if (!isStr(l.title)) err('lesson.title is required');
  if (l.sections !== undefined && !(Array.isArray(l.sections) && l.sections.every((s) => isStr(s?.heading) && isStr(s?.body_md))))
    err('lesson.sections must be [{heading, body_md}]');
  if (l.worked_examples !== undefined && !(Array.isArray(l.worked_examples)
    && l.worked_examples.every((w) => isStr(w?.title) && isStr(w?.problem) && isStr(w?.solution_md))))
    err('lesson.worked_examples must be [{title, problem, solution_md}]');
  if (l.key_points !== undefined && !(Array.isArray(l.key_points) && l.key_points.every(isStr)))
    err('lesson.key_points must be an array of strings');
}

function validateSteps(steps, where, errors) {
  const err = (msg) => errors.push(`${where}: ${msg}`);
  if (!Array.isArray(steps) || steps.length === 0) return err('steps must be a non-empty array');
  // A flow opens with something the student does, never a block of reading.
  if (!OPENER_TYPES.includes(steps[0]?.type)) err(`steps[0] must be one of ${OPENER_TYPES.join('|')} (an interactive opener)`);
  const ids = new Set();
  steps.forEach((st, i) => {
    const sw = `steps[${i}] "${st?.id ?? '?'}"`;
    if (!st || typeof st !== 'object') return err(`${sw}: must be an object`);
    if (!isStr(st.id)) err(`${sw}: id is required`);
    else if (ids.has(st.id)) err(`${sw}: duplicate step id`);
    else ids.add(st.id);
    if (!STEP_TYPES.includes(st.type)) return err(`${sw}: type must be one of ${STEP_TYPES.join('|')}`);
    // Steve's one line when the step loads (optional; the app builds one from the step when absent).
    if (st.steve_line !== undefined && !(isStr(st.steve_line) && st.steve_line.length <= 160)) err(`${sw}: steve_line must be a string of at most 160 characters`);
    if (st.type === 'concept') {
      if (!isStr(st.title)) err(`${sw}: concept needs a title`);
      if (!isStr(st.body_md)) err(`${sw}: concept needs body_md`);
      if (st.reveal_md !== undefined && !isStr(st.reveal_md)) err(`${sw}: reveal_md must be a string`);
      if (st.visual !== undefined && !(st.visual && VISUAL_KINDS.includes(st.visual.kind)))
        err(`${sw}: visual.kind must be one of ${VISUAL_KINDS.join('|')}`);
    } else if (st.type === 'widget') {
      if (!isStr(st.widget)) err(`${sw}: widget step needs a widget id`);
      if (st.intro_md !== undefined && !isStr(st.intro_md)) err(`${sw}: intro_md must be a string`);
    } else if (st.type === 'predict') {
      if (!isStr(st.prompt)) err(`${sw}: predict needs a prompt`);
      const q = st.question;
      if (!q || typeof q !== 'object') err(`${sw}: predict needs a question`);
      else if (!CHECKPOINT_QTYPES.includes(q.qtype)) err(`${sw}: question.qtype must be one of ${CHECKPOINT_QTYPES.join('|')}`);
      // The prompt lives on the step; the question carries options + the correct key.
      else validateQuestion({ difficulty: 'easy', prompt: st.prompt, ...q }, `${where} ${sw} question`, errors);
      if (!isStr(st.reveal_md)) err(`${sw}: predict needs reveal_md`);
      if (!isStr(st.praise)) err(`${sw}: praise is required`);
    } else if (st.type === 'token_assembly') {
      if (!isStr(st.prompt)) err(`${sw}: token_assembly needs a prompt`);
      const markers = isStr(st.skeleton) ? [...st.skeleton.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])) : null;
      if (!markers || markers.length === 0) err(`${sw}: skeleton needs at least one {{1}} blank`);
      else if (!markers.every((n, k) => n === k + 1)) err(`${sw}: skeleton blanks must be numbered {{1}}..{{${markers.length}}} in order`);
      const tokensOk = Array.isArray(st.tokens) && st.tokens.length > 0 && st.tokens.every(isStr);
      if (!tokensOk) err(`${sw}: tokens must be a non-empty array of strings`);
      else if (new Set(st.tokens).size !== st.tokens.length) err(`${sw}: tokens must be unique`);
      if (!Array.isArray(st.solution) || !st.solution.every(isStr)) err(`${sw}: solution must be an array of tokens, one per blank`);
      else {
        if (markers && st.solution.length !== markers.length) err(`${sw}: solution has ${st.solution.length} tokens but the skeleton has ${markers.length} blanks`);
        if (new Set(st.solution).size !== st.solution.length) err(`${sw}: each token can be used once, so solution tokens must be distinct`);
        if (tokensOk) st.solution.filter((t) => !st.tokens.includes(t)).forEach((t) => err(`${sw}: solution token "${t}" is not in tokens`));
      }
      if (!Array.isArray(st.hints) || st.hints.length < 1 || st.hints.length > 3 || !st.hints.every(isStr))
        err(`${sw}: hints must be an array of 1-3 strings`);
      if (!isStr(st.praise)) err(`${sw}: praise is required`);
      if (!isStr(st.explanation_md)) err(`${sw}: explanation_md is required`);
      if (st.live_output !== undefined && !(st.live_output && LIVE_OUTPUT_KINDS.includes(st.live_output.kind)))
        err(`${sw}: live_output.kind must be one of ${LIVE_OUTPUT_KINDS.join('|')}`);
    } else {
      const q = st.question;
      if (!q || typeof q !== 'object') err(`${sw}: checkpoint needs a question`);
      else if (!CHECKPOINT_QTYPES.includes(q.qtype)) err(`${sw}: question.qtype must be one of ${CHECKPOINT_QTYPES.join('|')}`);
      // Same shape rules as a test question (difficulty isn't used for checkpoints).
      else validateQuestion({ difficulty: 'easy', ...q }, `${where} ${sw} question`, errors);
      if (!Array.isArray(st.hints) || st.hints.length < 1 || st.hints.length > 3 || !st.hints.every(isStr))
        err(`${sw}: hints must be an array of 1-3 strings`);
      if (!isStr(st.praise)) err(`${sw}: praise is required`);
      if (!isStr(st.explanation_md)) err(`${sw}: explanation_md is required`);
      if (st.widget !== undefined && !isStr(st.widget)) err(`${sw}: widget must be a widget id`);
    }
  });
}

function validateSubject(s, where) {
  const errors = [];
  const err = (msg) => errors.push(`${where}: ${msg}`);
  if (!isStr(s.branch)) err('branch is required');
  if (!Number.isInteger(s.semester) || s.semester < 1 || s.semester > 8) err('semester must be 1-8');
  if (s.semester <= 2 && !['physics', 'chemistry'].includes(s.cycle)) err('semester 1-2 needs cycle physics|chemistry');
  if (!isStr(s.subject)) err('subject is required');
  if (s.pool !== undefined && !POOLS.includes(s.pool)) err(`pool must be one of ${POOLS.join('|')}`);
  const evaluation = s.pool === 'evaluation';
  if (!Array.isArray(s.topics) || s.topics.length === 0) err('topics must be a non-empty array');

  const names = new Set();
  (s.topics ?? []).forEach((t, ti) => {
    const tw = `${where} topic[${ti}] "${t?.name ?? '?'}"`;
    if (!isStr(t?.name)) return errors.push(`${tw}: name is required`);
    if (names.has(t.name.trim().toLowerCase())) errors.push(`${tw}: duplicate topic name in file`);
    names.add(t.name.trim().toLowerCase());
    if (evaluation) {
      if (t.lesson !== undefined) errors.push(`${tw}: an evaluation pool must not carry lessons`);
      if (t.steps !== undefined) errors.push(`${tw}: an evaluation pool must not carry lesson steps`);
    } else {
      if (!Number.isInteger(t.order) || t.order < 0) errors.push(`${tw}: order must be an integer >= 0`);
      if (!TOPIC_DIFFICULTIES.includes(t.difficulty)) errors.push(`${tw}: difficulty must be one of ${TOPIC_DIFFICULTIES.join('|')}`);
      if (t.lesson !== undefined) validateLesson(t.lesson, tw, errors);
      if (t.steps !== undefined) {
        if (t.lesson === undefined) errors.push(`${tw}: steps need a lesson in the same topic`);
        validateSteps(t.steps, tw, errors);
      }
    }
    if (t.scene !== undefined) {
      if (evaluation) errors.push(`${tw}: an evaluation pool must not carry a scene`);
      else validateScene(t.scene, tw, errors);
    }
    if (t.approaches !== undefined) {
      if (evaluation) errors.push(`${tw}: an evaluation pool must not carry approaches`);
      // Triggers are checked against the scene in this file; without one, validateApproaches checks them at load time.
      else validateApproaches(t.approaches, tw, errors, t.scene ?? null);
    }
    if (t.questions !== undefined && !Array.isArray(t.questions)) errors.push(`${tw}: questions must be an array`);
    (t.questions ?? []).forEach((q, qi) => {
      const qw = `${tw} question[${qi}]`;
      const before = errors.length;
      validateQuestion(q ?? {}, qw, errors);
      if (q?.presentation === undefined || q.presentation === null) return;
      if (evaluation) errors.push(`${qw}: visual questions (presentation) belong to the topic test, not the evaluation`);
      else if (errors.length === before) validatePresentation(q, qw, errors);
    });
  });
  return errors;
}

// ---------- DB ----------

async function resolveSubject(conn, s) {
  const params = [s.branch, s.semester, s.subject];
  let sql = 'SELECT id, name, branch, semester, cycle FROM subjects WHERE branch = ? AND semester = ? AND name = ?';
  if (s.semester >= 3) sql += ' AND cycle IS NULL';
  else { sql += ' AND cycle = ?'; params.push(s.cycle); }
  const [rows] = await conn.execute(sql, params);
  const label = `${s.branch} sem ${s.semester}${s.cycle ? ` (${s.cycle})` : ''} "${s.subject}"`;
  if (rows.length === 0) throw new Error(`Subject not found: ${label}. Nothing loaded.`);
  if (rows.length > 1) throw new Error(`Subject is ambiguous: ${label} matches ids ${rows.map((r) => r.id).join(', ')}. Nothing loaded.`);
  return rows[0];
}

const parseJson = (v) => (v === null || v === undefined ? null : typeof v === 'string' ? JSON.parse(v) : v);
const jsonOrNull = (v) => (v === undefined || v === null ? null : JSON.stringify(v));

async function loadSubject(conn, s, { dry, source }, counts, log) {
  const subject = await resolveSubject(conn, s);
  const evaluation = s.pool === 'evaluation';
  log(`Subject #${subject.id} ${subject.branch} sem ${subject.semester} "${subject.name}"${evaluation ? ' [evaluation pool]' : ''}`);

  const [existingTopics] = await conn.execute('SELECT id, name, order_index FROM topics WHERE subject_id = ?', [subject.id]);

  for (const t of s.topics) {
    // --- topic ---
    const [[found]] = await conn.execute(
      'SELECT id, order_index, difficulty FROM topics WHERE subject_id = ? AND name = ?', [subject.id, t.name.trim()]);
    let topicId = found?.id ?? null;
    if (evaluation) {
      if (!found) throw new Error(`Topic not found for evaluation pool: "${t.name}" in subject #${subject.id}. Nothing loaded.`);
      log(`  topic "${t.name}" #${found.id}`);
    } else if (!found) {
      counts.topics.created++;
      log(`  topic "${t.name}": CREATE (order ${t.order}, ${t.difficulty})`);
      if (!dry) {
        const [r] = await conn.execute(
          'INSERT INTO topics (subject_id, name, order_index, difficulty) VALUES (?, ?, ?, ?)',
          [subject.id, t.name.trim(), t.order, t.difficulty]);
        topicId = r.insertId;
      }
    } else if (found.order_index !== t.order || found.difficulty !== t.difficulty) {
      counts.topics.updated++;
      log(`  topic "${t.name}" #${found.id}: UPDATE order ${found.order_index} -> ${t.order}, difficulty ${found.difficulty} -> ${t.difficulty}`);
      if (!dry) await conn.execute('UPDATE topics SET order_index = ?, difficulty = ? WHERE id = ?', [t.order, t.difficulty, found.id]);
    } else {
      counts.topics.unchanged++;
      log(`  topic "${t.name}" #${found.id}: unchanged`);
    }
    const clash = !evaluation && existingTopics.find((e) => e.id !== topicId && e.order_index === t.order);
    if (clash) log(`    WARNING: order ${t.order} is also used by topic #${clash.id} "${clash.name}"`);

    // --- lesson ---
    if (t.lesson && !evaluation) {
      const l = t.lesson;
      const wanted = {
        title: l.title.trim(), summary: l.summary ?? null,
        sections: l.sections ?? null, worked_examples: l.worked_examples ?? null, key_points: l.key_points ?? null,
      };
      const [[lesson]] = topicId
        ? await conn.execute('SELECT id, title, summary, sections, worked_examples, key_points, steps, source, is_published, version FROM lessons WHERE topic_id = ?', [topicId])
        : [[undefined]];
      if (!lesson) {
        counts.lessons.created++;
        log(`    lesson "${wanted.title}": CREATE (${wanted.sections?.length ?? 0} sections, ${wanted.worked_examples?.length ?? 0} worked examples, ${wanted.key_points?.length ?? 0} key points)`);
        if (!dry) {
          await conn.execute(
            `INSERT INTO lessons (topic_id, title, summary, sections, worked_examples, key_points, steps, source, is_published)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
            [topicId, wanted.title, wanted.summary, jsonOrNull(wanted.sections), jsonOrNull(wanted.worked_examples), jsonOrNull(wanted.key_points),
              jsonOrNull(t.steps), source]);
        }
        if (t.steps) {
          counts.steps.updated++;
          log(`    lesson steps: SET (${t.steps.length} steps)`);
        }
      } else {
        const current = {
          title: lesson.title, summary: lesson.summary, sections: parseJson(lesson.sections),
          worked_examples: parseJson(lesson.worked_examples), key_points: parseJson(lesson.key_points),
        };
        const contentChanged = JSON.stringify(current) !== JSON.stringify(wanted);
        if (contentChanged || lesson.source !== source || lesson.is_published !== 1) {
          counts.lessons.updated++;
          log(`    lesson #${lesson.id}: UPDATE${contentChanged ? ` (content changed, version ${lesson.version} -> ${lesson.version + 1})` : ' (source/published flags)'}`);
          if (!dry) {
            await conn.execute(
              `UPDATE lessons SET title = ?, summary = ?, sections = ?, worked_examples = ?, key_points = ?,
                 source = ?, is_published = 1, version = version + ? WHERE id = ?`,
              [wanted.title, wanted.summary, jsonOrNull(wanted.sections), jsonOrNull(wanted.worked_examples),
                jsonOrNull(wanted.key_points), source, contentChanged ? 1 : 0, lesson.id]);
          }
        } else {
          counts.lessons.unchanged++;
          log(`    lesson #${lesson.id}: unchanged`);
        }
        // Steps are only written when the file has them; an absent `steps` leaves the column alone.
        if (t.steps) {
          if (JSON.stringify(parseJson(lesson.steps)) !== JSON.stringify(t.steps)) {
            counts.steps.updated++;
            log(`    lesson #${lesson.id} steps: ${lesson.steps == null ? 'SET' : 'UPDATE'} (${t.steps.length} steps)`);
            if (!dry) await conn.execute('UPDATE lessons SET steps = ? WHERE id = ?', [JSON.stringify(t.steps), lesson.id]);
          } else {
            counts.steps.unchanged++;
            log(`    lesson #${lesson.id} steps: unchanged`);
          }
        }
      }
    }

    // --- scene (needs the lesson, from this file or already in the DB) ---
    if (t.scene && !evaluation) {
      const [[row]] = topicId ? await conn.execute('SELECT id, scene FROM lessons WHERE topic_id = ?', [topicId]) : [[undefined]];
      const chapters = t.scene.chapters.length;
      const missions = t.scene.chapters.reduce((n, c) => n + c.missions.length, 0);
      if (!row && !(dry && t.lesson)) throw new Error(`Topic "${t.name}" has a scene but no lesson to attach it to. Nothing loaded.`);
      if (!row) {
        counts.scenes.updated++;
        log(`    lesson scene: SET (${chapters} chapters, ${missions} missions)`);
      } else if (JSON.stringify(parseJson(row.scene)) !== JSON.stringify(t.scene)) {
        counts.scenes.updated++;
        log(`    lesson #${row.id} scene: ${row.scene == null ? 'SET' : 'UPDATE'} (${chapters} chapters, ${missions} missions)`);
        if (!dry) await conn.execute('UPDATE lessons SET scene = ? WHERE id = ?', [JSON.stringify(t.scene), row.id]);
      } else {
        counts.scenes.unchanged++;
        log(`    lesson #${row.id} scene: unchanged`);
      }
    }

    // --- approaches (needs the lesson; triggers are re-checked against the DB's scene) ---
    if (t.approaches && !evaluation) {
      const [[row]] = topicId ? await conn.execute('SELECT id, scene, approaches FROM lessons WHERE topic_id = ?', [topicId]) : [[undefined]];
      if (!row) throw new Error(`Topic "${t.name}" has approaches but no lesson to attach them to. Nothing loaded.`);
      if (!t.scene) {
        const errs = [];
        validateApproaches(t.approaches, `topic "${t.name}"`, errs, parseJson(row.scene));
        if (errs.length) throw new Error(`Approaches don't match the lesson's scene:\n  ${errs.join('\n  ')}\nNothing loaded.`);
      }
      const names = Object.keys(t.approaches.approaches);
      if (JSON.stringify(parseJson(row.approaches)) !== JSON.stringify(t.approaches)) {
        counts.approaches.updated++;
        log(`    lesson #${row.id} approaches: ${row.approaches == null ? 'SET' : 'UPDATE'} (${names.join(', ')}; ${Object.keys(t.approaches.misconceptions).length} misconceptions)`);
        if (!dry) await conn.execute('UPDATE lessons SET approaches = ? WHERE id = ?', [JSON.stringify(t.approaches), row.id]);
      } else {
        counts.approaches.unchanged++;
        log(`    lesson #${row.id} approaches: unchanged`);
      }
    }

    // --- questions ---
    const [existing] = topicId
      ? await conn.execute('SELECT prompt FROM assessment_questions WHERE topic_id = ? AND is_evaluation = ?', [topicId, evaluation ? 1 : 0])
      : [[]];
    const prompts = existing.map((r) => r.prompt);
    for (const q of t.questions ?? []) {
      const label = `${q.presentation ? `visual:${q.presentation.kind} ` : ''}${q.qtype}/${q.difficulty} "${q.prompt.slice(0, 60)}${q.prompt.length > 60 ? '…' : ''}"`;
      if (prompts.some((p) => samePrompt(p, q.prompt))) {
        counts.questions.skipped++;
        log(`    question ${label}: SKIP (same prompt exists)`);
        continue;
      }
      counts.questions.inserted++;
      prompts.push(q.prompt);
      log(`    question ${label}: INSERT`);
      if (!dry) {
        await conn.execute(
          `INSERT INTO assessment_questions (topic_id, difficulty, qtype, prompt, options, presentation, correct, explanation, source, is_active, is_evaluation)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
          [topicId, q.difficulty, q.qtype, q.prompt.trim(), OPTION_TYPES.includes(q.qtype) ? JSON.stringify(q.options) : null,
            jsonOrNull(q.presentation), JSON.stringify(q.correct), q.explanation ?? null, source, evaluation ? 1 : 0]);
      }
    }
  }
}

// ---------- main ----------

const SOURCES = ['ai_reviewed', 'ai_generated', 'manual'];
const USAGE = `Usage: node scripts/load_content.mjs <file.json> [--dry-run] [--source ${SOURCES.join('|')}]`;

const args = process.argv.slice(2);
let dry = false;
let source = 'ai_reviewed';
let file;
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--dry-run') dry = true;
  else if (a === '--source') source = args[++i];
  else if (a.startsWith('--source=')) source = a.slice('--source='.length);
  else if (!a.startsWith('--') && !file) file = a;
  else { console.error(`Unknown argument: ${a}\n${USAGE}`); process.exit(1); }
}
if (!file) {
  console.error(USAGE);
  process.exit(1);
}
if (!SOURCES.includes(source)) {
  console.error(`--source must be one of ${SOURCES.join(', ')} (got "${source}")`);
  process.exit(1);
}

let exitCode = 0;
try {
  const data = JSON.parse(readFileSync(path.resolve(file), 'utf8'));
  // A top-level "pool" applies to every subject in the file (a subject's own pool wins).
  const topPool = Array.isArray(data) ? undefined : data.pool;
  const listed = Array.isArray(data) ? data : Array.isArray(data.subjects) ? data.subjects : [data];
  const subjects = listed.map((s) => (topPool !== undefined && s && s.pool === undefined ? { ...s, pool: topPool } : s));

  const errors = subjects.flatMap((s, i) => validateSubject(s ?? {}, `subject[${i}] "${s?.subject ?? '?'}"`));
  if (errors.length) {
    console.error(`Validation failed (${errors.length} problem${errors.length > 1 ? 's' : ''}); nothing loaded:`);
    errors.forEach((e) => console.error(`  - ${e}`));
    exitCode = 1;
  } else {
    console.log(`${dry ? 'DRY RUN (no changes will be written)' : 'LOADING'}: ${path.basename(file)}, ${subjects.length} subject(s), source=${source}\n`);
    const counts = {
      topics: { created: 0, updated: 0, unchanged: 0 },
      lessons: { created: 0, updated: 0, unchanged: 0 },
      questions: { inserted: 0, skipped: 0 },
      steps: { updated: 0, unchanged: 0 },
      scenes: { updated: 0, unchanged: 0 },
      approaches: { updated: 0, unchanged: 0 },
    };
    for (const s of subjects) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await loadSubject(conn, s, { dry, source }, counts, console.log);
        if (dry) await conn.rollback();
        else await conn.commit();
      } catch (e) {
        await conn.rollback();
        throw e;
      } finally {
        conn.release();
      }
    }
    console.log(`\n${dry ? 'Would do' : 'Done'}:`);
    console.log(`  topics    created ${counts.topics.created}, updated ${counts.topics.updated}, unchanged ${counts.topics.unchanged}`);
    console.log(`  lessons   created ${counts.lessons.created}, updated ${counts.lessons.updated}, unchanged ${counts.lessons.unchanged}`);
    console.log(`  steps     set/updated ${counts.steps.updated}, unchanged ${counts.steps.unchanged}`);
    console.log(`  scenes    set/updated ${counts.scenes.updated}, unchanged ${counts.scenes.unchanged}`);
  console.log(`  approaches set/updated ${counts.approaches.updated}, unchanged ${counts.approaches.unchanged}`);
    console.log(`  questions inserted ${counts.questions.inserted}, skipped ${counts.questions.skipped}`);
  }
} catch (e) {
  console.error(`ERROR: ${e.message}`);
  exitCode = 1;
} finally {
  await pool.end();
}
process.exit(exitCode);

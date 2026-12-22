// Task kind "sql_query": the student writes a SELECT and presses Run against a sample database that
// lives in the browser (sql.js). The server grades by re-running the query on the same data (sql.js in a
// worker_thread with a timeout) and comparing result sets. Pure helpers shared by both sides.
//
// spec: { schema: 'CREATE TABLE ...; INSERT ...;', ordered: boolean, tables: [{name, columns}] (display only) }
// key:  { sql: reference query (server only), columns: n, rows: [[...]], ordered }
export const MAX_QUERY_LENGTH = 1000;
export const MAX_RESULT_ROWS = 200;

/** Returns null if the text is an allowed single SELECT, else the reason. */
export function checkQuery(sql) {
  const text = String(sql ?? '').trim().replace(/;+\s*$/, '');
  if (!text) return 'Write a query first.';
  if (text.length > MAX_QUERY_LENGTH) return `Keep the query under ${MAX_QUERY_LENGTH} characters.`;
  const noStrings = text.replace(/'(?:[^']|'')*'/g, "''");
  if (noStrings.includes(';')) return 'Run one statement at a time.';
  if (!/^(select|with)\b/i.test(noStrings)) return 'Only SELECT queries can be run here.';
  if (/\b(attach|detach|pragma|insert|update|delete|drop|create|alter|replace|vacuum|recursive|load_extension|readfile|writefile)\b/i.test(noStrings)) return 'That keyword is not allowed here.';
  if (/--|\/\*/.test(noStrings)) return 'Comments are not needed here: remove them.';
  return null;
}

const cell = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : String(v));
const rowKey = (r) => r.map(cell).join('\u0001');

/** Result sets are equal when they have the same columns count and the same rows (order only if `ordered`). Column names are ignored. */
export function sameResult(expected, got, ordered) {
  if (expected.columns !== got.columns) return { columns: false, rows: false, order: false };
  const e = expected.rows.map(rowKey); const g = got.rows.map(rowKey);
  const sameSet = e.length === g.length && [...e].sort().join('\u0002') === [...g].sort().join('\u0002');
  const sameOrder = sameSet && e.every((x, i) => x === g[i]);
  return { columns: true, rows: sameSet, order: ordered ? sameOrder : true };
}

/** `got` = { columns, rows } from running the student's query, or { error }. */
export function gradeResult(key, got) {
  const steps = [];
  if (!got || got.error) {
    return { is_correct: false, partial_score: 0, rubric: { steps: [{ label: 'The query runs', ok: false, got: got?.error ?? null }], first_mistake: 1, counted: 0, of: 1 } };
  }
  const cmp = sameResult(key, got, key.ordered);
  steps.push({ label: 'The query runs', ok: true });
  steps.push({ label: 'Right number of columns', ok: cmp.columns });
  steps.push({ label: 'Right rows', ok: cmp.rows });
  if (key.ordered) steps.push({ label: 'Rows in the asked order', ok: cmp.rows && cmp.order });
  const exact = steps.every((s) => s.ok);
  // All-or-nothing, except: the right rows in the wrong order earn half.
  const partial = exact ? 1 : (cmp.columns && cmp.rows && key.ordered && !cmp.order ? 0.5 : 0);
  const bad = steps.findIndex((s) => !s.ok);
  return { is_correct: exact, partial_score: partial, rubric: { steps, first_mistake: bad < 0 ? null : bad + 1, counted: bad < 0 ? steps.length : bad, of: steps.length, sql: undefined } };
}

export const answered = (response) => typeof response?.sql === "string" && response.sql.trim() !== "";

// ---------- Phase 1A: a serious SQL attempt (participation, never correctness) ----------

const SQL_STOP = new Set(['from', 'where', 'group', 'order', 'having', 'limit', 'union', 'intersect', 'except', 'join', 'on', 'as', 'select']);

/** Comments removed (string literals kept, so checkQuery still sees them), then tokens with paren depth. */
function sqlScan(sql) {
  const text = String(sql ?? '');
  let clean = ''; const tokens = []; let depth = 0; let i = 0;
  while (i < text.length) {
    const c = text[i]; const two = text.slice(i, i + 2);
    if (two === '--') { const nl = text.indexOf('\n', i); i = nl < 0 ? text.length : nl; clean += ' '; continue; }
    if (two === '/*') { const end = text.indexOf('*/', i + 2); i = end < 0 ? text.length : end + 2; clean += ' '; continue; }
    if (c === "'") {
      let j = i + 1;
      while (j < text.length && !(text[j] === "'" && text[j + 1] !== "'")) j += text[j] === "'" ? 2 : 1;
      clean += text.slice(i, j + 1); tokens.push({ type: 'str', depth }); i = j + 1; continue;
    }
    const close = { '"': '"', '`': '`', '[': ']' }[c];
    if (close) {
      const j = text.indexOf(close, i + 1); const end = j < 0 ? text.length : j;
      clean += text.slice(i, end + 1); tokens.push({ type: 'name', v: text.slice(i + 1, end).toLowerCase(), depth }); i = end + 1; continue;
    }
    const word = /^[A-Za-z_][A-Za-z0-9_$]*/.exec(text.slice(i));
    if (word) { clean += word[0]; tokens.push({ type: 'word', v: word[0].toLowerCase(), depth }); i += word[0].length; continue; }
    const num = /^[0-9][0-9.]*/.exec(text.slice(i));
    if (num) { clean += num[0]; tokens.push({ type: 'num', depth }); i += num[0].length; continue; }
    clean += c;
    if (!/\s/.test(c)) {
      if (c === ')') depth = Math.max(0, depth - 1);
      tokens.push({ type: 'punct', v: c, depth });
      if (c === '(') depth += 1;
    }
    i += 1;
  }
  return { clean, tokens };
}

/** Table names of a task: its display list, else the CREATE TABLE statements of its schema. */
export function taskTables(spec) {
  const shown = (spec?.tables ?? []).map((t) => String(t.name).toLowerCase());
  const created = [...String(spec?.schema ?? '').matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?["`[]?(\w+)/gi)].map((m) => m[1].toLowerCase());
  return new Set([...shown, ...created]);
}

const isName = (t) => t && (t.type === 'name' || (t.type === 'word' && !SQL_STOP.has(t.v)));

/** Names defined by a leading WITH (they hide a real table of the same name). */
function cteNames(tokens) {
  const out = new Set();
  if (tokens[0]?.v !== 'with') return out;
  let i = 1;
  while (i < tokens.length && isName(tokens[i])) {
    out.add(tokens[i].v); i += 1;
    if (tokens[i]?.v === '(') { const d = tokens[i].depth; i += 1; while (i < tokens.length && !(tokens[i].v === ')' && tokens[i].depth === d)) i += 1; i += 1; }
    if (tokens[i]?.v !== 'as' || tokens[i + 1]?.v !== '(') break;
    const d = tokens[i + 1].depth; i += 2;
    while (i < tokens.length && !(tokens[i].v === ')' && tokens[i].depth === d)) i += 1;
    i += 1;
    if (tokens[i]?.v !== ',') break;
    i += 1;
  }
  return out;
}

/** A table reference at tokens[i] (schema.table allowed): its name, and the index after it. */
function tableRef(tokens, i) {
  if (!isName(tokens[i])) return null;
  let name = tokens[i].v; let j = i + 1;
  if (tokens[j]?.v === '.' && isName(tokens[j + 1])) { name = tokens[j + 1].v; j += 2; }
  return { name, next: j };
}

/**
 * Phase 1A: the evaluation counts a query as a real attempt when it is an allowed single SELECT/WITH
 * (checkQuery, comments ignored), the main SELECT has a projection, and some FROM/JOIN (or a comma-join
 * entry) names a real table of THIS task. Letter case, line breaks, quoted names, aliases, joins and
 * subqueries are fine; a wrong result or a syntax error after a real source still counts (the grader
 * reports it). Never runs the query.
 */
export function meaningful(response, spec) {
  if (typeof response?.sql !== 'string') return false;
  const { clean, tokens } = sqlScan(response.sql);
  if (checkQuery(clean) !== null) return false;
  const main = tokens.find((t) => t.v === 'select' && t.depth === 0);
  if (!main) return false;
  let k = tokens.indexOf(main) + 1;
  if (['distinct', 'all'].includes(tokens[k]?.v)) k += 1;
  const first = tokens[k];
  if (!first || (first.type === 'word' && SQL_STOP.has(first.v)) || first.v === ';' || first.v === ')' || first.v === ',') return false;
  const real = taskTables(spec);
  for (const n of cteNames(tokens)) real.delete(n);
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i].v !== 'from' && tokens[i].v !== 'join') continue;
    let at = i + 1; const depth = tokens[i].depth;
    for (;;) {
      const ref = tableRef(tokens, at);
      if (!ref) break;
      if (real.has(ref.name)) return true;
      if (tokens[i].v === 'join') break;
      at = ref.next;
      if (tokens[at]?.v === 'as') at += 1;
      if (isName(tokens[at]) && tokens[at].v !== 'where') at += 1; // alias
      if (tokens[at]?.v !== ',' || tokens[at].depth !== depth) break;
      at += 1;
    }
  }
  return false;
}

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

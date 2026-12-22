// TiDB audit: scans the backend's SQL for shapes that work on local MariaDB but have broken, or are
// risky, on TiDB Cloud (production). Run before every deploy:
//   node scripts/tidb_audit.mjs            (exit code 1 if an "error" rule matches)
// Each rule names the incident it came from. Add a rule whenever production finds a new one.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const here = (rel) => new URL(rel, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
// final-pass B11: every place SQL runs against TiDB: the API, the scripts run on it at deploy time
// (load_tasks, verify_task_keys --mark, smoke checks) and the ML service (Python). tests/ too: CI runs
// the suites on TiDB, the laptop on MariaDB (GitHub run 13).
const ROOTS = [['src', here('../src/')], ['scripts', here('./')], ['ml-service/app', here('../../ml-service/app/')], ['tests', here('../../tests/')]];
// --root=<dir> scans that folder instead (tests/unit/tidb-audit.test.mjs).
const only = process.argv.find((a) => a.startsWith('--root='))?.slice(7);
if (only) ROOTS.splice(0, ROOTS.length, ['root', only]);

const RULES = [
  {
    id: 'json-value',
    level: 'error',
    test: (sql) => /\bJSON_VALUE\s*\(/i.test(sql),
    why: 'TiDB has no JSON_VALUE (Phase 14, personalise start + student videos). Use NULLIF(JSON_UNQUOTE(JSON_EXTRACT(col, path)), \'null\').',
  },
  {
    id: 'placeholder-in-interval',
    level: 'error',
    // INTERVAL ? UNIT, or INTERVAL ( ... ? ... ) UNIT
    test: (sql) => /\bINTERVAL\s+(\?|\([^()]*\?[^()]*\))\s*[A-Z_]+/i.test(sql),
    why: 'Bound parameter inside INTERVAL arithmetic (class-fix Part 1: admin Live tests list failed on TiDB while a class test was live). Compute the cut-off in JS and bind a DATETIME: col >= ?',
  },
  {
    id: 'sql-comment-in-statement',
    level: 'warn',
    test: (sql) => /(^|\n)\s*--\s/.test(sql) || /\/\*(?!\+)/.test(sql),
    why: 'Comment inside a prepared statement (was in the failing live-tests query). Keep comments in JS.',
  },
  {
    id: 'placeholder-in-limit',
    level: 'error',
    test: (sql) => /\b(LIMIT|OFFSET)\s+\?/i.test(sql),
    why: 'Bound parameter in LIMIT/OFFSET (12 Dec: the live admin Students page failed on TiDB). Inline a clamped integer: sqlInt() in src/utils/sqlInt.js.',
  },
  {
    id: 'lock-shared-content-row',
    level: 'error',
    test: (sql) => /\bFROM\s+(topics|assessment_questions|subjects|class_tests)\b[\s\S]*\bFOR\s+UPDATE\b/i.test(sql),
    why: 'FOR UPDATE on a row every student shares (19 Dec CI runs 1-2: a class handing in at once deadlocked, then hit "pessimistic lock retry limit reached"). Lock only the student\'s own rows; for foreign keys to shared rows use withTransaction(fn, { foreignKeyChecks: false }).',
  },
  {
    id: 'returning',
    level: 'error',
    test: (sql) => /\b(INSERT|DELETE)\b[\s\S]*\bRETURNING\b/i.test(sql),
    why: 'RETURNING is MariaDB-only.',
  },
  {
    id: 'json-valid-check',
    level: 'warn',
    test: (sql) => /CHECK\s*\(\s*json_valid/i.test(sql),
    why: 'TiDB does not keep CHECK (json_valid()) on LONGTEXT; validate in JS.',
  },
  {
    id: 'exists-under-or',
    level: 'warn',
    test: (sql) => /\bOR\b[^;]*\bEXISTS\s*\(/i.test(sql) && /\bINTERVAL\b/i.test(sql),
    why: 'Correlated EXISTS under OR together with INTERVAL arithmetic (the old live-tests shape). Prefer separate statements or IN (subquery).',
  },
];

// Rules over the whole source text, so a statement that is split over lines or built from pieces is seen too.
const SOURCE_RULES = [
  {
    id: 'interval-bracket',
    level: 'error',
    re: /\bINTERVAL\s*\(/gi,
    why: 'INTERVAL followed by a bracket (GitHub run 13): MariaDB takes INTERVAL (a - b) SECOND, TiDB answers with a syntax error. Compute the time in JS and bind a DATETIME.',
  },
];
const isComment = (line) => /^\s*(\/\/|\*|\/\*|#)/.test(line);

// Rules over source lines (not SQL): code shapes that broke on TiDB or on Render's UTC clock.
const CODE_RULES = [
  {
    id: 'process-clock-now',
    level: 'error',
    files: /\.py$/,
    test: (line, file) => /\b(datetime\.now\(\)|date\.today\(\))/.test(line) && !/config\.py$/.test(file) && !/^\s*#/.test(line),
    why: 'datetime.now()/date.today() is the process clock: UTC on Render and in CI, while database dates are in DB_TIMEZONE (+05:30). 19 Dec CI run: recent answers counted as "in the future". Use config.db_now().',
  },
  {
    id: 'fractional-start-time',
    level: 'error',
    files: /\.m?js$/,
    test: (line) => /=\s*new Date\(body\.(starts_at|ends_at|start|end)\)/.test(line),
    why: 'A start/end time from a request goes into a DATETIME(0) column, which ROUNDS fractional seconds (19 Dec CI run: a test created for "now" was stored a second later and joins were refused). Floor it to whole seconds.',
  },
];

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name === '.cache' || name === 'node_modules') continue; // built files
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(m?js|py)$/.test(name) && name !== 'tidb_audit.mjs') yield p;
  }
}

// SQL-looking template literals and quoted strings.
const SQL_START = /^\s*(SELECT|INSERT|UPDATE|DELETE|WITH|REPLACE|ALTER|CREATE)\b/i;
function* statements(src) {
  const re = /`([^`\\]*(?:\\.[^`\\]*)*)`|"""([\s\S]*?)"""|'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g;
  let m;
  while ((m = re.exec(src))) {
    const text = m[1] ?? m[2] ?? m[3] ?? m[4];
    if (text && SQL_START.test(text)) yield { text, line: src.slice(0, m.index).split('\n').length };
  }
}

// A test may do on purpose what a rule forbids. It says so on the line or just above it (two lines at most):
//   // tidb-audit: allow <rule id> (reason)
// Only under tests/, and only for the rule it names; the app, the scripts and the ML service cannot opt out.
const allowed = (label, lines, line, id) => label === 'tests'
  && lines.slice(Math.max(0, line - 3), line).some((l) => new RegExp(`tidb-audit: allow ${id} \\(\\S`).test(l));

let errors = 0; let warnings = 0;
let scanned = 0;
for (const [label, ROOT] of ROOTS) for (const file of files(ROOT)) {
  const src = readFileSync(file, 'utf8');
  scanned += 1;
  const lines = src.split(/\r?\n/);
  lines.forEach((text, i) => {
    for (const rule of CODE_RULES) {
      if (!rule.files.test(file) || !rule.test(text, file) || allowed(label, lines, i + 1, rule.id)) continue;
      if (rule.level === 'error') errors++; else warnings++;
      console.log(`${rule.level.toUpperCase()} ${rule.id}  ${label}/${relative(ROOT, file).replace(/\\/g, '/')}:${i + 1}\n  ${rule.why}\n  ${text.trim().slice(0, 160)}\n`);
    }
  });
  for (const rule of SOURCE_RULES) for (const m of src.matchAll(rule.re)) {
    const line = src.slice(0, m.index).split('\n').length;
    const text = lines[line - 1];
    if (isComment(text) || allowed(label, lines, line, rule.id)) continue;
    if (rule.level === 'error') errors++; else warnings++;
    console.log(`${rule.level.toUpperCase()} ${rule.id}  ${label}/${relative(ROOT, file).replace(/\\/g, '/')}:${line}\n  ${rule.why}\n  ${text.trim().slice(0, 160)}\n`);
  }
  for (const { text, line } of statements(src)) {
    for (const rule of RULES) {
      if (!rule.test(text) || allowed(label, lines, line, rule.id)) continue;
      if (rule.level === 'error') errors++; else warnings++;
      console.log(`${rule.level.toUpperCase()} ${rule.id}  ${label}/${relative(ROOT, file).replace(/\\/g, '/')}:${line}\n  ${rule.why}\n  ${text.replace(/\s+/g, ' ').slice(0, 160)}\n`);
    }
  }
}
console.log(`TiDB audit (${scanned} files in ${ROOTS.map(([l]) => l).join(', ')}): ${errors} error(s), ${warnings} warning(s)`);
process.exitCode = errors ? 1 : 0;

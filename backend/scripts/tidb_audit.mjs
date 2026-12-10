// TiDB audit: scans the backend's SQL for shapes that work on local MariaDB but have broken, or are
// risky, on TiDB Cloud (production). Run before every deploy:
//   node scripts/tidb_audit.mjs            (exit code 1 if an "error" rule matches)
// Each rule names the incident it came from. Add a rule whenever production finds a new one.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('../src/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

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

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(m?js)$/.test(name)) yield p;
  }
}

// SQL-looking template literals and quoted strings.
const SQL_START = /^\s*(SELECT|INSERT|UPDATE|DELETE|WITH|REPLACE|ALTER|CREATE)\b/i;
function* statements(src) {
  const re = /`([^`\\]*(?:\\.[^`\\]*)*)`|'((?:[^'\\\n]|\\.)*)'/g;
  let m;
  while ((m = re.exec(src))) {
    const text = m[1] ?? m[2];
    if (text && SQL_START.test(text)) yield { text, line: src.slice(0, m.index).split('\n').length };
  }
}

let errors = 0; let warnings = 0;
for (const file of files(ROOT)) {
  const src = readFileSync(file, 'utf8');
  for (const { text, line } of statements(src)) {
    for (const rule of RULES) {
      if (!rule.test(text)) continue;
      if (rule.level === 'error') errors++; else warnings++;
      console.log(`${rule.level.toUpperCase()} ${rule.id}  src/${relative(ROOT, file).replace(/\\/g, '/')}:${line}\n  ${rule.why}\n  ${text.replace(/\s+/g, ' ').slice(0, 160)}\n`);
    }
  }
}
console.log(`TiDB audit: ${errors} error(s), ${warnings} warning(s)`);
process.exitCode = errors ? 1 : 0;

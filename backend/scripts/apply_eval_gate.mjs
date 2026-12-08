// eval-gate: apply migrations 23 (users.evaluation_cleared_at/_by) and 24 (one-off exemption for
// students with test or learning history) through the app's own DB settings, then print who is
// cleared. Additive and safe to re-run. TiDB-compatible (DB_SSL=true for TiDB Cloud).
// Usage (from backend/): node scripts/apply_eval_gate.mjs
// Against TiDB, set DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME and DB_SSL=true in the shell
// first (shell values win over backend/.env).
import 'dotenv/config';
import fs from 'node:fs';
import pool from '../src/config/database.js';

const FILES = ['23_evaluation_gate.sql', '24_evaluation_exemptions.sql'];
const dir = new URL('../../database/migrations/', import.meta.url);

/** Statements of a migration file: comments dropped, split on ';' at a line end. */
function statements(sql) {
  return sql
    .split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
    .split(/;\s*(?:\n|$)/).map((s) => s.trim()).filter(Boolean);
}

try {
  const [[db]] = await pool.query('SELECT DATABASE() AS name, VERSION() AS version');
  console.log(`Database ${db.name} (${db.version})`);
  for (const file of FILES) {
    for (const sql of statements(fs.readFileSync(new URL(file, dir), 'utf8'))) {
      const [res] = await pool.query(sql);
      if (Array.isArray(res)) console.table(res);
      else console.log(`${file}: ${sql.split('\n')[0].slice(0, 70)} -> ${res.affectedRows ?? 0} row(s)`);
    }
  }
} finally {
  await pool.end();
}

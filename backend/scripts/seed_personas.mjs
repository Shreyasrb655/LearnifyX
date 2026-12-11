// Phase 11 demo personas (ISE sem 4, password Demo@2026), each seeded with realistic activity through
// the app's own API and grader (topic tests, which are interactive tasks only since logic-fixes; mission events):
//   asha.demo   weak on Bayes, SQL, Transactions (low standard tests)  -> Worked examples
//   rahul.demo  strong (fully correct standard tests, taken twice)      -> Problem first
//   kiran.demo  studied scene missions 10 days ago, nothing since       -> Story
//   meera.demo  races through missions with many wrong moves today      -> Recap and drill
// Each then opens the Bayes lesson once (asha also SQL and Transactions) so an approach is chosen and
// logged. Refuses to run if any persona account exists. Never touches demo.student.
// Usage (from backend/, servers running): node scripts/seed_personas.mjs
import 'dotenv/config';
import pool from '../src/config/database.js';

const API = process.env.API || 'http://localhost:5000/api';
const PASSWORD = 'Demo@2026';
const PERSONAS = [
  { key: 'asha', first: 'Asha', last: 'Kulkarni', usn: '4MY22IS101' },
  { key: 'rahul', first: 'Rahul', last: 'Shetty', usn: '4MY22IS102' },
  { key: 'kiran', first: 'Kiran', last: 'Rao', usn: '4MY22IS103' },
  { key: 'meera', first: 'Meera', last: 'Nair', usn: '4MY22IS104' },
];
const TOPICS = { bayes: 49, sql: 42, txn: 44 };
// SEED_DOMAIN / SEED_USN_PREFIX: only for testing this script on throwaway accounts (never the personas).
const email = (k) => `${k}.demo@${process.env.SEED_DOMAIN || 'learnifyx.com'}`;
if (process.env.SEED_USN_PREFIX) for (const p of PERSONAS) p.usn = `${process.env.SEED_USN_PREFIX}${p.usn.slice(-3)}`;

const [existing] = await pool.query('SELECT email FROM users WHERE email IN (?)', [PERSONAS.map((p) => email(p.key))]);
if (existing.length) {
  console.error(`Persona accounts already exist (${existing.map((e) => e.email).join(', ')}). Nothing seeded.`);
  process.exit(1);
}

async function register(p) {
  const r = await fetch(`${API}/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ first_name: p.first, last_name: p.last, email: email(p.key), age: 20, branch: 'ISE', usn: p.usn, semester: 4, password: PASSWORD, confirmPassword: PASSWORD }) });
  const j = await r.json();
  if (!r.ok) throw new Error(`register ${p.key}: ${JSON.stringify(j).slice(0, 200)}`);
  // eval-gate: personas are demo accounts with history and never take the evaluation.
  await pool.query("UPDATE users SET evaluation_cleared_at = NOW(), evaluation_cleared_by = 'history' WHERE id = ?", [j.data.user.id]);
  const call = async (method, path, body) => {
    const res = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${j.data.token}` }, body: body && JSON.stringify(body) });
    const x = await res.json();
    if (!res.ok) throw new Error(`${p.key} ${method} ${path} ${res.status} ${JSON.stringify(x).slice(0, 200)}`);
    return x.data ?? x;
  };
  return { id: j.data.user.id, call };
}

const js = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
// Final pass A4: an interactive task is answered from its stored key (right) or with a plainly wrong first step.
const taskRight = (c, kind) => ({ task: kind, ...({ agent_run: { actions: c.actions }, search_order: { expand: c.expand, path: c.path }, normalise: { tables: c.tables }, sql_query: { sql: c.sql } })[kind] });
const taskWrong = (pres) => ({ agent_run: { task: 'agent_run', actions: ['TurnLeft'] }, search_order: { task: 'search_order', expand: [pres.start, 'ZZ'] }, normalise: { task: 'normalise', tables: [pres.attrs] }, sql_query: { task: 'sql_query', sql: 'SELECT 1' } })[pres.task];
const right = (q, c, pres) => (q === 'task' ? taskRight(c, pres.task) : q === 'fill_blank' ? c[0] : q === 'numeric' ? { value: c.value } : c);
const wrong = (q, c, opts, pres) => {
  if (q === 'task') return taskWrong(pres);
  if (q === 'numeric') return { value: Number(c.value) + 37 };
  if (q === 'fill_blank') return 'not sure';
  const keys = (opts ?? []).map((o) => o.key);
  if (q === 'mcq') return keys.find((k) => k !== c) ?? 'x';
  if (q === 'multi') return keys.filter((k) => !c.includes(k)).slice(0, 1);
  if (q === 'ordering') return [...c].reverse();
  return 'x';
};
/** A topic test through the real grader; `correctShare` of the questions answered right. null when the
 *  topic has no topic test (only the four built topics have one until after the demo). */
async function standardTest(u, topicId, correctShare) {
  const [[has]] = await pool.query("SELECT COUNT(*) AS n FROM assessment_questions WHERE topic_id = ? AND is_active = 1 AND is_evaluation = 0 AND qtype = 'task' AND task_verified = 1", [topicId]);
  if (!Number(has.n)) return null;
  const a = await u.call('POST', `/assessments/topic/${topicId}/start`, { pool: 'visual' });
  const ids = a.questions.map((q) => q.question_id);
  const [rows] = await pool.query('SELECT id, qtype, correct, options, presentation FROM assessment_questions WHERE id IN (?)', [ids]);
  const nRight = Math.round(rows.length * correctShare);
  const answers = rows.map((r, i) => ({ question_id: r.id, response: i < nRight ? right(r.qtype, js(r.correct), js(r.presentation)) : wrong(r.qtype, js(r.correct), js(r.options), js(r.presentation)), time_taken: 35 + (i % 4) * 9 }));
  const res = await u.call('POST', `/assessments/${a.attempt_id ?? a.id}/submit`, { answers });
  return res.overall_pct ?? res.score_pct;
}
const mission = (u, topicId, m) => u.call('POST', `/personalise/topics/${topicId}/missions`, { approach: 'discovery', outcome: 'completed', hints: 0, ...m });

const out = [];
for (const p of PERSONAS) {
  const u = await register(p);
  if (p.key === 'asha') {
    for (const t of Object.values(TOPICS)) { const pct = await standardTest(u, t, 0.2); out.push(`asha test ${t}: ${pct === null ? 'no topic test yet' : `${pct}%`}`); }
  }
  if (p.key === 'rahul') {
    for (const t of Object.values(TOPICS)) {
      if (await standardTest(u, t, 1) === null) { out.push(`rahul test ${t}: no topic test yet`); continue; }
      out.push(`rahul test ${t}: ${await standardTest(u, t, 1)}%`);
    }
  }
  if (p.key === 'kiran') {
    // Worked through the first Bayes and SQL missions 10 days ago, then stopped.
    const [[{ now }]] = await pool.query('SELECT NOW() AS now');
    const at = (d, h) => new Date(new Date(now).getTime() - d * 86400000 + h * 3600000);
    const rows = [[49, 'ch-bayes-count', 'bayes-1', 52000], [49, 'ch-bayes-count', 'bayes-2', 47000], [42, 'ch-tables', 'tables-1', 41000], [42, 'ch-tables', 'tables-2', 55000]];
    for (const [i, [t, ch, m, ms]] of rows.entries()) {
      await pool.query(`INSERT INTO mission_events (user_id, topic_id, approach, chapter_id, mission_id, outcome, duration_ms, wrong_moves, hints, created_at)
                        VALUES (?, ?, 'discovery', ?, ?, 'completed', ?, ?, 0, ?)`, [u.id, t, ch, m, ms, i % 2, at(10, i)]);
    }
    out.push('kiran: 4 missions, 10 days ago');
  }
  if (p.key === 'meera') {
    // Today: six missions in a few seconds each, with several wrong moves in each.
    const rows = [[42, 'ch-tables', 'tables-1'], [42, 'ch-tables', 'tables-2'], [42, 'ch-filter', 'filter-1'], [44, 'ch-acid', 'acid-1'], [44, 'ch-acid', 'acid-2'], [40, 'ch-files', 'files-1']];
    for (const [i, [t, ch, m]] of rows.entries()) await mission(u, t, { chapter_id: ch, mission_id: m, duration_ms: 7000 + i * 900, wrong_moves: 3 + (i % 2) });
    out.push('meera: 6 rushed missions today');
  }
  // Open the Bayes lesson (asha: SQL and Transactions too), as the lesson page does.
  for (const t of p.key === 'asha' ? Object.values(TOPICS) : [TOPICS.bayes]) {
    const r = await u.call('POST', `/personalise/topics/${t}/start`, {});
    out.push(`${p.key} topic ${t}: ${r.choice.approach} | ${r.choice.reason}`);
  }
}
console.log(out.join('\n'));
await pool.end();

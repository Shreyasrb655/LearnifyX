// Live smoke test: run it against the deployed API after every deploy.
//
//   node scripts/smoke_live.mjs https://<your-api>.onrender.com        (the /api suffix is optional)
//   node scripts/smoke_live.mjs https://<your-api>.onrender.com --keep (skip the delete step)
//
// It needs nothing secret on the command line. It registers one throwaway student
// (smoke_<timestamp>, ISE semester 4, where the evaluation lives), walks the student's first
// minutes through the API and prints PASS/FAIL per step with the HTTP status. Everything it writes
// belongs to that throwaway student; for everything else it only reads.
//
// At the end it asks (hidden input, never echoed or stored) for a teacher/admin email and password to
// delete the throwaway student through the admin API. Press Enter to skip: it then prints the SQL
// to delete it by hand. deploy.ps1 gives them in SMOKE_ADMIN_EMAIL / SMOKE_ADMIN_PASSWORD instead.
// Exit code 0 = every step passed.
import readline from 'node:readline';

const args = process.argv.slice(2);
const urlArg = args.find((a) => !a.startsWith('--'));
const KEEP = args.includes('--keep');
if (!urlArg || !/^https?:\/\//.test(urlArg)) {
  console.log('Usage: node scripts/smoke_live.mjs <live API URL, e.g. https://learnifyx-api.onrender.com> [--keep]');
  process.exit(2);
}
const API = urlArg.replace(/\/+$/, '').replace(/(\/api)?$/, '/api');

let failed = 0;
const step = (ok, name, status, note = '') => {
  if (!ok) failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${status ?? '---'}]  ${name}${note ? `  (${note})` : ''}`);
  return ok;
};
const info = (m) => console.log(`      ${m}`);

async function call(method, path, { token, body, timeoutMs = 60000 } = {}) {
  try {
    const r = await fetch(API + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    let json = null;
    try { json = await r.json(); } catch { /* not JSON */ }
    return { status: r.status, json, data: json?.data };
  } catch (e) {
    return { status: null, json: null, data: null, error: e.message };
  }
}

/** Render's free tier sleeps: wait up to 3 minutes for /health. */
async function wake() {
  const until = Date.now() + 180000;
  let last;
  while (Date.now() < until) {
    last = await call('GET', '/health', { timeoutMs: 30000 });
    if (last.status === 200) return last;
    await new Promise((r) => setTimeout(r, 5000));
  }
  return last;
}

/**
 * A real (not necessarily right) answer for a served task, so it counts as a real attempt under the
 * phase 1A evaluation rule (tasks/logic/meaningful.js): two actions, two expanded nodes, a query that
 * reads a task table, every attribute placed.
 */
function attempt(q) {
  const p = q.presentation ?? {};
  switch (p.task) {
    case 'agent_run': return { task: 'agent_run', actions: ['Suck', 'Suck'] };
    case 'search_order': {
      const ids = (p.nodes ?? []).map((n) => n.id);
      return { task: 'search_order', expand: [p.start ?? ids[0], ids.find((id) => id !== p.start)], path: [] };
    }
    case 'sql_query': return { task: 'sql_query', sql: `SELECT * FROM ${p.tables?.[0]?.name ?? 'students'}` };
    case 'normalise': return { task: 'normalise', tables: [[...(p.attrs ?? [])]] };
    default: return null;
  }
}

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); };
    }
    rl.question(question, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(a.trim()); });
  });
}

console.log(`LearnifyX live smoke test against ${API}\n`);

// 1. Server awake
const h = await wake();
if (!step(h?.status === 200, 'API is up (/health; waits up to 3 min for a sleeping server)', h?.status, h?.error)) {
  console.log('\nThe API did not answer. Nothing was written.');
  process.exit(1);
}

// 2. Register the throwaway student
const ts = Date.now();
const email = `smoke_${ts}@smoke.learnifyx.test`;
const password = `Sm0ke!${String(ts).slice(-6)}x`;
const reg = await call('POST', '/auth/register', {
  body: { first_name: 'Smoke', last_name: `Test ${ts}`, email, password, confirmPassword: password, age: 20, usn: `SMOKE${String(ts).slice(-8)}`, branch: 'ISE', semester: 4 },
});
const S = { id: reg.data?.user?.id, token: reg.data?.token };
if (!step(reg.status === 201 && S.token, `register throwaway student ${email}`, reg.status, reg.json?.message)) {
  console.log('\nCould not register. Nothing else was written.');
  process.exit(1);
}

let mastery;
try {
  // 3. Evaluation gate
  const g = await call('GET', '/assessments/mastery', { token: S.token });
  step(g.status === 403 && g.json?.code === 'EVALUATION_REQUIRED', 'learning pages are gated until the evaluation (403 EVALUATION_REQUIRED)', g.status, g.json?.code);

  // 4. Evaluation served: interactive tasks with no answer keys
  let ev = await call('POST', '/assessments/evaluation/start', { token: S.token });
  const qs = ev.data?.questions ?? [];
  const tasks = qs.filter((q) => q.qtype === 'task');
  step(ev.status < 300 && tasks.length > 0 && qs.every((q) => !('correct' in q)),
    'evaluation starts and serves interactive tasks without answer keys', ev.status, `${qs.length} items, ${tasks.length} tasks`);
  const total = qs.length;
  const need = Math.ceil(total * 0.6 - 1e-9);

  // 5. Too few answers: rejected, gate stays shut
  const few = tasks.slice(0, Math.max(0, need - 1)).map((q) => ({ question_id: q.question_id, response: attempt(q) }));
  const r1 = await call('POST', `/assessments/${ev.data?.attempt_id}/submit`, { token: S.token, body: { answers: few } });
  step(r1.status === 200 && r1.data?.accepted === false, `evaluation with ${few.length} of ${total} answered is not accepted`, r1.status, r1.data?.message);
  const g2 = await call('GET', '/assessments/mastery', { token: S.token });
  step(g2.status === 403, 'gate stays shut after a rejected evaluation', g2.status);

  // 5b. Phase 1C: two honest evaluations ("I don't know this yet" on every question) open the lessons, and are no pass
  const honest = async () => {
    const e = await call('POST', '/assessments/evaluation/start', { token: S.token });
    const answers = (e.data?.questions ?? []).map((q) => ({ question_id: q.question_id, response: null, self_report: 'unsure' }));
    return call('POST', `/assessments/${e.data?.attempt_id}/submit`, { token: S.token, body: { answers } });
  };
  const status = () => call('GET', '/assessments/evaluation/status', { token: S.token });
  const h1 = await honest(); const st1 = await status();
  step(h1.status === 200 && h1.data?.accepted === false && h1.data?.qualifies === true && st1.data?.required === true && st1.data?.qualifying_attempts === 1,
    'one evaluation of "I don\'t know this yet": saved, not accepted, lessons still closed', h1.status, `${st1.data?.qualifying_attempts ?? '?'} of ${st1.data?.qualifying_needed ?? '?'}`);
  const h2 = await honest(); const st2 = await status();
  step(h2.status === 200 && h2.data?.accepted === false && st2.data?.required === false && st2.data?.reason === 'beginner' && st2.data?.provisional === true,
    'the second one opens the lessons as beginner access', st2.status, st2.data?.reason);
  const bm = await call('GET', '/assessments/mastery', { token: S.token });
  const bt = (bm.data?.subjects ?? []).flatMap((s) => s.topics ?? []);
  step(bm.status === 200 && bt.length > 0 && !(Number(bm.data?.tests_completed?.evaluation ?? 0) > 0) && bt.every((t) => t.state === 'unassessed' && t.starting_level == null),
    'not shown as evaluated: no evaluation counted, every topic "not assessed"', bm.status, `${bt.length} topics`);
  const bp = bt.length ? await call('GET', `/personalise/topics/${bt[0].topic_id}/profile`, { token: S.token }) : { status: null };
  step(bp.status === 200 && bp.data?.recommended?.rule === 'beginner', 'its lessons start with the beginner support', bp.status, bp.data?.recommended?.approach);

  // 6. Enough answers: accepted, gate opens
  ev = await call('POST', '/assessments/evaluation/start', { token: S.token });
  const qs2 = ev.data?.questions ?? [];
  const sorted = [...qs2].sort((a, b) => (a.qtype === 'task' ? 0 : 1) - (b.qtype === 'task' ? 0 : 1));
  const enough = sorted.filter((q) => q.qtype === 'task').slice(0, need).map((q) => ({ question_id: q.question_id, response: attempt(q) }));
  const r2 = await call('POST', `/assessments/${ev.data?.attempt_id}/submit`, { token: S.token, body: { answers: enough } });
  step(r2.status === 200 && r2.data?.accepted !== false && enough.length >= need, `evaluation with ${enough.length} of ${qs2.length} answered is accepted`, r2.status, r2.data?.message);
  const g3 = await call('GET', '/assessments/mastery', { token: S.token });
  const st3 = await status();
  step(g3.status === 200 && st3.data?.reason === 'done' && Number(g3.data?.tests_completed?.evaluation) === 1, 'the accepted evaluation takes the place of the beginner access', g3.status, st3.data?.reason);
  mastery = g3.data;

  // 7. The same starting level on the result, the roadmap and the dashboard (KT state)
  const scored = (r2.data?.topics ?? []).filter((t) => !t.skipped && t.start);
  info(`result: ${scored.map((t) => `${t.name} ${t.correct}/${t.count ?? t.answered} -> ${t.start.knowledge} ${t.start.level}`).join('; ')}`);
  const roadmap = (mastery?.subjects ?? []).flatMap((s) => s.topics ?? []);
  const roadOk = scored.length > 0 && scored.every((t) => roadmap.find((x) => x.topic_id === t.topic_id)?.starting_level === t.start.level);
  step(roadOk, 'roadmap starting levels match the evaluation result', g3.status, `${scored.length} topics`);
  const kt = await call('GET', '/ml/kt/me/state', { token: S.token, timeoutMs: 90000 });
  const ktTopics = kt.data?.topics ?? [];
  const bad = scored.filter((t) => {
    const k = ktTopics.find((x) => x.topic_id === t.topic_id);
    return !k || Math.floor(k.knowledge) !== Math.floor(t.start.knowledge) || k.level !== t.start.level;
  });
  step(kt.status === 200 && bad.length === 0, 'dashboard knowledge and level match the evaluation result', kt.status,
    bad.length ? `differs: ${bad.map((t) => t.name).join(', ')}` : kt.data?.stale ? 'ML service waking: last saved values, same levels' : '');

  // 8. Topic test tasks (then submitted empty, so no open test lingers on the teacher's live page)
  const topicIds = roadmap.map((t) => t.topic_id);
  let topicId = null;
  for (const id of topicIds) {
    const p = await call('GET', `/assessments/topic/${id}/pools`, { token: S.token });
    if (p.data?.visual > 0) { topicId = id; break; }
  }
  if (step(topicId != null, 'a topic with an interactive topic test exists', topicId ? 200 : null)) {
    const tt = await call('POST', `/assessments/topic/${topicId}/start`, { token: S.token, body: { pool: 'visual' } });
    const tq = tt.data?.questions ?? [];
    step(tt.status < 300 && tq.length > 0 && tq.every((q) => q.qtype === 'task' && q.presentation && !('correct' in q)),
      'topic test tasks are fetched (no answer keys)', tt.status, `${tq.length} tasks: ${[...new Set(tq.map((q) => q.presentation?.task))].join(', ')}`);
    if (tt.data?.attempt_id) {
      const ts2 = await call('POST', `/assessments/${tt.data.attempt_id}/submit`, { token: S.token, body: { answers: [] } });
      step(ts2.status === 200, 'topic test closes (submitted empty)', ts2.status);
    }

    // 9. Personalise and videos
    const pr = await call('GET', `/personalise/topics/${topicId}/profile`, { token: S.token });
    step(pr.status === 200, 'personalise: lesson profile', pr.status);
    const vd = await call('GET', `/students/me/videos?topicId=${topicId}`, { token: S.token });
    const nv = Array.isArray(vd.data) ? vd.data.length : (vd.data?.videos?.length ?? '?');
    step(vd.status === 200, 'videos for the topic', vd.status, `${nv} videos`);
  }

  // 10. Other everyday student reads
  for (const [path, name] of [['/auth/me', 'own account'], ['/rewards', 'XP and badges'], ['/progress', 'progress'], ['/class-tests/mine', 'class tests list'], ['/notifications', 'notifications']]) {
    const r = await call('GET', path, { token: S.token });
    step(r.status === 200, `${name} (${path})`, r.status);
  }
  const adm = await call('GET', '/admin/students', { token: S.token });
  step(adm.status === 403, 'a student is refused the admin API', adm.status);
} catch (e) {
  step(false, 'unexpected error', null, e.message);
}

// 11. Delete the throwaway student
const sql = `DELETE FROM kt_state_cache WHERE user_id = ${Number(S.id)};\nDELETE FROM device_lock_events WHERE user_id = ${Number(S.id)};\nDELETE FROM users WHERE id = ${Number(S.id)} AND email = '${email}';`;
let deleted = false;
// deploy.ps1 passes the teacher sign-in in SMOKE_ADMIN_EMAIL / SMOKE_ADMIN_PASSWORD (process environment only).
const envLogin = Boolean(process.env.SMOKE_ADMIN_EMAIL && process.env.SMOKE_ADMIN_PASSWORD);
if (!KEEP && (envLogin || process.stdin.isTTY)) {
  if (!envLogin) console.log(`\nDelete the throwaway student (id ${S.id}) now? Sign in as a teacher/admin, or press Enter to skip.`);
  const aEmail = envLogin ? process.env.SMOKE_ADMIN_EMAIL : await ask('Teacher email: ');
  if (aEmail) {
    const aPass = envLogin ? process.env.SMOKE_ADMIN_PASSWORD : await ask('Password (hidden): ', { hidden: true });
    const lg = await call('POST', '/auth/login', { body: { email: aEmail, password: aPass } });
    if (step(lg.status === 200 && lg.data?.user?.role === 'ADMIN', 'teacher sign-in', lg.status, lg.status === 200 ? '' : lg.json?.message)) {
      const del = await call('DELETE', `/admin/students/${S.id}`, { token: lg.data.token });
      deleted = step(del.status === 200, `delete throwaway student ${S.id}`, del.status, del.json?.message);
      const me = await call('GET', '/auth/me', { token: S.token });
      step(me.status === 401, 'its token no longer works', me.status);
      await call('POST', '/auth/logout', { token: lg.data.token });
    }
  }
}
if (!deleted) {
  console.log(`\nThe throwaway student was NOT deleted. Remove it on the database (TiDB SQL editor):\n${sql}`);
}

console.log(`\n${failed ? `${failed} step(s) FAILED` : 'ALL PASSED'}`);
process.exitCode = failed ? 1 : 0;

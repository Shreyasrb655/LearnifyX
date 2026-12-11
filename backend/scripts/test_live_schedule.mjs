// logic-fixes 3.5 evidence: a class test scheduled 2 minutes ahead (typed as IST, sent as UTC) is
// "scheduled" now, refuses a join, and opens on time, whatever time zone the DB driver/session uses.
//   DB_TIMEZONE=+00:00 PORT_X=5111 node scripts/test_live_schedule.mjs   (also try +05:30 and unset)
// Fresh admin + student (schedtest_*@test.local), deleted at the end. TiDB sql_mode on every connection.
import http from 'node:http';
import assert from 'node:assert/strict';
import dotenv from 'dotenv';
dotenv.config({ quiet: true });
const { default: pool } = await import('../src/config/database.js');
const MODE = 'ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';
pool.pool.on('connection', (c) => c.query(`SET SESSION sql_mode = '${MODE}'`));
const { default: app } = await import('../src/app.js');
const { tick } = await import('../src/services/classTestService.js');
await import('../src/services/notificationService.js');
const server = http.createServer(app);
await new Promise((r) => server.listen(Number(process.env.PORT_X || 5111), r));
const API = `http://localhost:${server.address().port}/api`;
const call = async (m, p, { token, body } = {}) => {
  const r = await fetch(API + p, { method: m, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await r.json(); } catch { /* empty */ } return { status: r.status, json };
};
const made = []; let ctId = null;
const reg = async (tag) => {
  const st = Date.now(); const email = `schedtest_${st}_${tag}@test.local`;
  const r = await call('POST', '/auth/register', { body: { first_name: 'Sched', last_name: tag, email, password: 'Test@12345', age: 20, usn: `SC${String(st).slice(-7)}${tag}`, branch: 'ISE', semester: 6 } });
  assert.equal(r.status, 201, JSON.stringify(r.json)); made.push(r.json.data.user.id);
  await pool.execute("UPDATE users SET evaluation_cleared_at = NOW(), evaluation_cleared_by = 'script' WHERE id = ?", [r.json.data.user.id]);
  return { id: r.json.data.user.id, email, token: r.json.data.token };
};
// What the teacher's form does: the typed IST wall clock -> an instant.
const ist = (d) => { const t = new Date(d.getTime() + 330 * 60000); return t.toISOString().slice(0, 16); };
const fromIst = (v) => new Date(`${v}:00+05:30`);
try {
  console.log(`  driver DB_TIMEZONE=${process.env.DB_TIMEZONE || '(unset)'} process TZ offset=${new Date().getTimezoneOffset()} min`);
  const adm = await reg('adm'); await pool.execute("UPDATE users SET role = 'ADMIN' WHERE id = ?", [adm.id]);
  const admin = (await call('POST', '/auth/login', { body: { email: adm.email, password: 'Test@12345' } })).json.data.token;
  const S = await reg('s');
  const opts = (await call('GET', '/admin/class-tests/options', { token: admin })).json.data;
  const subj = opts.subjects[0]; // class tests are drawn by topic from the verified task bank
  const target = new Date(Date.now() + 2 * 60000 + 3000);
  const typed = ist(target); const instant = fromIst(typed); // minute precision, as the form gives
  const c = await call('POST', '/admin/class-tests', { token: admin, body: { title: `sched ${Date.now()}`, subject_id: subj.id, topic_ids: subj.topics.map((t) => t.id), task_count: 3, duration_minutes: 6, starts_at: instant.toISOString(), branch: 'ISE', semester: 6 } });
  assert.equal(c.status, 201, JSON.stringify(c.json)); ctId = c.json.data.id;
  const [[raw]] = await pool.execute("SELECT starts_at, DATE_FORMAT(starts_at, '%Y-%m-%d %H:%i:%s') AS raw FROM class_tests WHERE id = ?", [ctId]);
  console.log(`  typed (IST) ${typed}  -> instant ${instant.toISOString()}  stored as ${raw.raw} -> API starts_at ${new Date(c.json.data.starts_at).toISOString()}`);
  assert.equal(new Date(c.json.data.starts_at).getTime(), instant.getTime());
  let mine = (await call('GET', '/class-tests/mine', { token: S.token })).json.data.tests.find((t) => t.id === ctId);
  assert.ok(mine, 'visible to the student'); assert.equal(mine.state, 'scheduled');
  const early = await call('POST', `/class-tests/${ctId}/join`, { token: S.token });
  assert.ok(early.status >= 400, `join refused early (got ${early.status})`);
  console.log(`  ✓ now: state=scheduled, join refused (${early.status}), starts in ${Math.round((instant - Date.now()) / 1000)} s`);
  while (Date.now() < instant.getTime() + 1500) await new Promise((r) => setTimeout(r, 1000));
  await tick();
  mine = (await call('GET', '/class-tests/mine', { token: S.token })).json.data.tests.find((t) => t.id === ctId);
  assert.equal(mine.state, 'live');
  const join = await call('POST', `/class-tests/${ctId}/join`, { token: S.token });
  assert.equal(join.status, 201, JSON.stringify(join.json));
  const [[n]] = await pool.execute("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ?", [S.id]);
  console.log(`  ✓ at start time (within ${Math.round((Date.now() - instant.getTime()) / 1000)} s): state=live, join 201, student notifications=${n.n}`);
  console.log('SCHEDULE OK');
} catch (e) { console.error('FAIL', e); process.exitCode = 1; }
finally {
  if (ctId) await pool.execute('DELETE FROM class_tests WHERE id = ?', [ctId]);
  // decision 5: the user's saved knowledge state and device-lock log go too
  if (made.length) await (await import('../src/services/userCleanup.js')).deleteUserSideRows(pool, made);
  if (made.length) await pool.query("DELETE FROM users WHERE id IN (?) AND email LIKE 'schedtest\\_%@test.local'", [made]);
  server.close(); await pool.end(); setTimeout(() => process.exit(), 300);
}

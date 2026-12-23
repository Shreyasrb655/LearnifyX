// The backend's own services inside the test process, on a small database of their own (learnifyx_test_<tag>):
// for what the running test API cannot show, such as a broken SQL engine, the server's own tick, or two things at
// exactly the same time. No API, no ML service, and no other process ever touches this database.
import { BACKEND, TEST_JWT_SECRET, dbEnv, dbTarget } from './env.mjs';
import { connect, migrateFromEmpty, pool as makePool } from './db.mjs';
import { runScript, seed } from '../fixtures/seed.mjs';
import path from 'node:path';

const load = (f) => import(`../../backend/src/${f}`);

/** Builds the database (course topics, the evaluation's items and every interactive task) and loads the services. */
export async function openServices(tag) {
  const target = dbTarget(); const name = `learnifyx_test_${tag}`;
  await migrateFromEmpty({ target, name });
  await seed(target, { name, content: false });
  for (const [file, args] of [['load_content.mjs', [path.join(BACKEND, 'scripts/content/ise4_eval_visual.json')]], ['load_tasks.mjs', []], ['verify_task_keys.mjs', ['--mark']]]) {
    const r = await runScript(target, file, args, { name });
    if (r.code !== 0) throw new Error(`${file} failed:\n${r.out.slice(-2000)}`);
  }
  Object.assign(process.env, dbEnv(target, name), { NODE_ENV: 'test', JWT_SECRET: TEST_JWT_SECRET, ML_SERVICE_URL: 'http://127.0.0.1:9' });
  const [assessment, live, classTests, notifications, config] = await Promise.all(
    ['services/assessmentService.js', 'services/liveTestService.js', 'services/classTestService.js', 'services/notificationService.js', 'config/database.js'].map(load));
  // Stands in for Socket.IO: remembers what was sent, to whom.
  const sent = [];
  live.attachIo({ sockets: { adapter: { rooms: new Map() } }, to: (room) => ({ emit: (event, payload) => sent.push({ room, event, payload }) }) });
  const db = makePool({ target, name });
  const drop = async () => {
    await config.default.end(); await db.end();
    const c = await connect({ target, name }); await c.query(`DROP DATABASE IF EXISTS \`${name}\``); await c.end();
  };
  return { name, db, pool: config.default, assessment, live, classTests, notifications, sent, drop, script: (file, args = []) => runScript(target, file, args, { name }) };
}

let n = 0;
/** A row in users, no more: { id, email, role }. */
export async function person(db, over = {}) {
  n += 1;
  const u = { role: 'STUDENT', first_name: 'Test', last_name: `Person${n}`, email: `p${n}@test.local`, branch: 'ISE', semester: 4, usn: `P${n}`, ...over };
  const [r] = await db.query('INSERT INTO users (name, first_name, last_name, email, password_hash, role, branch, semester, usn, age) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 20)',
    [`${u.first_name} ${u.last_name}`, u.first_name, u.last_name, u.email, 'x', u.role, u.branch, u.semester, u.usn]);
  return { id: r.insertId, ...u };
}
